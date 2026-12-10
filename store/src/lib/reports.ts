import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { orderItems, orders, type OrderStatus } from '@/db/schema';
import { storeConfig } from './config';
import { fromMinor, toMinor } from './money';
import { CONFIRMED_STATUSES } from './status';
import { addDays, dayKey, daysBetween, isDayKey, localHour, startOfDay } from './time';
import { visitBreakdown, visitsBetween } from './visits';

/* ───────────────────────── Periods ───────────────────────── */

/** Ready periods of the dashboard. `back`: days before today the period ends (1 = yesterday). */
export const PRESETS = {
  today: { label: 'اليوم', days: 1, back: 0 },
  yesterday: { label: 'أمس', days: 1, back: 1 },
  '7d': { label: '7 أيام', days: 7, back: 0 },
  '30d': { label: '30 يوماً', days: 30, back: 0 },
  '90d': { label: '90 يوماً', days: 90, back: 0 },
  '365d': { label: '12 شهراً', days: 365, back: 0 },
} as const;
export type PresetKey = keyof typeof PRESETS;

/** Longest period that can be chosen (a year, also in a leap year). */
export const MAX_RANGE_DAYS = 366;

export type DateRange = {
  /** The ready period, or 'custom' for dates chosen in the calendar. */
  key: PresetKey | 'custom';
  /** First and last day of the period, in the store's time zone (YYYY-MM-DD). */
  from: string;
  to: string;
  days: number;
  /** Today in the store's time zone: the last day that can be chosen. */
  today: string;
};

/** The period of the dashboard from its link: `?range=7d`, or `?from=2026-11-01&to=2026-11-30`. */
export function parseDateRange(params: { range?: string; from?: string; to?: string }, now = new Date()): DateRange {
  const today = dayKey(now);
  if (params.from || params.to) {
    let from = isDayKey(params.from) ? params.from : isDayKey(params.to) ? params.to : today;
    let to = isDayKey(params.to) ? params.to : from;
    if (from > to) [from, to] = [to, from];
    if (to > today) to = today;
    if (from > to) from = to;
    if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) from = addDays(to, -(MAX_RANGE_DAYS - 1));
    return { key: 'custom', from, to, days: daysBetween(from, to) + 1, today };
  }
  const key: PresetKey = params.range && Object.hasOwn(PRESETS, params.range) ? (params.range as PresetKey) : '30d';
  const preset = PRESETS[key];
  const to = addDays(today, -preset.back);
  return { key, from: addDays(to, -(preset.days - 1)), to, days: preset.days, today };
}

/** The period of the same length just before. */
export const previousRange = (range: DateRange): DateRange => ({
  ...range,
  key: 'custom',
  from: addDays(range.from, -range.days),
  to: addDays(range.from, -1),
});

const longDate = new Intl.DateTimeFormat('ar-MA-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('ar-MA-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

/** The dates of a period in words, e.g. «1 – 30 نوفمبر 2026». */
export const rangeLabel = (range: DateRange) =>
  range.from === range.to ? longDate.format(noon(range.from)) : longDate.formatRange(noon(range.from), noon(range.to));

/* ───────────────────────── Points of the charts ───────────────────────── */

/** One day: by hour. Up to 3 months: by day. Longer: by week. */
export type Step = 'hour' | 'day' | 'week';
export const stepOf = (range: DateRange): Step => (range.days === 1 ? 'hour' : range.days <= 92 ? 'day' : 'week');

/** The points of a period's chart, each with its key and its label. */
/**
 * Points of the charts: hours of the day, days, or weeks. Weeks end on the last day of the period, so the newest
 * point is a whole week and only the oldest one may be shorter.
 */
function chartPoints(range: DateRange): { key: string; label: string }[] {
  const step = stepOf(range);
  if (step === 'hour') return Array.from({ length: 24 }, (_, hour) => ({ key: String(hour), label: `${String(hour).padStart(2, '0')}:00` }));
  const size = step === 'day' ? 1 : 7;
  const count = Math.ceil(range.days / size);
  return Array.from({ length: count }, (_, i) => {
    // First day of the point: its last day (counted back from the end of the period) minus the rest of the step.
    const last = range.days - 1 - (count - 1 - i) * size;
    const day = addDays(range.from, Math.max(0, last - size + 1));
    return { key: day, label: shortDate.format(noon(day)) };
  });
}

/** Index of the point a time belongs to, -1 outside the period. */
function pointIndex(range: DateRange, day: string, hour: number): number {
  const offset = daysBetween(range.from, day);
  if (offset < 0 || offset >= range.days) return -1;
  const step = stepOf(range);
  if (step === 'hour') return hour;
  if (step === 'day') return offset;
  return Math.ceil(range.days / 7) - 1 - Math.floor((range.days - 1 - offset) / 7);
}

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

export async function getDashboard(range: DateRange) {
  const db = await getDb();
  const previous = previousRange(range);
  const start = startOfDay(range.from);
  const end = startOfDay(addDays(range.to, 1));
  const previousStart = startOfDay(previous.from);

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
    .where(and(gte(orders.createdAt, previousStart), lt(orders.createdAt, end)))
    .groupBy(orders.id);

  const current = rows.filter((r) => r.createdAt >= start);
  const before = rows.filter((r) => r.createdAt < start);

  // Orders over time: by hour for one day, by day, or by week for long periods.
  const buckets = chartPoints(range).map((point) => ({ ...point, value: 0 }));
  for (const r of current) {
    const i = pointIndex(range, dayKey(r.createdAt), localHour(r.createdAt));
    if (i >= 0) buckets[i].value++;
  }

  // Visitors over time, with the period before on the same points to compare.
  const byHour = stepOf(range) === 'hour';
  const [visitRows, previousVisitRows, visitTotals, previousVisitTotals] = await Promise.all([
    visitsBetween(range.from, range.to, byHour),
    visitsBetween(previous.from, previous.to, byHour),
    visitBreakdown(range.from, range.to),
    visitBreakdown(previous.from, previous.to),
  ]);
  const previousPoints = chartPoints(previous);
  const visitPoints = chartPoints(range).map((point, i) => ({
    ...point,
    value: 0,
    previous: 0,
    previousLabel: previousPoints[i]?.label ?? '',
  }));
  for (const r of visitRows) {
    const i = pointIndex(range, r.day, r.hour);
    if (i >= 0) visitPoints[i].value += r.visitors;
  }
  for (const r of previousVisitRows) {
    const i = pointIndex(previous, r.day, r.hour);
    if (i >= 0 && visitPoints[i]) visitPoints[i].previous += r.visitors;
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
    .where(and(gte(orders.createdAt, start), lt(orders.createdAt, end)))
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
    previous: summarize(before),
    buckets,
    visits: { points: visitPoints, ...visitTotals, previous: previousVisitTotals },
    byStatus,
    markets: [...marketMap.values()].sort((a, b) => b.orders - a.orders),
    topProducts,
    recent,
  };
}
