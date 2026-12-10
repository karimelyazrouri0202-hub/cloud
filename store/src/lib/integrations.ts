import crypto from 'node:crypto';
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { after } from 'next/server';
import { getDb } from '@/db';
import {
  integrations,
  orderDeliveries,
  orderItems,
  orders,
  products,
  type Integration,
  type Order,
  type OrderStatus,
  type SendTrigger,
} from '@/db/schema';
import { storeConfig } from './config';
import { countryName } from './countries';
import { KINDS } from './integration-kinds';
import { fromMinor } from './money';
import { CONFIRMED_STATUSES, OPEN_STATUSES } from './status';
import { orderNumber } from './utils';

/*
 * Sends the store's orders to Google Sheets, COD Services (through a Google Sheet) and webhooks.
 * Each order gets one row per integration in `order_deliveries`. An order that does not arrive is tried
 * again by itself for about a day, then waits for the admin's button.
 */

const SHEET_TIMEOUT = 30_000;
const WEBHOOK_TIMEOUT = 15_000;
/** A send that never finished (server stopped) frees its order after this long. */
const CLAIM_TIME = 2 * 60_000;
/** Second try right after a temporary failure, while the first request is still being handled. */
const QUICK_RETRY = 4000;
/** Minutes to wait after the 1st, 2nd… failed try. */
const RETRY_MINUTES = [1, 5, 30, 120, 360, 720];

/** Something the admin has to fix first (settings, missing SKU): trying again at once is useless. */
class SetupError extends Error {}

type Item = { name: string; variant: string | null; quantity: number; total: number; sku: string | null };
type OrderData = { order: Order; items: Item[] };

async function loadOrder(orderId: number): Promise<OrderData | null> {
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;
  const items = await db
    .select({
      name: orderItems.productName,
      variant: orderItems.variant,
      quantity: orderItems.quantity,
      total: orderItems.lineTotal,
      sku: products.sku,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.id));
  return { order, items };
}

/* ───────────────────────── Google Sheets (lib/sheet-script.ts) ───────────────────────── */

type Cell = string | number;
/** Column names (lower case: the script compares them that way) and what each order writes in them. */
type Columns = [name: string, value: (data: OrderData) => Cell][];

/** Text typed by customers, on one line and without the first characters that spreadsheets read as a formula. */
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').replace(/^[\s=+\-@＝＋－＠]+/, '').trim();

/** "2026-12-08 19:30" in the store's time zone. */
const localTime = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: storeConfig.timeZone, dateStyle: 'short', timeStyle: 'short' }).format(date);

const pieces = (items: Item[]) => items.reduce((sum, i) => sum + i.quantity, 0);

/** "ساعة ذكية (اللون: أسود) ×2" */
const itemsText = (items: Item[]) =>
  items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ''}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(' + ');

const SHEET_COLUMNS: Columns = [
  ['رقم الطلب', ({ order }) => Number(orderNumber(order.id))],
  ['التاريخ', ({ order }) => localTime(order.createdAt)],
  ['الاسم', ({ order }) => plain(order.customerName)],
  ['الهاتف', ({ order }) => order.phone],
  ['الدولة', ({ order }) => countryName(order.country)],
  ['المدينة', ({ order }) => plain(order.cityName)],
  ['العنوان', ({ order }) => plain(order.address)],
  ['المنتجات', ({ items }) => plain(itemsText(items))],
  ['رمز المنتج', ({ items }) => items.flatMap((i) => i.sku ?? []).join(' + ')],
  ['الكمية', ({ items }) => pieces(items)],
  ['المبلغ عند الاستلام', ({ order }) => fromMinor(order.total, order.currency)],
  ['العملة', ({ order }) => order.currency],
  ['ملاحظات', ({ order }) => plain(order.notes)],
  ['المصدر', ({ order }) => plain(order.utmSource)],
  ['الحملة', ({ order }) => plain(order.utmCampaign)],
];

/**
 * The columns of COD Services' template, all as text so that the sheet's language never changes a number
 * ("35.5" → "35,5"). More than one piece uses their "2*sku" form, where the price is the order total.
 */
const COD_SERVICES_COLUMNS: Columns = [
  ['date_order', ({ order }) => localTime(order.createdAt)],
  ['full_name', ({ order }) => plain(order.customerName)],
  ['phone', ({ order }) => order.phone.replace(/\D/g, '')],
  ['address', ({ order }) => plain(order.address)],
  ['city', ({ order }) => plain(order.cityName)],
  [
    'sku',
    ({ items }) => (pieces(items) === 1 ? (items[0].sku ?? '') : items.map((i) => `${i.quantity}*${i.sku}`).join(';')),
  ],
  ['qte', ({ items }) => String(pieces(items))],
  ['price', ({ order }) => String(fromMinor(order.total, order.currency))],
  ['note', ({ order, items }) => `#${orderNumber(order.id)} ${itemsText(items)}`],
  ['delivery_note', ({ order }) => plain(order.notes)],
];

/** The order goes to a call center that needs the product's code and charges in dollars. */
function checkForCodServices({ order, items }: OrderData) {
  const missing = items.filter((i) => !i.sku);
  if (items.length === 0 || missing.length > 0) {
    throw new SetupError(`أضف رمز SKU للمنتج «${missing.map((i) => i.name).join('، ')}» في صفحة المنتج، نفس الرمز الموجود في COD Services.`);
  }
  if (order.country === 'LB' && order.currency !== 'USD') {
    throw new SetupError(
      `COD Services تعمل بالدولار، وهذا الطلب بعملة ${order.currency}. أضفه بنفسك في COD Services، وغيّر عملة لبنان إلى USD للطلبات القادمة.`,
    );
  }
}

/** Which columns the script needs to find the orders tab. The first one also tells where the last order is. */
function sheetLayout(kind: Integration['kind']) {
  const codServices = kind === 'codservices';
  const columns = codServices ? COD_SERVICES_COLUMNS : SHEET_COLUMNS;
  return {
    columns: columns.map(([name]) => name),
    required: codServices ? ['phone', 'full_name', 'address', 'city', 'sku', 'price'] : ['رقم الطلب'],
    rtl: !codServices,
    values: (data: OrderData) => columns.map(([, value]) => value(data)),
  };
}

/** One HTTP request, with errors the admin can understand. */
async function request(url: string, init: RequestInit, timeout: number): Promise<{ response: Response; body: string }> {
  try {
    const response = await fetch(url, { ...init, method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(timeout) });
    return { response, body: (await response.text()).slice(0, 20_000) };
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') throw new Error(`لم يصل أي رد خلال ${timeout / 1000} ثانية.`);
    throw new Error('تعذر الاتصال بالرابط.');
  }
}

type SheetReply = { ok: boolean; error?: string; url?: string; tab?: string; missing?: string[] };

async function callSheet(integration: Integration, payload: Record<string, unknown>): Promise<SheetReply> {
  const { columns, required, rtl } = sheetLayout(integration.kind);
  // Google answers a POST with a redirect to the script's reply, which fetch follows.
  const { response, body } = await request(
    integration.url ?? '',
    {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: integration.secret, columns, required, rtl, ...payload }),
    },
    SHEET_TIMEOUT,
  );
  let reply: SheetReply | null = null;
  try {
    reply = JSON.parse(body) as SheetReply;
  } catch {
    // An HTML page instead of the script's reply.
  }
  if (reply?.ok) return reply;
  if (reply?.error === 'secret') {
    throw new SetupError('الكود الموجود في الملف ليس كود هذا الربط. انسخ الكود من جديد، والصقه، ثم انشر إصداراً جديداً.');
  }
  if (reply?.error === 'columns') {
    throw new SetupError(`لم أجد أعمدة الطلبات في السطر الأول من الملف: ${required.join('، ')}. أعد أسماءها، أو أضف ورقة فارغة.`);
  }
  if (reply?.error) throw new Error(`خطأ من جوجل شيت: ${reply.error.slice(0, 200)}`);

  if (new URL(response.url || (integration.url ?? '')).hostname === 'accounts.google.com' || [401, 403].includes(response.status)) {
    throw new SetupError('الرابط يطلب تسجيل الدخول. أعد النشر، واختر «أي شخص» (Anyone / Tout le monde) في خانة من لديه إذن الوصول.');
  }
  if (response.status === 404) throw new SetupError('جوجل لا تجد هذا الرابط. انسخ رابط تطبيق الويب من جديد.');
  if (body.includes('doPost')) throw new SetupError('الكود غير منشور. الصق الكود كاملاً واحفظه، ثم انشر إصداراً جديداً.');
  throw new Error(`رد غير متوقع من جوجل (${response.status}).`);
}

/* ───────────────────────── Webhooks ───────────────────────── */

function webhookOrder({ order, items }: OrderData) {
  const money = (minor: number) => fromMinor(minor, order.currency);
  return {
    number: orderNumber(order.id),
    status: order.status,
    created_at: order.createdAt.toISOString(),
    customer: {
      name: order.customerName,
      phone: order.phone,
      country: order.country,
      city: order.cityName,
      address: order.address,
      notes: order.notes,
      language: order.locale,
    },
    items: items.map((i) => ({ sku: i.sku, name: i.name, variant: i.variant, quantity: i.quantity, total: money(i.total) })),
    subtotal: money(order.subtotal),
    shipping: money(order.shippingFee),
    total: money(order.total),
    currency: order.currency,
    utm: { source: order.utmSource, medium: order.utmMedium, campaign: order.utmCampaign, content: order.utmContent },
  };
}

type WebhookEvent = 'order.created' | 'order.confirmed' | 'test';

/** JSON POST, signed with the integration's key: X-Webhook-Signature = sha256=HMAC(key, body). */
async function callWebhook(integration: Integration, event: WebhookEvent, order: ReturnType<typeof webhookOrder>, id: string) {
  const body = JSON.stringify({ event, id, order });
  const { response } = await request(
    integration.url ?? '',
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': `sha256=${crypto.createHmac('sha256', integration.secret).update(body).digest('hex')}`,
      },
      body,
      // A followed redirect would lose the order and still look like a success.
      redirect: 'manual',
    },
    WEBHOOK_TIMEOUT,
  );
  if (response.status >= 300 && response.status < 400) throw new SetupError('الرابط يحوّل إلى عنوان آخر. اكتب العنوان النهائي.');
  if (!response.ok) throw new Error(`المنصة رفضت الطلب (HTTP ${response.status}).`);
}

/** A made-up order, for platforms that show a sample before choosing the fields. */
const TEST_ORDER: ReturnType<typeof webhookOrder> = {
  number: '0000',
  status: 'new',
  created_at: '2026-01-01T12:00:00.000Z',
  customer: {
    name: 'طلب تجريبي',
    phone: '+96100000000',
    country: 'LB',
    city: 'بيروت',
    address: 'عنوان تجريبي',
    notes: 'TEST',
    language: 'ar',
  },
  items: [{ sku: 'TEST', name: 'منتج تجريبي', variant: null, quantity: 1, total: 10 }],
  subtotal: 10,
  shipping: 0,
  total: 10,
  currency: 'USD',
  utm: { source: null, medium: null, campaign: null, content: null },
};

/** What a webhook receives, for the developers of the other platform. */
export const webhookSample = () => JSON.stringify({ event: 'order.created', id: '0000-a1b2c3', order: TEST_ORDER }, null, 2);

/* ───────────────────────── Connection test ───────────────────────── */

export type CheckResult = { ok: true; sheetUrl: string | null; tab: string | null; missing: string[] } | { ok: false; error: string };

/**
 * Sheets: checks the link, the code and the columns, and writes the column names in an empty file. It never adds
 * an order, because COD Services would call it. Webhooks: sends the made-up order, marked "test".
 */
export async function checkIntegration(integration: Integration): Promise<CheckResult> {
  try {
    if (!KINDS[integration.kind].sheet) {
      await callWebhook(integration, 'test', TEST_ORDER, `test-${Date.now()}`);
      return { ok: true, sheetUrl: null, tab: null, missing: [] };
    }
    const reply = await callSheet(integration, {});
    const sheetUrl = typeof reply.url === 'string' && reply.url.startsWith('https://docs.google.com/spreadsheets/') ? reply.url : null;
    return { ok: true, sheetUrl, tab: reply.tab ?? null, missing: reply.missing ?? [] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/* ───────────────────────── Sending orders ───────────────────────── */

/** An integration takes the orders of its countries (none = all). */
export function takesCountry(integration: Pick<Integration, 'countries'>, country: string): boolean {
  return integration.countries.length === 0 || integration.countries.includes(country);
}

/**
 * Notes which integrations must receive an order that just arrived or was just confirmed. Call it before
 * answering the request, then pass the result to `sendDeliveries` in `after()`. Never throws.
 * `holdUntil`: the first try waits until then (the thank-you page offer, see `sendDeliveriesAfter`).
 */
export async function queueOrder(orderId: number, on: SendTrigger, holdUntil: Date | null = null): Promise<number[]> {
  try {
    const db = await getDb();
    const targets = await db
      .select()
      .from(integrations)
      .where(and(eq(integrations.active, true), eq(integrations.sendOn, on), isNotNull(integrations.url)));
    if (targets.length === 0) return [];
    const [order] = await db.select({ country: orders.country }).from(orders).where(eq(orders.id, orderId)).limit(1);
    const chosen = targets.filter((t) => order && takesCountry(t, order.country));
    if (chosen.length === 0) return [];
    const rows = await db
      .insert(orderDeliveries)
      // Tried again later if the server stops before the first try ends.
      .values(chosen.map((t) => ({ orderId, integrationId: t.id, nextAttemptAt: holdUntil ?? new Date(Date.now() + CLAIM_TIME) })))
      .onConflictDoNothing()
      .returning({ id: orderDeliveries.id });
    return rows.map((r) => r.id);
  } catch (error) {
    console.error(`[integrations] order ${orderNumber(orderId)} could not be queued`, error);
    return [];
  }
}

export type SendResult = { ok: true } | { ok: false; error: string; temporary: boolean };

async function send(integration: Integration, data: OrderData, again: boolean): Promise<void> {
  // The same order always has the same id, so a platform that already has it can ignore it.
  const id = `${orderNumber(data.order.id)}-${crypto.createHash('sha256').update(data.order.token).digest('hex').slice(0, 6)}`;
  if (KINDS[integration.kind].sheet) {
    if (integration.kind === 'codservices') checkForCodServices(data);
    await callSheet(integration, { id, again, values: sheetLayout(integration.kind).values(data) });
  } else {
    await callWebhook(integration, integration.sendOn === 'confirmed' ? 'order.confirmed' : 'order.created', webhookOrder(data), id);
  }
}

/** One try. `again` repeats an order that already arrived (it will be there twice). Never throws. */
export async function sendDelivery(id: number, { again = false } = {}): Promise<SendResult> {
  try {
    const db = await getDb();
    const [delivery] = await db
      .update(orderDeliveries)
      .set({ claimedAt: new Date(), attempts: sql`${orderDeliveries.attempts} + 1` })
      .where(
        and(
          eq(orderDeliveries.id, id),
          again ? undefined : isNull(orderDeliveries.sentAt),
          or(isNull(orderDeliveries.claimedAt), lt(orderDeliveries.claimedAt, new Date(Date.now() - CLAIM_TIME))),
        ),
      )
      .returning();
    if (!delivery) return { ok: false, error: 'هذا الطلب يُرسل الآن أو وصل من قبل. حدّث الصفحة.', temporary: false };

    const [integration] = await db.select().from(integrations).where(eq(integrations.id, delivery.integrationId)).limit(1);
    const data = await loadOrder(delivery.orderId);
    let result: SendResult = { ok: true };
    try {
      if (!integration?.url || !data) throw new SetupError('الربط غير مكتمل.');
      await send(integration, data, again);
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 400);
      result = { ok: false, error: message, temporary: !(error instanceof SetupError) };
      console.warn(`[integrations] ${integration?.kind} ${integration?.id}: order ${orderNumber(delivery.orderId)} not sent: ${message}`);
    }

    const wait = RETRY_MINUTES[delivery.attempts - 1];
    await db
      .update(orderDeliveries)
      .set(
        result.ok
          ? { claimedAt: null, sentAt: new Date(), error: null, nextAttemptAt: null }
          : delivery.sentAt
            ? { claimedAt: null }
            : { claimedAt: null, error: result.error, nextAttemptAt: wait ? new Date(Date.now() + wait * 60_000) : null },
      )
      .where(eq(orderDeliveries.id, id));
    return result;
  } catch (error) {
    console.error(`[integrations] delivery ${id} failed`, error);
    return { ok: false, error: 'حدث خطأ غير متوقع.', temporary: true };
  }
}

/** Sends queued orders, with a quick second try after a temporary failure. */
export async function sendDeliveries(ids: number[]): Promise<void> {
  await Promise.all(
    ids.map(async (id) => {
      const first = await sendDelivery(id);
      if (first.ok || !first.temporary) return;
      await new Promise((resolve) => setTimeout(resolve, QUICK_RETRY));
      await sendDelivery(id);
    }),
  );
}

/**
 * `sendDeliveries` once `holdUntil` has passed: while the thank-you page offers products to add, the order waits,
 * so the integrations receive it once, with what the customer added. If the server stops in the meantime,
 * `scheduleDeliveryRetries` sends it.
 */
export async function sendDeliveriesAfter(ids: number[], holdUntil: Date | null): Promise<void> {
  const wait = holdUntil ? holdUntil.getTime() - Date.now() : 0;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  await sendDeliveries(ids);
}

/**
 * Whether the admin panel can send an order there now. A closed order can still be added to the store's own
 * sheet, which is only a list, but a platform would phone the customer.
 */
export function canSendOrder(integration: Pick<Integration, 'kind' | 'url' | 'active' | 'sendOn'>, status: OrderStatus): boolean {
  if (!integration.url || !integration.active) return false;
  if (integration.sendOn === 'confirmed' && !CONFIRMED_STATUSES.includes(status)) return false;
  return integration.kind === 'sheet' || OPEN_STATUSES.includes(status);
}

/** Sends one order to one integration from the admin panel, even if it was never queued for it. */
export async function sendOrderNow(orderId: number, integrationId: number, { again = false } = {}): Promise<SendResult> {
  const db = await getDb();
  await db.insert(orderDeliveries).values({ orderId, integrationId }).onConflictDoNothing();
  const [row] = await db
    .select({ id: orderDeliveries.id })
    .from(orderDeliveries)
    .where(and(eq(orderDeliveries.orderId, orderId), eq(orderDeliveries.integrationId, integrationId)))
    .limit(1);
  return sendDelivery(row.id, { again });
}

/**
 * Orders that did not arrive and still can be sent: not cancelled, shipped or closed in the meantime.
 * Join `orders` and `integrations` to use it.
 */
const unsent = () =>
  and(
    isNull(orderDeliveries.sentAt),
    inArray(orders.status, OPEN_STATUSES),
    eq(integrations.active, true),
    isNotNull(integrations.url),
  );

async function unsentIds(where: ReturnType<typeof and>, limit: number): Promise<number[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: orderDeliveries.id })
    .from(orderDeliveries)
    .innerJoin(orders, eq(orders.id, orderDeliveries.orderId))
    .innerJoin(integrations, eq(integrations.id, orderDeliveries.integrationId))
    .where(and(unsent(), where))
    .orderBy(asc(orderDeliveries.id))
    .limit(limit);
  return rows.map((r) => r.id);
}

/** Failed orders per integration, for the admin panel's warnings. */
export async function failedDeliveries(): Promise<Map<number, number>> {
  const db = await getDb();
  const rows = await db
    .select({ integrationId: orderDeliveries.integrationId, n: count() })
    .from(orderDeliveries)
    .innerJoin(orders, eq(orders.id, orderDeliveries.orderId))
    .innerJoin(integrations, eq(integrations.id, orderDeliveries.integrationId))
    .where(and(unsent(), isNotNull(orderDeliveries.error)))
    .groupBy(orderDeliveries.integrationId);
  return new Map(rows.map((r) => [r.integrationId, r.n]));
}

/** Sends the orders that failed for one integration, oldest first, a few at a time. */
export async function resendFailed(integrationId: number): Promise<{ sent: number; error: string | null }> {
  const ids = await unsentIds(and(eq(orderDeliveries.integrationId, integrationId), isNotNull(orderDeliveries.error)), 20);
  let sent = 0;
  let error: string | null = null;
  for (let i = 0; i < ids.length; i += 5) {
    const results = await Promise.all(ids.slice(i, i + 5).map((id) => sendDelivery(id)));
    for (const result of results) {
      if (result.ok) sent++;
      else error = result.error;
    }
    // Nobody answers at that address: the other orders would only make the admin wait.
    if (results.every((r) => !r.ok && r.temporary)) break;
  }
  return { sent, error };
}

const memo = globalThis as unknown as { __deliveryRetryAt?: number };

/**
 * Called while rendering pages: once the response is sent, tries again the orders whose retry time has come.
 * Checks at most once a minute per server, so no scheduled task (cron) is needed.
 */
export function scheduleDeliveryRetries(): void {
  if (Date.now() - (memo.__deliveryRetryAt ?? 0) < 60_000) return;
  memo.__deliveryRetryAt = Date.now();
  after(async () => {
    try {
      for (const id of await unsentIds(lte(orderDeliveries.nextAttemptAt, new Date()), 10)) await sendDelivery(id);
    } catch (error) {
      console.error('[integrations] automatic retry failed', error);
    }
  });
}
