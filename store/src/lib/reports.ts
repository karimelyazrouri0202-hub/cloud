import { desc, eq, gte, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { orderItems, orders, type OrderStatus } from '@/db/schema';
import { storeConfig } from './config';
import { fromMinor, toMinor } from './money';
import { CONFIRMED_STATUSES } from './status';

export const RANGES = {
  today: { label: 'اليوم', days: 1 },
  '7d': { label: '7 أيام', days: 7 },
  '30d': { label: '30 يوماً', days: 30 },
  '90d': { label: '90 يوماً', days: 90 },
} as const;
export type RangeKey = keyof typeof RANGES;

export function parseRange(value: unknown): RangeKey {
  return typeof value === 'string' && value in RANGES ? (value as RangeKey) : '30d';
}

/* ── Time zone helpers (reports group orders by the store's local day) ── */

function tzOffsetMs(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: storeConfig.timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

function localStartOfDay(date: Date): Date {
  const offset = tzOffsetMs(date);
  const local = new Date(date.getTime() + offset);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset);
}

const dayKey = (date: Date) => new Date(date.getTime() + tzOffsetMs(date)).toISOString().slice(0, 10);
const localHour = (date: Date) => new Date(date.getTime() + tzOffsetMs(date)).getUTCHours();

/** Converts an order amount to the base currency with the rate saved on the order. */
export function toBase(minor: number, currency: string, rate: number): number {
  const base = storeConfig.baseCurrency;
  if (currency === base && rate === 1) return minor;
  return toMinor(fromMinor(minor, currency) / (rate || 1), base);
}

type Row = {
  id: number;
  status: OrderStatus;
  total: number;
  shippingCost: number;
  fxRate: number;
  currency: string;
  country: string;
  createdAt: Date;
  cost: number;
};

export type Summary = {
  orders: number;
  confirmed: number;
  delivered: number;
  returned: number;
  confirmationRate: number | null;
  deliveryRate: number | null;
  revenue: number;
  profit: number;
};

function summarize(rows: Row[]): Summary {
  let confirmed = 0;
  let delivered = 0;
  let returned = 0;
  let revenue = 0;
  let profit = 0;
  for (const r of rows) {
    if (CONFIRMED_STATUSES.includes(r.status)) confirmed++;
    if (r.status === 'delivered') {
      delivered++;
      const total = toBase(r.total, r.currency, r.fxRate);
      revenue += total;
      profit += total - r.cost - toBase(r.shippingCost, r.currency, r.fxRate);
    } else if (r.status === 'returned') {
      returned++;
      profit -= toBase(r.shippingCost, r.currency, r.fxRate);
    }
  }
  return {
    orders: rows.length,
    confirmed,
    delivered,
    returned,
    confirmationRate: rows.length ? confirmed / rows.length : null,
    deliveryRate: delivered + returned ? delivered / (delivered + returned) : null,
    revenue,
    profit,
  };
}

export async function getDashboard(range: RangeKey) {
  const db = await getDb();
  const days = RANGES[range].days;
  const now = new Date();
  const start = new Date(localStartOfDay(now).getTime() - (days - 1) * 86400_000);
  const previousStart = new Date(start.getTime() - days * 86400_000);

  const rows: Row[] = await db
    .select({
      id: orders.id,
      status: orders.status,
      total: orders.total,
      shippingCost: orders.shippingCost,
      fxRate: orders.fxRate,
      currency: orders.currency,
      country: orders.country,
      createdAt: orders.createdAt,
      cost: sql<number>`coalesce(sum(${orderItems.unitCost} * ${orderItems.quantity}), 0)`.mapWith(Number),
    })
    .from(orders)
    .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(gte(orders.createdAt, previousStart))
    .groupBy(orders.id);

  const current = rows.filter((r) => r.createdAt >= start);
  const previous = rows.filter((r) => r.createdAt < start);

  // Orders over time: by hour for "today", by day otherwise.
  const buckets: { key: string; label: string; value: number }[] = [];
  if (days === 1) {
    const perHour = new Array(24).fill(0);
    for (const r of current) perHour[localHour(r.createdAt)]++;
    perHour.forEach((value, hour) => buckets.push({ key: String(hour), label: `${String(hour).padStart(2, '0')}:00`, value }));
  } else {
    const perDay = new Map<string, number>();
    for (const r of current) perDay.set(dayKey(r.createdAt), (perDay.get(dayKey(r.createdAt)) ?? 0) + 1);
    const dateLabel = new Intl.DateTimeFormat('ar-MA-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    for (let i = 0; i < days; i++) {
      const key = dayKey(new Date(start.getTime() + i * 86400_000 + 12 * 3600_000));
      buckets.push({ key, label: dateLabel.format(new Date(`${key}T12:00:00Z`)), value: perDay.get(key) ?? 0 });
    }
  }

  const byStatus = new Map<OrderStatus, number>();
  for (const r of current) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);

  const marketMap = new Map<string, { country: string; currency: string; orders: number; delivered: number; returned: number; revenue: number }>();
  for (const r of current) {
    const m = marketMap.get(r.country) ?? { country: r.country, currency: r.currency, orders: 0, delivered: 0, returned: 0, revenue: 0 };
    m.orders++;
    if (r.status === 'delivered') {
      m.delivered++;
      m.revenue += r.total;
    }
    if (r.status === 'returned') m.returned++;
    marketMap.set(r.country, m);
  }

  const topProducts = await db
    .select({
      productId: orderItems.productId,
      name: sql<string>`max(${orderItems.productName})`,
      orders: sql<number>`count(distinct ${orders.id})`.mapWith(Number),
      quantity: sql<number>`sum(${orderItems.quantity})`.mapWith(Number),
      delivered: sql<number>`count(distinct ${orders.id}) filter (where ${orders.status} = 'delivered')`.mapWith(Number),
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(gte(orders.createdAt, start))
    .groupBy(orderItems.productId)
    .orderBy(desc(sql`count(distinct ${orders.id})`))
    .limit(5);

  const recent = await db
    .select({
      id: orders.id,
      status: orders.status,
      customerName: orders.customerName,
      cityName: orders.cityName,
      total: orders.total,
      currency: orders.currency,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .orderBy(desc(orders.id))
    .limit(6);

  return {
    summary: summarize(current),
    previous: summarize(previous),
    buckets,
    byStatus,
    markets: [...marketMap.values()].sort((a, b) => b.orders - a.orders),
    topProducts,
    recent,
  };
}
