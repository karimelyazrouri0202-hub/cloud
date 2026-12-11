import { and, asc, count, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { markets, orderItems, orders, products, type OrderStatus } from '@/db/schema';
import { defaultLocale } from '@/i18n/config';
import { tr } from '@/i18n/format';
import { storeConfig } from './config';
import { currencyDigits, fromMinor } from './money';
import { CONFIRMED_STATUSES } from './status';
import { addDays, dayKey, daysBetween, isDayKey, localHour, startOfDay } from './time';
import { productVisitors, visitBreakdown, visitsBetween } from './visits';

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

/* ───────────────────────── Country and product ───────────────────────── */

/** What the dashboard shows: one country and/or one product, null for all. */
export type DashboardFilter = { country: string | null; productId: number | null };

/** The countries (markets) and products the dashboard can be shown for. */
export async function dashboardChoices() {
  const db = await getDb();
  const [marketRows, productRows] = await Promise.all([
    db
      .select({ country: markets.country, currency: markets.currency, rate: markets.rate, active: markets.active })
      .from(markets)
      .orderBy(desc(markets.active), asc(markets.sortOrder), asc(markets.id)),
    db
      .select({ id: products.id, name: products.name, active: products.active })
      .from(products)
      .orderBy(desc(products.active), asc(products.sortOrder), asc(products.id)),
  ]);
  return {
    markets: marketRows,
    products: productRows.map((product) => ({ id: product.id, name: tr(product.name, defaultLocale), active: product.active })),
  };
}
export type DashboardChoices = Awaited<ReturnType<typeof dashboardChoices>>;

/** The country and product of the dashboard link (`?country=SA&product=3`), when they exist. */
export function parseFilter(params: { country?: string; product?: string }, choices: DashboardChoices): DashboardFilter {
  return {
    country: choices.markets.find((m) => m.country === params.country)?.country ?? null,
    productId: choices.products.find((product) => String(product.id) === params.product)?.id ?? null,
  };
}

/* ───────────────────────── Money in one currency ───────────────────────── */

/**
 * Amounts of a report in one currency, in minor units (not rounded). Orders in that currency count as they are:
 * the real amounts. Orders in another currency are converted with the rate saved on each order.
 */
type Money = {
  currency: string;
  /** An amount of an order (in its currency). */
  amount: (minor: number, currency: string, rate: number) => number;
  /** A product cost (in the base currency), at the rate of the order. */
  cost: (baseMinor: number, currency: string, rate: number) => number;
};

/** `rateNow`: units of `currency` for 1 unit of the base currency today, for orders in other currencies. */
function moneyIn(currency: string, rateNow: number): Money {
  const base = storeConfig.baseCurrency;
  const minor = (major: number) => major * 10 ** currencyDigits(currency);
  return {
    currency,
    amount(value, from, rate) {
      if (from === currency) return value;
      const inBase = from === base ? fromMinor(value, base) : fromMinor(value, from) / (rate || 1);
      return minor(currency === base ? inBase : inBase * rateNow);
    },
    cost(value, from, rate) {
      if (currency === base) return value;
      return minor(fromMinor(value, base) * (from === currency ? rate : rateNow));
    },
  };
}

/** Converts an order amount to the base currency with the rate saved on the order. */
export function toBase(minor: number, currency: string, rate: number): number {
  return Math.round(moneyIn(storeConfig.baseCurrency, 1).amount(minor, currency, rate));
}

/* ───────────────────────── Orders ───────────────────────── */

type OrderRow = {
  id: number;
  status: OrderStatus;
  total: number;
  shippingCost: number;
  fxRate: number;
  currency: string;
  country: string;
  createdAt: Date;
  /** Cost of the products counted (all, or the chosen product), in the base currency. */
  cost: number;
  /**
   * Part of the order counted: 1, or for one product the share of its lines in the order. The amount and the
   * courier cost of an order are split between its products by their price.
   */
  share: number;
  /** Ordered on the product's own page, not added in the form or after ordering: counted in its conversion. */
  fromPage: boolean;
};

/** Orders made in a period, of the country and with the product of the filter. */
async function orderRows(start: Date, end: Date, filter: DashboardFilter): Promise<OrderRow[]> {
  const db = await getDb();
  const productId = filter.productId;
  const mine = productId === null ? sql`true` : sql`${orderItems.productId} = ${productId}`;
  const rows = await db
    .select({
      id: orders.id,
      status: orders.status,
      total: orders.total,
      shippingCost: orders.shippingCost,
      fxRate: orders.fxRate,
      currency: orders.currency,
      country: orders.country,
      createdAt: orders.createdAt,
      lines: sql<number>`coalesce(sum(${orderItems.lineTotal}), 0)`.mapWith(Number),
      mineLines: sql<number>`coalesce(sum(${orderItems.lineTotal}) filter (where ${mine}), 0)`.mapWith(Number),
      items: sql<number>`count(${orderItems.id})`.mapWith(Number),
      mineItems: sql<number>`count(${orderItems.id}) filter (where ${mine})`.mapWith(Number),
      cost: sql<number>`coalesce(sum(${orderItems.unitCost} * ${orderItems.quantity}) filter (where ${mine}), 0)`.mapWith(Number),
      fromPage: sql<boolean>`coalesce(bool_or(${orderItems.source} = 'page') filter (where ${mine}), false)`,
    })
    .from(orders)
    .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(and(gte(orders.createdAt, start), lt(orders.createdAt, end), filter.country ? eq(orders.country, filter.country) : undefined))
    .groupBy(orders.id)
    .having(productId === null ? undefined : sql`bool_or(${orderItems.productId} = ${productId})`);
  return rows.map(({ lines, mineLines, items, mineItems, fromPage, ...row }) => ({
    ...row,
    share: productId === null ? 1 : lines > 0 ? mineLines / lines : items > 0 ? mineItems / items : 0,
    fromPage: productId === null || Boolean(fromPage),
  }));
}

type ProductLine = OrderRow & { productId: number | null; name: string };

/** Orders of a period (of one country, or all) split by product: a row for each product of each order. */
async function productLines(start: Date, end: Date, country: string | null): Promise<ProductLine[]> {
  const db = await getDb();
  const rows = await db
    .select({
      productId: orderItems.productId,
      name: sql<string>`max(${orderItems.productName})`,
      id: orders.id,
      status: orders.status,
      total: orders.total,
      shippingCost: orders.shippingCost,
      fxRate: orders.fxRate,
      currency: orders.currency,
      country: orders.country,
      createdAt: orders.createdAt,
      lines: sql<number>`sum(${orderItems.lineTotal})`.mapWith(Number),
      items: count(orderItems.id),
      cost: sql<number>`sum(${orderItems.unitCost} * ${orderItems.quantity})`.mapWith(Number),
      fromPage: sql<boolean>`bool_or(${orderItems.source} = 'page')`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(gte(orders.createdAt, start), lt(orders.createdAt, end), country ? eq(orders.country, country) : undefined))
    .groupBy(orderItems.productId, orders.id);
  // Lines of each whole order, to split it between its products.
  const whole = new Map<number, { lines: number; items: number }>();
  for (const row of rows) {
    const order = whole.get(row.id) ?? { lines: 0, items: 0 };
    order.lines += row.lines;
    order.items += row.items;
    whole.set(row.id, order);
  }
  return rows.map(({ lines, items, fromPage, ...row }) => {
    const order = whole.get(row.id) ?? { lines, items };
    return { ...row, share: order.lines > 0 ? lines / order.lines : items / (order.items || 1), fromPage: Boolean(fromPage) };
  });
}

export type Summary = {
  orders: number;
  /** Orders made on the product's page (all orders without a product): for the conversion. */
  pageOrders: number;
  confirmed: number;
  delivered: number;
  returned: number;
  confirmationRate: number | null;
  deliveryRate: number | null;
  revenue: number;
  profit: number;
};

function summarize(rows: OrderRow[], money: Money): Summary {
  let pageOrders = 0;
  let confirmed = 0;
  let delivered = 0;
  let returned = 0;
  let revenue = 0;
  let profit = 0;
  for (const r of rows) {
    if (r.fromPage) pageOrders++;
    if (CONFIRMED_STATUSES.includes(r.status)) confirmed++;
    const shipping = money.amount(r.shippingCost, r.currency, r.fxRate) * r.share;
    if (r.status === 'delivered') {
      delivered++;
      const total = money.amount(r.total, r.currency, r.fxRate) * r.share;
      revenue += total;
      profit += total - money.cost(r.cost, r.currency, r.fxRate) - shipping;
    } else if (r.status === 'returned') {
      returned++;
      profit -= shipping;
    }
  }
  return {
    orders: rows.length,
    pageOrders,
    confirmed,
    delivered,
    returned,
    confirmationRate: rows.length ? confirmed / rows.length : null,
    deliveryRate: delivered + returned ? delivered / (delivered + returned) : null,
    revenue: Math.round(revenue),
    profit: Math.round(profit),
  };
}

/* ───────────────────────── Dashboard ───────────────────────── */

export async function getDashboard(range: DateRange, filter: DashboardFilter, choices: DashboardChoices) {
  const db = await getDb();
  const previous = previousRange(range);
  const start = startOfDay(range.from);
  const end = startOfDay(addDays(range.to, 1));
  const previousStart = startOfDay(previous.from);

  const rows = await orderRows(previousStart, end, filter);
  const current = rows.filter((r) => r.createdAt >= start);
  const before = rows.filter((r) => r.createdAt < start);

  // Currency of the amounts: the country's, or the only currency of the orders. Orders in several currencies are
  // converted to the base currency.
  const base = storeConfig.baseCurrency;
  const marketOf = new Map(choices.markets.map((m) => [m.country, m]));
  const market = filter.country ? marketOf.get(filter.country) : undefined;
  const only = (list: OrderRow[]) => {
    const currencies = new Set(list.map((r) => r.currency));
    return currencies.size === 1 ? [...currencies][0] : null;
  };
  const currency = market?.currency ?? (current.length ? only(current) : only(before)) ?? base;
  const rateOf = (code: string) => (code === base ? 1 : (choices.markets.find((m) => m.currency === code)?.rate ?? 1));
  const money = moneyIn(currency, market?.rate ?? rateOf(currency));
  /** Currencies of the orders of the period. Others than `currency` are converted: the amounts are then not exact. */
  const currencies = [...new Set(current.map((r) => r.currency))];

  // Orders over time: by hour for one day, by day, or by week for long periods.
  const buckets = chartPoints(range).map((point) => ({ ...point, value: 0 }));
  for (const r of current) {
    const i = pointIndex(range, dayKey(r.createdAt), localHour(r.createdAt));
    if (i >= 0) buckets[i].value++;
  }

  // Visitors over time, with the period before on the same points to compare.
  const byHour = stepOf(range) === 'hour';
  const [visitRows, previousVisitRows, visitTotals, previousVisitTotals, visitorsByProduct] = await Promise.all([
    visitsBetween(range.from, range.to, byHour, filter),
    visitsBetween(previous.from, previous.to, byHour, filter),
    visitBreakdown(range.from, range.to, filter),
    visitBreakdown(previous.from, previous.to, filter),
    filter.productId === null ? productVisitors(range.from, range.to, filter.country) : new Map<number, number>(),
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

  // Each country in its own currency (when the dashboard shows all countries).
  const countryRows: (Summary & { country: string; currency: string; visitors: number; converted: boolean })[] = [];
  if (!filter.country) {
    const groups = new Map<string, OrderRow[]>();
    for (const r of current) {
      const list = groups.get(r.country) ?? [];
      list.push(r);
      groups.set(r.country, list);
    }
    for (const country of visitTotals.byCountry.keys()) if (!groups.has(country)) groups.set(country, []);
    for (const [country, list] of groups) {
      const home = marketOf.get(country);
      const own = home?.currency ?? only(list) ?? base;
      countryRows.push({
        country,
        currency: own,
        visitors: visitTotals.byCountry.get(country) ?? 0,
        converted: list.some((r) => r.currency !== own),
        ...summarize(list, moneyIn(own, home?.rate ?? rateOf(own))),
      });
    }
    countryRows.sort((a, b) => b.orders - a.orders || b.visitors - a.visitors);
  }

  // Each product, in the currency of the dashboard (when it shows all products).
  const productRows: (Summary & { key: string; productId: number | null; name: string; visitors: number })[] = [];
  if (filter.productId === null) {
    const names = new Map(choices.products.map((product) => [product.id, product.name]));
    const groups = new Map<string, { productId: number | null; name: string; lines: ProductLine[] }>();
    for (const line of await productLines(start, end, filter.country)) {
      const key = line.productId === null ? `name:${line.name}` : String(line.productId);
      const group = groups.get(key) ?? { productId: line.productId, name: line.name, lines: [] };
      group.lines.push(line);
      groups.set(key, group);
    }
    for (const productId of visitorsByProduct.keys()) {
      if (!groups.has(String(productId))) groups.set(String(productId), { productId, name: '', lines: [] });
    }
    for (const [key, group] of groups) {
      productRows.push({
        key,
        productId: group.productId,
        name: (group.productId !== null ? names.get(group.productId) : undefined) || group.name || '—',
        visitors: group.productId === null ? 0 : (visitorsByProduct.get(group.productId) ?? 0),
        ...summarize(group.lines, money),
      });
    }
    productRows.sort((a, b) => b.orders - a.orders || b.visitors - a.visitors);
  }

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
    .where(
      and(
        filter.country ? eq(orders.country, filter.country) : undefined,
        filter.productId === null
          ? undefined
          : sql`exists (select 1 from ${orderItems} where ${orderItems.orderId} = ${orders.id} and ${orderItems.productId} = ${filter.productId})`,
      ),
    )
    .orderBy(desc(orders.id))
    .limit(6);

  return {
    currency,
    currencies,
    converted: currencies.some((code) => code !== currency),
    summary: summarize(current, money),
    previous: summarize(before, money),
    buckets,
    visits: { points: visitPoints, ...visitTotals, previous: previousVisitTotals },
    byStatus,
    countries: countryRows,
    products: productRows,
    recent,
  };
}
