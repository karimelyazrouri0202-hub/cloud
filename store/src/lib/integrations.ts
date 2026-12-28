import crypto from 'node:crypto';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { after } from 'next/server';
import { getDb } from '@/db';
import {
  integrations,
  markets,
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
import { fromMinor, toMinor } from './money';
import { withPacks, type PackItem, type SkuLine } from './pack-sku';
import { examplePhone, formatPhone } from './phone';
import { fullPage } from './product-page';
import {
  columnKey,
  columnsOf,
  defaultColumns,
  isAnchor,
  MAX_TITLE,
  SHEET_FIELDS,
  type SheetColumn,
  type SheetField,
  type SheetTab,
} from './sheet-columns';
import { CONFIRMED_STATUSES, OPEN_STATUSES } from './status';
import { orderNumber } from './utils';
import { localeNames, type Locale } from '@/i18n/config';
import { tr } from '@/i18n/format';
import { msg } from '@/i18n/admin/msg';
import { fillStored, STORED } from '@/lib/stored-texts';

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

/** `name`: in the store's language, as saved on the order. `localName`: in the language of the customer's page. */
type Item = PackItem & { localName: string; variant: string | null; total: number };
/** `lines`: the codes to write in a sheet. The items' own ones, or with their packs for COD Services (`forCodServices`). */
type OrderData = { order: Order; items: Item[]; lines: SkuLine[] };

/** An order with its products, also for its notice on Telegram (lib/telegram.ts). */
export async function loadOrder(orderId: number): Promise<OrderData | null> {
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;
  const rows = await db
    .select({
      name: orderItems.productName,
      names: products.name,
      variant: orderItems.variant,
      quantity: orderItems.quantity,
      total: orderItems.lineTotal,
      sku: products.sku,
      productId: orderItems.productId,
      page: products.page,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.id));
  const items = rows.map(({ names, page, ...item }) => {
    const { product, packSku } = fullPage(page ?? {}).bump;
    return { ...item, localName: tr(names, order.locale) || item.name, pack: product && packSku ? { product, sku: packSku } : null };
  });
  return { order, items, lines: items };
}

/** Two products that COD Services keeps as one pack go to it under the pack's code, counted as one piece. */
const forCodServices = (data: OrderData): OrderData => ({ ...data, lines: withPacks(data.items) });
/** A sheet for COD Services: its own link, or a sheet with a column in its "2*sku;1*sku2" form. */
const isForCodServices = (kind: Integration['kind'], columns: SheetColumn[]) =>
  kind === 'codservices' || columns.some((c) => c.field === 'sku_cod');

/* ───────────────────────── Google Sheets (lib/sheet-script.ts) ───────────────────────── */

type Cell = string | number;

/** Text typed by customers, on one line and without the first characters that spreadsheets read as a formula. */
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').replace(/^[\s=+\-@＝＋－＠]+/, '').trim();

/** "2026-12-08 19:30" in the store's time zone. */
const localTime = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: storeConfig.timeZone, dateStyle: 'short', timeStyle: 'short' }).format(date);

const pieces = (items: SkuLine[]) => items.reduce((sum, i) => sum + i.quantity, 0);

/** "ساعة ذكية (اللون: أسود) ×2" */
const itemsText = (items: Item[]) =>
  items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ''}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(' + ');

/** What each field of lib/sheet-columns.ts writes for one order. */
const FIELD_VALUES: Record<Exclude<SheetField, 'text' | 'none'>, (data: OrderData) => Cell> = {
  number: ({ order }) => Number(orderNumber(order.id)),
  datetime: ({ order }) => localTime(order.createdAt),
  date: ({ order }) => localTime(order.createdAt).slice(0, 10),
  time: ({ order }) => localTime(order.createdAt).slice(11),
  summary: ({ order, items }) => `#${orderNumber(order.id)} ${plain(itemsText(items))}`,
  name: ({ order }) => plain(order.customerName),
  phone: ({ order }) => order.phone,
  phone_digits: ({ order }) => order.phone.replace(/\D/g, ''),
  // What a courier dials in the country: 0612345678 in Morocco, 70123456 in Lebanon.
  phone_local: ({ order }) => formatPhone(order.phone, 'national').replace(/\D/g, ''),
  country: ({ order }) => countryName(order.country),
  country_code: ({ order }) => order.country,
  city: ({ order }) => plain(order.cityName),
  address: ({ order }) => plain(order.address),
  address_city: ({ order }) => plain([order.address, order.cityName].filter(Boolean).join('، ')),
  notes: ({ order }) => plain(order.notes),
  language: ({ order }) => localeNames[order.locale as Locale] ?? order.locale,
  products: ({ items }) => plain(itemsText(items)),
  // For a platform in another language: "Écouteurs sans fil ×2". The options are saved in the store's language.
  products_local: ({ items }) => plain(items.map((i) => `${i.localName}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(' + ')),
  product_names: ({ items }) => plain(items.map((i) => i.name).join(' + ')),
  variants: ({ items }) => plain(items.flatMap((i) => i.variant ?? []).join(' + ')),
  sku: ({ lines }) => lines.flatMap((i) => i.sku ?? []).join(' + '),
  // COD Services' form: "sku" for one piece, else "2*sku;1*sku2".
  sku_cod: ({ lines }) =>
    pieces(lines) === 1 ? (lines[0].sku ?? '') : lines.map((i) => `${i.quantity}*${i.sku ?? ''}`).join(';'),
  quantity: ({ lines }) => pieces(lines),
  total: ({ order }) => fromMinor(order.total, order.currency),
  total_currency: ({ order }) => `${fromMinor(order.total, order.currency)} ${order.currency}`,
  subtotal: ({ order }) => fromMinor(order.subtotal, order.currency),
  shipping: ({ order }) => fromMinor(order.shippingFee, order.currency),
  currency: ({ order }) => order.currency,
  source: ({ order }) => plain(order.utmSource),
  medium: ({ order }) => plain(order.utmMedium),
  campaign: ({ order }) => plain(order.utmCampaign),
  content: ({ order }) => plain(order.utmContent),
};

function columnValue(column: SheetColumn, data: OrderData): Cell {
  if (column.field === 'none') return '';
  if (column.field === 'text') return (column.text ?? '').trim();
  return FIELD_VALUES[column.field](data);
}

/** The order goes to a call center that needs the product's code and charges in dollars. */
function checkForCodServices({ order, lines }: OrderData, needsSku: boolean) {
  const missing = lines.filter((i) => !i.sku);
  if (needsSku && (lines.length === 0 || missing.length > 0)) {
    throw new SetupError(fillStored(STORED.skuMissing, { products: missing.map((i) => i.name).join('، ') }));
  }
  if (order.country === 'LB' && order.currency !== 'USD') {
    throw new SetupError(fillStored(STORED.dollars, { currency: order.currency }));
  }
}

const ARABIC = /[؀-ۿ]/;

/**
 * What the script receives: the column names (in lower case: it compares them that way), their titles for an empty
 * file, and the columns a tab must have to be the orders tab. The first of those is never empty: the script finds
 * the last order with it. The kind's own columns only need their first ones, as before. Columns set by the admin
 * must all be in the file, so that no value is lost to a name written differently: the order waits instead, with a
 * message that names them.
 */
function sheetLayout(integration: Pick<Integration, 'kind' | 'columns'>) {
  const custom = integration.columns?.length ? integration.columns : null;
  const used = (custom ?? defaultColumns(integration.kind)).filter((c) => c.field !== 'none');
  const names = used.map((c) => columnKey(c.title));
  const codServices = integration.kind === 'codservices';
  const packs = isForCodServices(integration.kind, used);
  let required: string[];
  if (custom) {
    const anchor = Math.max(0, used.findIndex(isAnchor));
    required = [names[anchor], ...names.filter((_, i) => i !== anchor)];
  } else {
    required = codServices ? ['phone', 'full_name', 'address', 'city', 'sku', 'price'] : ['رقم الطلب'];
  }
  return {
    columns: names,
    titles: used.map((c) => c.title.trim()),
    required,
    // Never started in an empty tab next to the platform's one (see lib/sheet-script.ts).
    strict: !!custom,
    rtl: used.some((c) => ARABIC.test(c.title)),
    needsSku: used.some((c) => c.field === 'sku' || c.field === 'sku_cod'),
    // COD Services reads every cell as text: a number would follow the sheet's language ("35.5" → "35,5").
    values: (order: OrderData) => {
      const data = packs ? forCodServices(order) : order;
      return used.map((c) => (codServices ? String(columnValue(c, data)) : columnValue(c, data)));
    },
  };
}
type SheetLayout = ReturnType<typeof sheetLayout>;

/** One HTTP request, with errors the admin can understand. */
async function request(url: string, init: RequestInit, timeout: number): Promise<{ response: Response; body: string }> {
  try {
    const response = await fetch(url, { ...init, method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(timeout) });
    return { response, body: (await response.text()).slice(0, 20_000) };
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') throw new Error(fillStored(STORED.timeout, { seconds: timeout / 1000 }));
    throw new Error(msg('تعذر الاتصال بالرابط.'));
  }
}

type SheetReply = { ok: boolean; error?: string; url?: string; tab?: string; missing?: string[]; version?: number; tabs?: unknown };

/** No tab of the file has the link's columns. `tabs`: what the file has, when its script tells it (version 2). */
class ColumnsError extends SetupError {
  constructor(
    message: string,
    readonly tabs: SheetTab[] | null,
    readonly sheetUrl: string | null,
  ) {
    super(message);
  }
}

/** The tabs a script reported, checked. */
function sheetTabs(value: unknown): SheetTab[] | null {
  if (!Array.isArray(value)) return null;
  return value.slice(0, 20).flatMap((tab: { name?: unknown; columns?: unknown }) => {
    if (!tab || typeof tab.name !== 'string' || !Array.isArray(tab.columns)) return [];
    const columns = tab.columns
      .filter((c): c is string => typeof c === 'string')
      .map((c) => c.trim().slice(0, MAX_TITLE))
      .filter(Boolean)
      .slice(0, 100);
    return [{ name: tab.name.slice(0, 100), columns }];
  });
}

const fileUrl = (url: unknown) => (typeof url === 'string' && url.startsWith('https://docs.google.com/spreadsheets/') ? url : null);

/** Which of the link's columns are not in the tab that has the most of them. */
function columnsMessage(layout: SheetLayout, tabs: SheetTab[] | null): string {
  // The names as the admin wrote them ("Nom complet"), not as the script compares them ("nom complet").
  const title = (name: string) => layout.titles[layout.columns.indexOf(name)] ?? name;
  if (!tabs?.length) return fillStored(STORED.columns, { columns: layout.required.map(title).join('، ') });
  const found = (tab: SheetTab) => {
    const names = tab.columns.map(columnKey);
    return layout.required.filter((name) => names.includes(name));
  };
  const best = tabs.reduce((a, b) => (found(b).length > found(a).length ? b : a));
  const missing = layout.required.filter((name) => !found(best).includes(name)).map(title);
  return fillStored(STORED.columnsIn, { tab: best.name, columns: missing.join('، ') });
}

async function callSheet(integration: Integration, payload: Record<string, unknown>): Promise<SheetReply> {
  const layout = sheetLayout(integration);
  const { columns, titles, required, rtl, strict } = layout;
  // Google answers a POST with a redirect to the script's reply, which fetch follows.
  const { response, body } = await request(
    integration.url ?? '',
    {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: integration.secret, columns, titles, required, rtl, strict, ...payload }),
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
    throw new SetupError(msg('الكود الموجود في الملف ليس كود هذا الربط. انسخ الكود من جديد، والصقه، ثم انشر إصداراً جديداً.'));
  }
  if (reply?.error === 'columns') {
    const tabs = sheetTabs(reply.tabs);
    throw new ColumnsError(columnsMessage(layout, tabs), tabs, fileUrl(reply.url));
  }
  if (reply?.error) throw new Error(fillStored(STORED.sheetError, { error: reply.error.slice(0, 200) }));

  if (new URL(response.url || (integration.url ?? '')).hostname === 'accounts.google.com' || [401, 403].includes(response.status)) {
    throw new SetupError(msg('الرابط يطلب تسجيل الدخول. أعد النشر، واختر «أي شخص» (Anyone / Tout le monde) في خانة من لديه إذن الوصول.'));
  }
  if (response.status === 404) throw new SetupError(msg('جوجل لا تجد هذا الرابط. انسخ رابط تطبيق الويب من جديد.'));
  if (body.includes('doPost')) throw new SetupError(msg('الكود غير منشور. الصق الكود كاملاً واحفظه، ثم انشر إصداراً جديداً.'));
  throw new Error(fillStored(STORED.googleReply, { status: response.status }));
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
  if (response.status >= 300 && response.status < 400) throw new SetupError(msg('الرابط يحوّل إلى عنوان آخر. اكتب العنوان النهائي.'));
  if (!response.ok) throw new Error(fillStored(STORED.refused, { status: response.status }));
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

export type CheckResult =
  | { ok: true; sheetUrl: string | null; tab: string | null; missing: string[] }
  /** `tabs`: no tab of the file has the link's columns, and here is what it has. */
  | { ok: false; error: string; tabs?: SheetTab[]; sheetUrl?: string | null };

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
    const layout = sheetLayout(integration);
    const reply = await callSheet(integration, {});
    const missing = (reply.missing ?? []).map((name) => layout.titles[layout.columns.indexOf(name)] ?? name);
    return { ok: true, sheetUrl: fileUrl(reply.url), tab: reply.tab ?? null, missing };
  } catch (error) {
    if (error instanceof ColumnsError && error.tabs) return { ok: false, error: error.message, tabs: error.tabs, sheetUrl: error.sheetUrl };
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** The tabs of the file and their column names, to set a link's columns. `oldCode`: its script cannot tell them. */
export async function readSheetTabs(
  integration: Integration,
): Promise<{ ok: true; tabs: SheetTab[]; sheetUrl: string | null } | { ok: false; error: string; oldCode?: boolean }> {
  try {
    // A script older than version 2 takes this for a connection check that any tab passes: nothing changes.
    const reply = await callSheet(integration, { read: true, columns: [], titles: [], required: [] });
    const tabs = sheetTabs(reply.tabs);
    if (!(Number(reply.version) >= 2) || !tabs) {
      return {
        ok: false,
        oldCode: true,
        error: msg('الكود الموجود في الملف قديم ولا يقرأ الأعمدة. افتح «خطوات الربط والكود» وانسخ الكود، والصقه مكان القديم واحفظ، ثم اضغط نشر ← إدارة عمليات النشر ← ✎ ← الإصدار: إصدار جديد ← نشر. الرابط يبقى نفسه.'),
      };
    }
    return { ok: true, tabs, sheetUrl: fileUrl(reply.url) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Why the link's columns do not fit a file that already has columns: none of its tabs has them all. The script
 * would then write them in an empty tab of that file, away from the platform's tab. Null: they fit, or the file is
 * empty and gets them.
 */
export function columnsProblem(integration: Pick<Integration, 'kind' | 'columns'>, tabs: SheetTab[]): string | null {
  const layout = sheetLayout(integration);
  const filled = tabs.filter((tab) => tab.columns.length > 0);
  const fits = (tab: SheetTab) => {
    const names = tab.columns.map(columnKey);
    return layout.required.every((name) => names.includes(name));
  };
  return filled.length === 0 || filled.some(fits) ? null : columnsMessage(layout, filled);
}

/** A made-up order in the link's first country, when the store has no order to show yet. */
async function madeUpOrder(integration: Integration, texts: SampleTexts): Promise<OrderData> {
  const db = await getDb();
  const [market] = await db
    .select({ country: markets.country, currency: markets.currency })
    .from(markets)
    .where(integration.countries.length ? inArray(markets.country, integration.countries) : undefined)
    .orderBy(desc(markets.active), asc(markets.id))
    .limit(1);
  const country = market?.country ?? 'MA';
  const currency = market?.currency ?? storeConfig.baseCurrency;
  const total = toMinor(100, currency);
  const order = {
    id: 1001,
    createdAt: new Date(),
    customerName: texts.name,
    phone: examplePhone(country),
    country,
    cityName: texts.city,
    address: texts.address,
    notes: null,
    locale: 'ar',
    currency,
    subtotal: total,
    shippingFee: 0,
    total,
    utmSource: 'facebook',
    utmMedium: 'paid',
    utmCampaign: 'campaign-1',
    utmContent: 'video-1',
  } as unknown as Order;
  const items = [{ name: texts.product, localName: texts.product, variant: null, quantity: 1, total, sku: 'SKU-1' }];
  return { order, items, lines: items };
}

export type SampleTexts = { name: string; city: string; address: string; product: string };

/**
 * What each field writes, from the newest order of the link's countries (else a made-up one): the examples of the
 * columns editor.
 */
export async function sheetSamples(integration: Integration, texts: SampleTexts): Promise<Record<SheetField, string>> {
  const db = await getDb();
  const [last] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(integration.countries.length ? inArray(orders.country, integration.countries) : undefined)
    .orderBy(desc(orders.id))
    .limit(1);
  const found = (last ? await loadOrder(last.id) : null) ?? (await madeUpOrder(integration, texts));
  const data = isForCodServices(integration.kind, columnsOf(integration)) ? forCodServices(found) : found;
  return Object.fromEntries(
    SHEET_FIELDS.map((field) => [field, field === 'text' || field === 'none' ? '' : String(FIELD_VALUES[field](data))]),
  ) as Record<SheetField, string>;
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
    const layout = sheetLayout(integration);
    if (integration.kind === 'codservices') checkForCodServices(forCodServices(data), layout.needsSku);
    await callSheet(integration, { id, again, values: layout.values(data) });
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
    if (!delivery) return { ok: false, error: msg('هذا الطلب يُرسل الآن أو وصل من قبل. حدّث الصفحة.'), temporary: false };

    const [integration] = await db.select().from(integrations).where(eq(integrations.id, delivery.integrationId)).limit(1);
    const data = await loadOrder(delivery.orderId);
    let result: SendResult = { ok: true };
    try {
      if (!integration?.url || !data) throw new SetupError(msg('الربط غير مكتمل.'));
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
    return { ok: false, error: msg('حدث خطأ غير متوقع.'), temporary: true };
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
 * `sendDueDeliveries` sends it.
 */
export async function sendDeliveriesAfter(ids: number[], holdUntil: Date | null): Promise<void> {
  const wait = holdUntil ? holdUntil.getTime() - Date.now() : 0;
  if (wait > 0) {
    // Vercel stops a request after 5 minutes: its scheduled task (/api/cron) sends the order within a minute of the hold.
    if (process.env.VERCEL) return;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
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

/** Sends the orders whose time has come: held for the thank-you page offer, or tried again after a failure. Never throws. */
export async function sendDueDeliveries(): Promise<void> {
  memo.__deliveryRetryAt = Date.now();
  try {
    const ids = await unsentIds(lte(orderDeliveries.nextAttemptAt, new Date()), 30);
    for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map((id) => sendDelivery(id)));
  } catch (error) {
    console.error('[integrations] automatic retry failed', error);
  }
}

/**
 * Called while rendering pages: `sendDueDeliveries` once the response is sent. Checks at most once a minute per
 * server, so no scheduled task (cron) is needed, except on Vercel (/api/cron) for the minutes without visitors.
 */
export function scheduleDeliveryRetries(): void {
  if (Date.now() - (memo.__deliveryRetryAt ?? 0) < 60_000) return;
  memo.__deliveryRetryAt = Date.now();
  after(sendDueDeliveries);
}
