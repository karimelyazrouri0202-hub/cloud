import crypto from 'node:crypto';
import { and, count, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  blacklist,
  cities,
  customers,
  markets,
  orderEvents,
  orderItems,
  orders,
  productPrices,
  products,
  type OrderStatus,
} from '@/db/schema';
import { defaultLocale, type ContentLocale } from '@/i18n/config';
import { tr } from '@/i18n/format';
import { orderRateLimitPerHour, storeConfig } from './config';
import { normalizePhone } from './phone';
import { getMarketPricing, lineTotalFor } from './pricing';
import { EDITABLE_STATUSES, OPEN_STATUSES, TRANSITIONS } from './status';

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
  optionIndexes: number[];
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
  | { ok: true; orderId: number; token: string; duplicate: boolean }
  | { ok: false; error: OrderError; optionName?: string };

const clip = (value: string | undefined, max: number) => (value ? value.trim().slice(0, max) || null : null);

type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Delivery = { cityId: number | null; cityName: string; shippingFee: number; shippingCost: number };

/**
 * Where the parcel goes and what delivery costs. Markets with a city list need one of their cities
 * (fee per city); markets without one take the city as typed, with the market's flat fee.
 * `includeInactive` lets the admin keep a city that was switched off after the order.
 */
async function resolveDelivery(
  market: { id: number; shippingFee: number; shippingCost: number },
  cityId: number | null,
  typedName: string,
  options: { db?: Db | Tx; includeInactive?: boolean } = {},
): Promise<Delivery | null> {
  const db = options.db ?? (await getDb());
  const list = await db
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

  // City: picked from the market's list, or typed by the customer when the market has no list.
  const delivery = await resolveDelivery(market, input.cityId, input.cityName);
  if (!delivery) return { ok: false, error: 'city' };

  const phone = normalizePhone(input.phone, market.country);
  if (!phone) return { ok: false, error: 'phone' };

  // Product options (color, size…): stored in the admin language for the confirmation team.
  const variantParts: string[] = [];
  for (const [i, option] of product.options.entries()) {
    const index = input.optionIndexes[i];
    const value = Number.isInteger(index) ? option.values[index] : undefined;
    if (!value) return { ok: false, error: 'option', optionName: tr(option.name, input.locale) };
    variantParts.push(`${tr(option.name, defaultLocale)}: ${tr(value, defaultLocale)}`);
  }
  const variant = variantParts.join(' / ') || null;

  // 1. Blacklisted phone or IP.
  const blocked = await db
    .select({ id: blacklist.id })
    .from(blacklist)
    .where(input.ip ? or(eq(blacklist.phone, phone.e164), eq(blacklist.ip, input.ip)) : eq(blacklist.phone, phone.e164))
    .limit(1);
  if (blocked.length > 0) return { ok: false, error: 'blocked' };

  // 2. Duplicate: same phone + same product, still open, recently. Keep the first order.
  const since = new Date(Date.now() - storeConfig.duplicateWindowHours * 3600_000);
  const [duplicate] = await db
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
    .limit(1);
  if (duplicate) {
    await db.insert(orderEvents).values({
      orderId: duplicate.id,
      type: 'duplicate',
      note: `أعاد الزبون إرسال الطلب: ${quantity} قطعة${variant ? ` (${variant})` : ''}`,
    });
    return { ok: true, orderId: duplicate.id, token: duplicate.token, duplicate: true };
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
  const shippingFee = product.freeShipping ? 0 : delivery.shippingFee;
  const token = crypto.randomBytes(12).toString('base64url');

  const orderId = await db.transaction(async (tx) => {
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
        subtotal: lineTotal,
        shippingFee,
        total: lineTotal + shippingFee,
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
      })
      .returning({ id: orders.id });

    await tx.insert(orderItems).values({
      orderId: order.id,
      productId: product.id,
      productName: tr(product.name, defaultLocale),
      variant,
      quantity,
      lineTotal,
      unitCost: product.cost,
    });
    await tx.insert(orderEvents).values({ orderId: order.id, type: 'created', toStatus: 'new' });
    return order.id;
  });

  return { ok: true, orderId, token, duplicate: false };
}

/* ───────────────────────── Admin: status workflow ───────────────────────── */

type Result = { ok: true } | { ok: false; error: string };

export async function changeOrderStatus(input: {
  orderId: number;
  to: OrderStatus;
  adminId: number;
  note?: string | null;
  courier?: string | null;
  trackingNumber?: string | null;
}): Promise<Result> {
  const db = await getDb();
  return db.transaction(async (tx): Promise<Result> => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for('update');
    if (!order) return { ok: false, error: 'الطلب غير موجود' };
    if (!TRANSITIONS[order.status].includes(input.to)) return { ok: false, error: 'لا يمكن نقل الطلب إلى هذه الحالة' };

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

    // Customers who refuse parcels again and again are blacklisted automatically.
    if (input.to === 'returned') {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(orders)
        .where(and(eq(orders.phone, order.phone), eq(orders.status, 'returned')));
      if (n >= storeConfig.autoBlacklistAfterReturns) {
        await tx
          .insert(blacklist)
          .values({ phone: order.phone, reason: `تلقائي: ${n} طلبات مرتجعة`, createdBy: input.adminId })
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
}): Promise<Result> {
  const db = await getDb();
  return db.transaction(async (tx): Promise<Result> => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for('update');
    if (!order) return { ok: false, error: 'الطلب غير موجود' };
    if (!EDITABLE_STATUSES.includes(order.status)) return { ok: false, error: 'لا يمكن تعديل طلب بعد شحنه' };

    const name = input.name.trim().replace(/\s+/g, ' ');
    if (name.length < 2) return { ok: false, error: 'الاسم قصير جداً' };
    const address = input.address.trim();
    if (address.length < 3) return { ok: false, error: 'العنوان قصير جداً' };
    const phone = normalizePhone(input.phone, order.country);
    if (!phone) return { ok: false, error: 'رقم الهاتف غير صحيح' };

    const [market] = await tx.select().from(markets).where(eq(markets.id, order.marketId)).limit(1);
    if (!market) return { ok: false, error: 'السوق المرتبط بهذا الطلب لم يعد موجوداً' };
    const delivery = await resolveDelivery(market, input.cityId, input.cityName, { db: tx, includeInactive: true });
    if (!delivery) return { ok: false, error: input.cityId ? 'المدينة غير صحيحة' : 'اكتب اسم المدينة (حرفان على الأقل)' };

    const changes: string[] = [];
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    let subtotal = 0;
    let allFreeShipping = items.length > 0;

    for (const item of items) {
      const requested = input.quantities.get(item.id) ?? item.quantity;
      const quantity = Math.min(50, Math.max(1, Math.trunc(requested) || item.quantity));
      const [product] = item.productId
        ? await tx.select().from(products).where(eq(products.id, item.productId)).limit(1)
        : [];
      if (!product?.freeShipping) allFreeShipping = false;

      let lineTotal = item.lineTotal;
      if (quantity !== item.quantity) {
        if (product) {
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
        changes.push(`الكمية: ${item.quantity} ← ${quantity}`);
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
      changes.push('رقم الهاتف');
    }
    if (name !== order.customerName) changes.push('الاسم');
    if (delivery.cityId !== order.cityId || delivery.cityName !== order.cityName) changes.push(`المدينة: ${delivery.cityName}`);
    if (address !== order.address) changes.push('العنوان');
    const notes = input.notes.trim() || null;
    if (notes !== order.notes) changes.push('الملاحظات');

    const shippingFee = allFreeShipping ? 0 : delivery.shippingFee;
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
        .values({ orderId: order.id, adminId: input.adminId, type: 'edit', note: `تعديل: ${changes.join('، ')}` });
    }
    return { ok: true };
  });
}

export async function addOrderNote(orderId: number, adminId: number, note: string): Promise<Result> {
  const text = note.trim();
  if (!text) return { ok: false, error: 'الملاحظة فارغة' };
  const db = await getDb();
  await db.insert(orderEvents).values({ orderId, adminId, type: 'note', note: text.slice(0, 1000) });
  return { ok: true };
}
