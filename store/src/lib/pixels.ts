import crypto from 'node:crypto';
import { isIP } from 'node:net';
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { getDb } from '@/db';
import { orderItems, orders, pixels, type Order, type OrderItem, type Pixel } from '@/db/schema';
import { fromMinor } from './money';
import { purchaseEventId, type PublicPixel } from './tracking';
import { orderNumber } from './utils';

/* ───────────────────────── Which pixels work where ───────────────────────── */

/**
 * A pixel works in its countries (none = all) and for its products (none = all).
 * `productIds` null: a page without products (home page), which only gets pixels not limited to products.
 */
function applies(pixel: Pick<Pixel, 'countries' | 'productIds'>, country: string, productIds: number[] | null): boolean {
  if (pixel.countries.length > 0 && !pixel.countries.includes(country)) return false;
  if (pixel.productIds.length === 0) return true;
  return productIds !== null && productIds.some((id) => pixel.productIds.includes(id));
}

function toPublic(pixel: Pixel): PublicPixel {
  return pixel.platform === 'google' && pixel.conversionLabel
    ? { platform: pixel.platform, id: pixel.pixelId, label: pixel.conversionLabel }
    : { platform: pixel.platform, id: pixel.pixelId };
}

/** Active pixels of a storefront page seen from `country` (the visitor's market). */
export async function pagePixels(country: string, productIds: number[] | null = null): Promise<PublicPixel[]> {
  const db = await getDb();
  const rows = await db.select().from(pixels).where(eq(pixels.active, true)).orderBy(asc(pixels.id));
  return rows.filter((p) => applies(p, country, productIds)).map(toPublic);
}

/* ───────────────────────── Server events (Meta Conversions API, TikTok Events API) ───────────────────────── */

const META_API = 'https://graph.facebook.com/v26.0';
const TIKTOK_API = 'https://business-api.tiktok.com/open_api/v1.3/event/track/';
const TIMEOUT = 8000;

/** What the order request knew besides the order itself. */
export type OrderEventContext = {
  /** Page the order was placed on (Referer). */
  sourceUrl: string | null;
  /** TikTok click id (ttclid in the ad link) and TikTok browser cookie (_ttp). */
  ttclid: string | null;
  ttp: string | null;
};

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Lowercase, without punctuation or symbols: how both platforms want names before hashing. */
function normalizeText(value: string, { spaces = true } = {}): string {
  const text = value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}]/gu, '').trim();
  return spaces ? text.replace(/\s+/g, ' ') : text.replace(/\s+/g, '');
}

/** Local addresses (development, private networks) say nothing about the customer: not sent. */
function publicIp(ip: string | null): string | undefined {
  if (!ip || !isIP(ip)) return undefined;
  const v4 = ip.replace(/^::ffff:/i, '');
  if (/^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v4)) return undefined;
  if (/^(::1?$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip)) return undefined;
  return ip;
}

function clean<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== '')) as T;
}

type OrderData = { order: Order; items: OrderItem[] };

function contents({ order, items }: OrderData) {
  return items.map((item) => ({
    id: String(item.productId ?? `item-${item.id}`),
    name: item.productName,
    quantity: item.quantity,
    price: round(fromMinor(item.lineTotal, order.currency) / Math.max(1, item.quantity)),
  }));
}

/** Platform error text, e.g. "Invalid OAuth access token". */
function failure(response: Response, json: unknown): string {
  const data = json as { error?: { error_user_msg?: string; message?: string }; message?: string } | null;
  return data?.error?.error_user_msg || data?.error?.message || data?.message || `HTTP ${response.status}`;
}

async function sendMeta(pixel: Pixel, data: OrderData, context: OrderEventContext) {
  const { order } = data;
  const [first, ...rest] = normalizeText(order.customerName).split(' ').filter(Boolean);
  const last = rest.at(-1);
  const city = normalizeText(order.cityName, { spaces: false });
  const lines = contents(data);
  const event = {
    event_name: 'Purchase',
    event_time: Math.floor(order.createdAt.getTime() / 1000),
    event_id: purchaseEventId(order.id),
    action_source: 'website',
    event_source_url: context.sourceUrl ?? undefined,
    user_data: clean({
      ph: [sha256(order.phone.replace(/\D/g, ''))],
      fn: first ? [sha256(first)] : undefined,
      ln: last ? [sha256(last)] : undefined,
      ct: city ? [sha256(city)] : undefined,
      country: [sha256(order.country.toLowerCase())],
      external_id: [sha256(`customer-${order.customerId}`)],
      client_ip_address: publicIp(order.ip),
      client_user_agent: order.userAgent ?? undefined,
      fbp: order.fbp ?? undefined,
      fbc: order.fbc ?? undefined,
    }),
    custom_data: {
      currency: order.currency,
      value: fromMinor(order.total, order.currency),
      content_type: 'product',
      content_ids: lines.map((l) => l.id),
      contents: lines.map((l) => ({ id: l.id, quantity: l.quantity, item_price: l.price })),
      num_items: lines.reduce((sum, l) => sum + l.quantity, 0),
      order_id: orderNumber(order.id),
    },
  };
  const response = await fetch(`${META_API}/${encodeURIComponent(pixel.pixelId)}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(clean({ data: [clean(event)], test_event_code: pixel.testEventCode, access_token: pixel.accessToken })),
    signal: AbortSignal.timeout(TIMEOUT),
    cache: 'no-store',
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !(json as { events_received?: number } | null)?.events_received) throw new Error(failure(response, json));
}

async function sendTikTok(pixel: Pixel, data: OrderData, context: OrderEventContext) {
  const { order } = data;
  const lines = contents(data);
  const event = {
    event: 'Purchase',
    event_time: Math.floor(order.createdAt.getTime() / 1000),
    event_id: purchaseEventId(order.id),
    user: clean({
      // TikTok hashes the E.164 number with its "+".
      phone: sha256(order.phone),
      external_id: sha256(`customer-${order.customerId}`),
      ip: publicIp(order.ip),
      user_agent: order.userAgent ?? undefined,
      ttclid: context.ttclid ?? undefined,
      ttp: context.ttp ?? undefined,
    }),
    page: clean({ url: context.sourceUrl ?? undefined }),
    properties: {
      currency: order.currency,
      value: fromMinor(order.total, order.currency),
      content_type: 'product',
      contents: lines.map((l) => ({ content_id: l.id, content_name: l.name, quantity: l.quantity, price: l.price })),
      order_id: orderNumber(order.id),
    },
  };
  const response = await fetch(TIKTOK_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Access-Token': pixel.accessToken ?? '' },
    body: JSON.stringify(clean({ event_source: 'web', event_source_id: pixel.pixelId, test_event_code: pixel.testEventCode, data: [event] })),
    signal: AbortSignal.timeout(TIMEOUT),
    cache: 'no-store',
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || (json as { code?: number } | null)?.code !== 0) throw new Error(failure(response, json));
}

/**
 * Sends a new order as a Purchase to every Meta and TikTok pixel with an access token that works for its
 * country and products. Same event id as the thank-you page, so each order is counted once. The result is
 * saved on the pixel for the admin page. Never throws: called after the response is sent.
 */
export async function sendOrderEvents(orderId: number, context: OrderEventContext): Promise<void> {
  try {
    const db = await getDb();
    const targets = await db
      .select()
      .from(pixels)
      .where(and(eq(pixels.active, true), isNotNull(pixels.accessToken)));
    if (targets.length === 0) return;
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return;
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const productIds = items.flatMap((i) => (i.productId ? [i.productId] : []));

    await Promise.all(
      targets
        .filter((pixel) => pixel.platform !== 'google' && applies(pixel, order.country, productIds))
        .map(async (pixel) => {
          let error: string | null = null;
          try {
            if (pixel.platform === 'meta') await sendMeta(pixel, { order, items }, context);
            else await sendTikTok(pixel, { order, items }, context);
          } catch (e) {
            error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
            console.warn(`[pixels] ${pixel.platform} ${pixel.pixelId}: order ${orderNumber(order.id)} not sent: ${error}`);
          }
          await db.update(pixels).set({ serverSentAt: new Date(), serverError: error }).where(eq(pixels.id, pixel.id));
        }),
    );
  } catch (error) {
    console.error('[pixels] server events failed', error);
  }
}
