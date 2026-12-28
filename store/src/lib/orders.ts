import crypto from 'node:crypto';
import { and, asc, count, eq, gte, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  blacklist,
  cities,
  customers,
  markets,
  orderDeliveries,
  orderEvents,
  orderItems,
  orders,
  productCosts,
  productPrices,
  products,
  type Order,
  type OrderStatus,
  type Product,
} from '@/db/schema';
import { defaultLocale, type ContentLocale } from '@/i18n/config';
import { tr } from '@/i18n/format';
import { getBumpOffer, getUpsellOffers, isHiddenInMarket } from './catalog';
import { orderRateLimitPerHour } from './config';
import { formatMoney } from './money';
import { normalizePhone } from './phone';
import { costToBase, getMarketPricing, lineTotalFor } from './pricing';
import { fullPage, UPSELL_MINUTES } from './product-page';
import { citiesTyped, getCheckoutSettings } from './settings';
import { EDITABLE_STATUSES, OPEN_STATUSES, TRANSITIONS } from './status';
import { visitAttribution } from './visits';
import { msg } from '@/i18n/admin/msg';
import { fillStored, STORED } from '@/lib/stored-texts';

/* ───────────────────────── Storefront: create an order ───────────────────────── */

/**
 * Token of the customer's last order, for the thank-you page. The token is not put in that page's URL,
 * because pixels send page URLs to the ad platforms and the token opens the order's details.
 */
export const LAST_ORDER_COOKIE = 'last_order';

export type OrderError = 'name' | 'phone' | 'city' | 'address' | 'option' | 'stock' | 'blocked' | 'rate' | 'generic';

export type NewOrderInput = {
  productId: number;
  quantity: number;
  /** Index of the chosen value of each option: one row per piece, or a single row for all the pieces. */
  pieceOptions: number[][];
  /** "Add to your order" ticked: that product and the index of the chosen value of each of its options. */
  bump: { productId: number; options: number[] } | null;
  marketCountry: string;
  /** Chosen city, for markets with a city list. */
  cityId: number | null;
  /** City typed by the customer, for markets without a city list. */
  cityName: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  /** Language or Arabic dialect the customer ordered in (ar-MA, fr…). */
  locale: ContentLocale;
  ip: string | null;
  userAgent: string | null;
  fbp: string | null;
  fbc: string | null;
  utm: { source?: string; medium?: string; campaign?: string; content?: string };
};

export type CreateOrderResult =
  /** `holdUntil`: the thank-you page offers products to add, so the order goes to the integrations only then. */
  | { ok: true; orderId: number; token: string; duplicate: boolean; holdUntil: Date | null }
  | { ok: false; error: OrderError; optionName?: string };

const clip = (value: string | undefined, max: number) => (value ? value.trim().slice(0, max) || null : null);

/**
 * Same choice for every piece: "اللون: أسود". Different ones: "اللون: أسود ×2 + اللون: أبيض ×1".
 * The number comes last: after a Latin letter such as "S", a number before an Arabic word is shown in the wrong place.
 */
function variantText(pieces: string[]): string | null {
  const counts = new Map<string, number>();
  for (const piece of pieces) counts.set(piece, (counts.get(piece) ?? 0) + 1);
  if (counts.size < 2) return pieces[0] || null;
  return [...counts].map(([piece, n]) => `${piece} ×${n}`).join(' + ');
}

/**
 * Chosen options of one piece in the admin language for the confirmation team ("اللون: أسود / المقاس: L"),
 * or the name of the first option without a valid choice, in the customer's language.
 */
function chosenOptions(product: Product, values: number[], locale: ContentLocale): { text: string } | { missing: string } {
  const parts: string[] = [];
  for (const [i, option] of product.options.entries()) {
    const value = option.values[values[i] ?? -1];
    if (!value) return { missing: tr(option.name, locale) };
    parts.push(`${tr(option.name, defaultLocale)}: ${tr(value, defaultLocale)}`);
  }
  return { text: parts.join(' / ') };
}

type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Delivery = { cityId: number | null; cityName: string; shippingFee: number; shippingCost: number };

/**
 * Where the parcel goes and what delivery costs. When the store lets customers type their city (`typed`), or the
 * market has no city list, the city is taken as typed with the market's flat fee; otherwise it must be one of the
 * market's cities (fee per city). `includeInactive` lets the admin keep a city that was switched off after the order.
 */
async function resolveDelivery(
  market: { id: number; shippingFee: number; shippingCost: number },
  cityId: number | null,
  typedName: string,
  options: { typed: boolean; db?: Db | Tx; includeInactive?: boolean },
): Promise<Delivery | null> {
  const db = options.db ?? (await getDb());
  const list = options.typed
    ? []
    : await db
        .select()
        .from(cities)
        .where(options.includeInactive ? eq(cities.marketId, market.id) : and(eq(cities.marketId, market.id), eq(cities.active, true)));
  if (list.length > 0) {
    const city = cityId ? list.find((c) => c.id === cityId) : undefined;
    if (!city) return null;
    return { cityId: city.id, cityName: tr(city.name, defaultLocale), shippingFee: city.shippingFee, shippingCost: city.shippingCost };
  }
  const cityName = typedName.trim().replace(/\s+/g, ' ');
  if (cityName.length < 2 || cityName.length > 80) return null;
  return { cityId: null, cityName, shippingFee: market.shippingFee, shippingCost: market.shippingCost };
}

/**
 * What one piece of a product costs you in the order's country, in the base currency for the profit reports: the
 * cost written for that country (in its currency, converted with the order's rate), else the product's cost.
 */
async function unitCostIn(
  db: Db | Tx,
  product: Pick<Product, 'id' | 'cost'>,
  market: { id: number; currency: string; rate: number },
): Promise<number> {
  const [row] = await db
    .select({ cost: productCosts.cost })
    .from(productCosts)
    .where(and(eq(productCosts.productId, product.id), eq(productCosts.marketId, market.id)))
    .limit(1);
  return row ? costToBase(row.cost, market) : product.cost;
}

export async function createOrder(input: NewOrderInput): Promise<CreateOrderResult> {
  const db = await getDb();

  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 80) return { ok: false, error: 'name' };
  const address = input.address.trim();
  if (address.length < 3 || address.length > 300) return { ok: false, error: 'address' };
  const quantity = Math.trunc(input.quantity);
  if (!(quantity >= 1 && quantity <= 50)) return { ok: false, error: 'generic' };

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, input.productId), eq(products.active, true)))
    .limit(1);
  const [market] = await db
    .select()
    .from(markets)
    .where(and(eq(markets.country, input.marketCountry), eq(markets.active, true)))
    .limit(1);
  if (!product || !market) return { ok: false, error: 'generic' };
  if (await isHiddenInMarket(market.id, product.id)) return { ok: false, error: 'generic' };

  // City: typed by the customer (store setting, or a market without a list), or picked from the market's list.
  const delivery = await resolveDelivery(market, input.cityId, input.cityName, { typed: await citiesTyped() });
  if (!delivery) return { ok: false, error: 'city' };

  const phone = normalizePhone(input.phone, market.country);
  if (!phone) return { ok: false, error: 'phone' };

  // Product options (color, size…) of each piece: stored in the admin language for the confirmation team.
  const pieces: string[] = [];
  for (let piece = 0; piece < (input.pieceOptions.length > 1 ? quantity : 1); piece++) {
    const chosen = chosenOptions(product, input.pieceOptions[piece] ?? [], input.locale);
    if ('missing' in chosen) return { ok: false, error: 'option', optionName: chosen.missing };
    pieces.push(chosen.text);
  }
  const variant = variantText(pieces);

  // "Add to your order": only the product offered on this product's page, at its price there. If it cannot be
  // sold any more (changed, hidden, sold out), the order is placed without it and the team is told.
  let bump: { product: Product; variant: string | null; price: number } | null = null;
  let missedBump: string | null = null;
  if (input.bump) {
    const offer = await getBumpOffer(market, product.id, fullPage(product.page).bump);
    const chosen = offer?.product.id === input.bump.productId ? chosenOptions(offer.product, input.bump.options, input.locale) : null;
    if (offer && chosen && 'text' in chosen) bump = { product: offer.product, variant: chosen.text || null, price: offer.price };
    else {
      const [wanted] = await db.select({ name: products.name }).from(products).where(eq(products.id, input.bump.productId)).limit(1);
      missedBump = wanted ? tr(wanted.name, defaultLocale) : `#${input.bump.productId}`;
    }
  }
  const bumpText = bump ? ` + ${tr(bump.product.name, defaultLocale)}${bump.variant ? ` (${bump.variant})` : ''}` : '';

  // 1. Blacklisted phone or IP.
  const blocked = await db
    .select({ id: blacklist.id })
    .from(blacklist)
    .where(input.ip ? or(eq(blacklist.phone, phone.e164), eq(blacklist.ip, input.ip)) : eq(blacklist.phone, phone.e164))
    .limit(1);
  if (blocked.length > 0) return { ok: false, error: 'blocked' };

  // 2. Duplicate: same phone + same product, still open, recently. Keep the first order. 0 hours: never.
  const { duplicateHours } = await getCheckoutSettings();
  const since = new Date(Date.now() - duplicateHours * 3600_000);
  const [duplicate] =
    duplicateHours > 0
      ? await db
          .select({ id: orders.id, token: orders.token })
          .from(orders)
          .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
          .where(
            and(
              eq(orders.phone, phone.e164),
              eq(orderItems.productId, product.id),
              inArray(orders.status, OPEN_STATUSES),
              gte(orders.createdAt, since),
            ),
          )
          .limit(1)
      : [];
  if (duplicate) {
    await db.insert(orderEvents).values({
      orderId: duplicate.id,
      type: 'duplicate',
      note: fillStored(STORED.resent, { quantity, details: `${variant ? ` (${variant})` : ''}${bumpText}` }),
    });
    return { ok: true, orderId: duplicate.id, token: duplicate.token, duplicate: true, holdUntil: null };
  }

  // 3. Too many orders from one IP (bots, fake orders).
  if (input.ip) {
    const [{ n }] = await db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.ip, input.ip), gte(orders.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= orderRateLimitPerHour()) return { ok: false, error: 'rate' };
  }

  // 4. Stock.
  if (product.trackStock && product.stock < quantity) return { ok: false, error: 'stock' };

  // Prices are always computed on the server: the browser only sends the quantity.
  const [override] = await db
    .select()
    .from(productPrices)
    .where(and(eq(productPrices.productId, product.id), eq(productPrices.marketId, market.id)))
    .limit(1);
  const pricing = getMarketPricing(product, market, override ?? null);
  const lineTotal = lineTotalFor(pricing, quantity);
  const subtotal = lineTotal + (bump?.price ?? 0);
  const unitCost = await unitCostIn(db, product, market);
  const bumpCost = bump ? await unitCostIn(db, bump.product, market) : 0;
  const shippingFee = product.freeShipping ? 0 : delivery.shippingFee;
  const token = crypto.randomBytes(12).toString('base64url');
  // Where the customer came from, for the reports by source, device and landing page. Never blocks an order.
  const attribution = await visitAttribution({
    ip: input.ip,
    userAgent: input.userAgent,
    utmSource: input.utm.source ?? '',
    fbclid: !!input.fbc,
  }).catch((error: unknown) => {
    console.error('[order] visit not found', error);
    return null;
  });
  // Products the thank-you page will offer to add to this order.
  const upsell = (await getUpsellOffers(market, product, [product.id, ...(bump ? [bump.product.id] : [])])).some((o) => !o.added);

  const created = await db.transaction(async (tx) => {
    const [customer] = await tx
      .insert(customers)
      .values({ phone: phone.e164, name })
      .onConflictDoUpdate({ target: customers.phone, set: { name } })
      .returning({ id: customers.id });

    const [order] = await tx
      .insert(orders)
      .values({
        token,
        status: 'new',
        customerId: customer.id,
        marketId: market.id,
        cityId: delivery.cityId,
        customerName: name,
        phone: phone.e164,
        country: market.country,
        cityName: delivery.cityName,
        address,
        notes: clip(input.notes, 500),
        locale: input.locale,
        currency: market.currency,
        subtotal,
        shippingFee,
        total: subtotal + shippingFee,
        shippingCost: delivery.shippingCost,
        fxRate: market.rate,
        ip: input.ip,
        userAgent: input.userAgent,
        utmSource: clip(input.utm.source, 100),
        utmMedium: clip(input.utm.medium, 100),
        utmCampaign: clip(input.utm.campaign, 200),
        utmContent: clip(input.utm.content, 200),
        fbp: clip(input.fbp ?? undefined, 200),
        fbc: clip(input.fbc ?? undefined, 300),
        trafficSource: attribution?.source ?? null,
        device: attribution?.device ?? null,
        landingPage: attribution?.landing ?? null,
        visitor: attribution?.visitor ?? null,
      })
      .returning({ id: orders.id, createdAt: orders.createdAt });

    // The product of the page first: the order page and the reports take the first item as the main one.
    await tx.insert(orderItems).values([
      { orderId: order.id, productId: product.id, productName: tr(product.name, defaultLocale), variant, quantity, lineTotal, unitCost },
      ...(bump
        ? [
            {
              orderId: order.id,
              productId: bump.product.id,
              productName: tr(bump.product.name, defaultLocale),
              variant: bump.variant,
              quantity: 1,
              lineTotal: bump.price,
              unitCost: bumpCost,
              source: 'bump' as const,
            },
          ]
        : []),
    ]);
    await tx.insert(orderEvents).values({ orderId: order.id, type: 'created', toStatus: 'new' });
    if (missedBump) {
      await tx.insert(orderEvents).values({
        orderId: order.id,
        type: 'note',
        note: fillStored(STORED.bumpMissing, { product: missedBump }),
      });
    }
    return order;
  });

  const holdUntil = upsell ? new Date(upsellDeadline(created).getTime() + UPSELL_SEND_DELAY) : null;
  return { ok: true, orderId: created.id, token, duplicate: false, holdUntil };
}

/* ───────────────────────── Storefront: thank-you page offer ───────────────────────── */

/** End of the thank-you page offer of an order. */
export const upsellDeadline = (order: Pick<Order, 'createdAt'>) => new Date(order.createdAt.getTime() + UPSELL_MINUTES * 60_000);
/** The order leaves a little after the offer, so that a product added at the last second leaves with it. */
const UPSELL_SEND_DELAY = 30_000;

/**
 * Whether the customer can still add the thank-you page offer to their order: during its first minutes, while the
 * team has not handled it, and before it left for Google Sheets, COD Services or a webhook.
 */
export async function canAddToOrder(order: Pick<Order, 'id' | 'status' | 'createdAt'>, db?: Db | Tx): Promise<boolean> {
  if (order.status !== 'new' || Date.now() >= upsellDeadline(order).getTime()) return false;
  const conn = db ?? (await getDb());
  const [sent] = await conn
    .select({ id: orderDeliveries.id })
    .from(orderDeliveries)
    .where(and(eq(orderDeliveries.orderId, order.id), or(isNotNull(orderDeliveries.sentAt), isNotNull(orderDeliveries.claimedAt))))
    .limit(1);
  return !sent;
}

export type UpsellError = 'closed' | 'option' | 'stock' | 'generic';

/**
 * Thank-you page: adds one piece of a product of the offer to the customer's order, at the offer's price. Same
 * parcel, so the delivery fee does not change. The offer and its price are computed again here.
 * `added`: false when the product was already in the order (double tap).
 */
export async function addUpsellItem(input: {
  token: string;
  productId: number;
  /** Index of the chosen value of each option of the product (color, size…). */
  options: number[];
  locale: ContentLocale;
}): Promise<{ ok: true; orderId: number; added: boolean } | { ok: false; error: UpsellError; optionName?: string }> {
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.token, input.token)).limit(1);
  if (!order) return { ok: false, error: 'generic' };
  if (!(await canAddToOrder(order))) return { ok: false, error: 'closed' };

  const items = await db
    .select({ productId: orderItems.productId })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(orderItems.id));
  const mainId = items[0]?.productId;
  const [main] = mainId ? await db.select().from(products).where(eq(products.id, mainId)).limit(1) : [];
  const [market] = await db.select().from(markets).where(eq(markets.id, order.marketId)).limit(1);
  if (!main || !market || market.currency !== order.currency) return { ok: false, error: 'stock' };
  const inOrder = items.flatMap((item) => (item.productId ? [item.productId] : []));
  const offer = (await getUpsellOffers(market, main, inOrder)).find((o) => o.product.id === input.productId);
  if (!offer) return { ok: false, error: 'stock' };
  if (offer.added) return { ok: true, orderId: order.id, added: false };
  const chosen = chosenOptions(offer.product, input.options, input.locale);
  if ('missing' in chosen) return { ok: false, error: 'option', optionName: chosen.missing };
  const name = tr(offer.product.name, defaultLocale);
  // At the rate saved on the order, like the rest of it.
  const unitCost = await unitCostIn(db, offer.product, { id: market.id, currency: order.currency, rate: order.fxRate });

  const result = await db.transaction(async (tx) => {
    // One addition at a time per order (double tap, two tabs), and only while the offer is open.
    const [locked] = await tx
      .select({ id: orders.id, status: orders.status, createdAt: orders.createdAt })
      .from(orders)
      .where(eq(orders.id, order.id))
      .for('update');
    if (!locked || !(await canAddToOrder(locked, tx))) return 'closed';
    const [already] = await tx
      .select({ id: orderItems.id })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, order.id), eq(orderItems.productId, offer.product.id)))
      .limit(1);
    if (already) return 'already';
    await tx.insert(orderItems).values({
      orderId: order.id,
      productId: offer.product.id,
      productName: name,
      variant: chosen.text || null,
      quantity: 1,
      lineTotal: offer.price,
      unitCost,
      source: 'upsell',
    });
    await tx
      .update(orders)
      .set({ subtotal: sql`${orders.subtotal} + ${offer.price}`, total: sql`${orders.total} + ${offer.price}`, updatedAt: new Date() })
      .where(eq(orders.id, order.id));
    await tx.insert(orderEvents).values({
      orderId: order.id,
      type: 'edit',
      note: fillStored(STORED.upsell, {
        product: `${name}${chosen.text ? ` (${chosen.text})` : ''}`,
        price: formatMoney(offer.price, order.currency, defaultLocale),
      }),
    });
    return 'added';
  });
  return result === 'closed' ? { ok: false, error: 'closed' } : { ok: true, orderId: order.id, added: result === 'added' };
}

/* ───────────────────────── Admin: status workflow ───────────────────────── */

type Result = { ok: true } | { ok: false; error: string };

/**
 * How far an order has travelled. The delivery company may only move it forward, so a late or repeated answer
 * never drags a delivered order back to "new". A refusal comes after delivery, hence `returned` above `delivered`.
 */
const STATUS_RANK: Record<OrderStatus, number> = {
  new: 0,
  no_answer: 1,
  postponed: 1,
  confirmed: 2,
  shipped: 3,
  cancelled: 4,
  delivered: 4,
  returned: 5,
};

/** Whether the delivery company's word may replace what the order says now. */
export function courierMayChange(from: OrderStatus, to: OrderStatus): boolean {
  // An order the admin cancelled stays cancelled: the company's list often keeps showing it for a while.
  if (from === 'cancelled') return false;
  return STATUS_RANK[to] > STATUS_RANK[from];
}

export async function changeOrderStatus(input: {
  orderId: number;
  to: OrderStatus;
  /** Null: nobody pressed a button — the delivery company's own status, brought in by the every-minute task. */
  adminId: number | null;
  /**
   * The status comes from the delivery company: the admin's steps do not apply (an order can go straight from
   * `new` to `delivered`), and `courierMayChange` decides instead.
   */
  fromCourier?: boolean;
  note?: string | null;
  courier?: string | null;
  trackingNumber?: string | null;
}): Promise<Result> {
  const db = await getDb();
  // Read before the transaction: the local database answers one query at a time.
  const { afterReturns } = await getCheckoutSettings();
  return db.transaction(async (tx): Promise<Result> => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for('update');
    if (!order) return { ok: false, error: msg('الطلب غير موجود') };
    const allowed = input.fromCourier ? courierMayChange(order.status, input.to) : TRANSITIONS[order.status].includes(input.to);
    if (!allowed) return { ok: false, error: msg('لا يمكن نقل الطلب إلى هذه الحالة') };

    const now = new Date();
    const set: Partial<typeof orders.$inferInsert> = { status: input.to, updatedAt: now };
    if (input.to === 'no_answer') set.callAttempts = order.callAttempts + 1;
    if (input.to === 'confirmed') set.confirmedAt = now;
    if (input.to === 'delivered') set.deliveredAt = now;
    if (input.to === 'shipped') {
      set.shippedAt = now;
      set.courier = input.courier?.trim() || order.courier;
      set.trackingNumber = input.trackingNumber?.trim() || order.trackingNumber;
    }

    // Stock leaves the warehouse when the order is confirmed, and comes back if it is cancelled or returned.
    const reserve = input.to === 'confirmed' && !order.stockReserved;
    const release = (input.to === 'cancelled' || input.to === 'returned') && order.stockReserved;
    if (reserve || release) {
      const items = await tx
        .select({ productId: orderItems.productId, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));
      for (const item of items) {
        if (!item.productId) continue;
        const delta = reserve ? -item.quantity : item.quantity;
        await tx
          .update(products)
          .set({ stock: sql`${products.stock} + ${delta}` })
          .where(and(eq(products.id, item.productId), eq(products.trackStock, true)));
      }
      set.stockReserved = reserve;
    }

    await tx.update(orders).set(set).where(eq(orders.id, order.id));
    await tx.insert(orderEvents).values({
      orderId: order.id,
      adminId: input.adminId,
      type: 'status',
      fromStatus: order.status,
      toStatus: input.to,
      note: input.note?.trim() || null,
    });

    // Customers who refuse parcels again and again are blacklisted automatically (0 in the settings: never).
    if (input.to === 'returned' && afterReturns > 0) {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(orders)
        .where(and(eq(orders.phone, order.phone), eq(orders.status, 'returned')));
      if (n >= afterReturns) {
        await tx
          .insert(blacklist)
          .values({ phone: order.phone, reason: fillStored(STORED.autoBlocked, { n }), createdBy: input.adminId })
          .onConflictDoNothing();
      }
    }
    return { ok: true };
  });
}

/* ───────────────────────── Admin: edit order details ───────────────────────── */

export async function updateOrderDetails(input: {
  orderId: number;
  adminId: number;
  name: string;
  phone: string;
  cityId: number | null;
  /** Typed city, for markets without a city list. */
  cityName: string;
  address: string;
  notes: string;
  quantities: Map<number, number>;
  /** Options of the items (color, size…) as corrected by the team. */
  variants: Map<number, string>;
}): Promise<Result> {
  const db = await getDb();
  // Read before the transaction: the local database answers one query at a time.
  const typed = await citiesTyped();
  return db.transaction(async (tx): Promise<Result> => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for('update');
    if (!order) return { ok: false, error: msg('الطلب غير موجود') };
    if (!EDITABLE_STATUSES.includes(order.status)) return { ok: false, error: msg('لا يمكن تعديل طلب بعد شحنه') };

    const name = input.name.trim().replace(/\s+/g, ' ');
    if (name.length < 2) return { ok: false, error: msg('الاسم قصير جداً') };
    const address = input.address.trim();
    if (address.length < 3) return { ok: false, error: msg('العنوان قصير جداً') };
    const phone = normalizePhone(input.phone, order.country);
    if (!phone) return { ok: false, error: msg('رقم الهاتف غير صحيح') };

    const [market] = await tx.select().from(markets).where(eq(markets.id, order.marketId)).limit(1);
    if (!market) return { ok: false, error: msg('السوق المرتبط بهذا الطلب لم يعد موجوداً') };
    const delivery = await resolveDelivery(market, input.cityId, input.cityName, { typed, db: tx, includeInactive: true });
    if (!delivery) return { ok: false, error: input.cityId ? msg('المدينة غير صحيحة') : msg('اكتب اسم المدينة (حرفان على الأقل)') };

    const changes: string[] = [];
    // The first item is the product ordered from its page; the next ones were added with «أضف إلى طلبك» or on the
    // thank-you page.
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(asc(orderItems.id));
    let subtotal = 0;
    let freeShipping = false;

    for (const [index, item] of items.entries()) {
      const requested = input.quantities.get(item.id) ?? item.quantity;
      const quantity = Math.min(50, Math.max(1, Math.trunc(requested) || item.quantity));
      const [product] = item.productId
        ? await tx.select().from(products).where(eq(products.id, item.productId)).limit(1)
        : [];
      // As when the order was placed: the free delivery of the main product counts for the whole parcel.
      if (index === 0) freeShipping = !!product?.freeShipping;
      const which = items.length > 1 ? ` (${item.productName})` : '';

      let lineTotal = item.lineTotal;
      if (quantity !== item.quantity) {
        // The main product takes the price of its quantity offers; added products keep their lower price per piece.
        if (product && index === 0) {
          const [override] = await tx
            .select()
            .from(productPrices)
            .where(and(eq(productPrices.productId, product.id), eq(productPrices.marketId, market.id)))
            .limit(1);
          lineTotal = lineTotalFor(getMarketPricing(product, market, override ?? null), quantity);
        } else {
          lineTotal = Math.round((item.lineTotal / item.quantity) * quantity);
        }
        if (order.stockReserved && item.productId) {
          await tx
            .update(products)
            .set({ stock: sql`${products.stock} - ${quantity - item.quantity}` })
            .where(and(eq(products.id, item.productId), eq(products.trackStock, true)));
        }
        await tx.update(orderItems).set({ quantity, lineTotal }).where(eq(orderItems.id, item.id));
        changes.push(fillStored(STORED.quantity, { which, from: item.quantity, to: quantity }));
      }
      const variant = input.variants.get(item.id)?.trim().replace(/\s+/g, ' ').slice(0, 500);
      if (variant !== undefined && (variant || null) !== item.variant) {
        await tx.update(orderItems).set({ variant: variant || null }).where(eq(orderItems.id, item.id));
        changes.push(fillStored(STORED.options, { which, options: variant || msg('بدون') }));
      }
      subtotal += lineTotal;
    }

    let customerId = order.customerId;
    if (phone.e164 !== order.phone) {
      const [customer] = await tx
        .insert(customers)
        .values({ phone: phone.e164, name })
        .onConflictDoUpdate({ target: customers.phone, set: { name } })
        .returning({ id: customers.id });
      customerId = customer.id;
      changes.push(msg('رقم الهاتف'));
    }
    if (name !== order.customerName) changes.push(msg('الاسم'));
    if (delivery.cityId !== order.cityId || delivery.cityName !== order.cityName) changes.push(fillStored(STORED.city, { city: delivery.cityName }));
    if (address !== order.address) changes.push(msg('العنوان'));
    const notes = input.notes.trim() || null;
    if (notes !== order.notes) changes.push(msg('الملاحظات'));

    const shippingFee = freeShipping ? 0 : delivery.shippingFee;
    await tx
      .update(orders)
      .set({
        customerId,
        customerName: name,
        phone: phone.e164,
        cityId: delivery.cityId,
        cityName: delivery.cityName,
        address,
        notes,
        subtotal,
        shippingFee,
        total: subtotal + shippingFee,
        shippingCost: delivery.shippingCost,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    if (changes.length > 0) {
      await tx
        .insert(orderEvents)
        .values({ orderId: order.id, adminId: input.adminId, type: 'edit', note: fillStored(STORED.edited, { changes: changes.join('، ') }) });
    }
    return { ok: true };
  });
}

export async function addOrderNote(orderId: number, adminId: number, note: string): Promise<Result> {
  const text = note.trim();
  if (!text) return { ok: false, error: msg('الملاحظة فارغة') };
  const db = await getDb();
  await db.insert(orderEvents).values({ orderId, adminId, type: 'note', note: text.slice(0, 1000) });
  return { ok: true };
}
