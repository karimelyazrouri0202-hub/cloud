import { and, asc, count, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { markets, orderItems, orders, products, type Device, type OrderStatus } from '@/db/schema';
import { adminDateLocale, type AdminLocale } from '@/i18n/admin/config';
import { tr } from '@/i18n/format';
import { storeConfig } from './config';
import { ratesOrApproximate, rateFor } from './fx';
import { currencyDigits, fromMinor } from './money';
import { getReportSettings } from './settings';
import { CONFIRMED_STATUSES } from './status';
import { addDays, dayKey, daysBetween, isDayKey, localHour, startOfDay } from './time';
import { productVisitors, sourceOf, visitBreakdown, visitsBetween } from './visits';
import { msg } from '@/i18n/admin/msg';

/* ───────────────────────── Periods ───────────────────────── */

/** Ready periods of the analytics. `back`: days before today the period ends (1 = yesterday). Labels are Arabic keys. */
export const PRESETS = {
  today: { label: msg('اليوم'), days: 1, back: 0 },
  yesterday: { label: msg('أمس'), days: 1, back: 1 },
  '7d': { label: msg('7 أيام'), days: 7, back: 0 },
  '30d': { label: msg('30 يوماً'), days: 30, back: 0 },
  '90d': { label: msg('90 يوماً'), days: 90, back: 0 },
  '365d': { label: msg('12 شهراً'), days: 365, back: 0 },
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

/** The period of a link: `?range=7d`, or `?from=2026-11-01&to=2026-11-30`. `fallback`: the ready period by default. */
export function parseDateRange(
  params: { range?: string; from?: string; to?: string },
  now = new Date(),
  fallback: PresetKey = '30d',
): DateRange {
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
  const key: PresetKey = params.range && Object.hasOwn(PRESETS, params.range) ? (params.range as PresetKey) : fallback;
  const preset = PRESETS[key];
  const to = addDays(today, -preset.back);
  return { key, from: addDays(to, -(preset.days - 1)), to, days: preset.days, today };
}

/** What the numbers are compared with. Labels are Arabic keys. */
export const COMPARISONS = {
  previous: msg('الفترة السابقة'),
  year: msg('نفس الفترة من السنة الماضية'),
} as const;
export type CompareKey = keyof typeof COMPARISONS;
export const parseCompare = (value?: string): CompareKey => (value === 'year' ? 'year' : 'previous');

/** The same day one year before (28 February for a 29 February). */
function yearBefore(day: string): string {
  const [year, month, date] = day.split('-');
  const candidate = `${Number(year) - 1}-${month}-${date}`;
  return isDayKey(candidate) ? candidate : `${Number(year) - 1}-${month}-28`;
}

/** The period of the same length the numbers are compared with: just before, or the same dates a year before. */
export function comparisonRange(range: DateRange, compare: CompareKey = 'previous'): DateRange {
  const from = compare === 'year' ? yearBefore(range.from) : addDays(range.from, -range.days);
  return { ...range, key: 'custom', from, to: addDays(from, range.days - 1) };
}

export const previousRange = (range: DateRange): DateRange => comparisonRange(range, 'previous');

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: AdminLocale, style: 'long' | 'short'): Intl.DateTimeFormat {
  const key = `${locale}|${style}`;
  let format = dateFormats.get(key);
  if (!format) {
    const options: Intl.DateTimeFormatOptions =
      style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' };
    dateFormats.set(key, (format = new Intl.DateTimeFormat(adminDateLocale(locale), options)));
  }
  return format;
}
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

/** The dates of a period in words, e.g. «1 – 30 نونبر 2026» or «1–30 nov. 2026». */
export function rangeLabel(range: Pick<DateRange, 'from' | 'to'>, locale: AdminLocale = 'ar'): string {
  const format = dateFormat(locale, 'long');
  return range.from === range.to ? format.format(noon(range.from)) : format.formatRange(noon(range.from), noon(range.to));
}

/** A day in short words: «11 دجنبر», «11 déc.». */
export const shortDay = (day: string, locale: AdminLocale = 'ar') => dateFormat(locale, 'short').format(noon(day));

/* ───────────────────────── Points of the charts ───────────────────────── */

/** One day: by hour. Up to 3 months: by day. Longer: by week. */
export type Step = 'hour' | 'day' | 'week';
export const stepOf = (range: DateRange): Step => (range.days === 1 ? 'hour' : range.days <= 92 ? 'day' : 'week');

/**
 * Points of the charts: hours of the day, days, or weeks, each with its key and its label. Weeks end on the last day
 * of the period, so the newest point is a whole week and only the oldest one may be shorter.
 */
export function chartPoints(range: DateRange, locale: AdminLocale = 'ar'): { key: string; label: string }[] {
  const step = stepOf(range);
  if (step === 'hour') return Array.from({ length: 24 }, (_, hour) => ({ key: String(hour), label: `${String(hour).padStart(2, '0')}:00` }));
  const size = step === 'day' ? 1 : 7;
  const total = Math.ceil(range.days / size);
  return Array.from({ length: total }, (_, i) => {
    // First day of the point: its last day (counted back from the end of the period) minus the rest of the step.
    const last = range.days - 1 - (total - 1 - i) * size;
    const day = addDays(range.from, Math.max(0, last - size + 1));
    return { key: day, label: shortDay(day, locale) };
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

/** What the analytics show: one country and/or one product, null for all. */
export type DashboardFilter = { country: string | null; productId: number | null };

/** The countries (markets) and products the analytics can be shown for. Product names in the panel's language. */
export async function dashboardChoices(locale: AdminLocale = 'ar') {
  const db = await getDb();
  const [marketRows, productRows] = await Promise.all([
    db
      .select({ country: markets.country, currency: markets.currency, rate: markets.rate, active: markets.active })
      .from(markets)
      .orderBy(desc(markets.active), asc(markets.sortOrder), asc(markets.id)),
    db
      .select({ id: products.id, name: products.name, slug: products.slug, active: products.active, image: sql<string | null>`${products.images}->>0` })
      .from(products)
      .orderBy(desc(products.active), asc(products.sortOrder), asc(products.id)),
  ]);
  return {
    markets: marketRows,
    products: productRows.map((product) => ({
      id: product.id,
      name: tr(product.name, locale),
      slug: product.slug,
      image: product.image,
      active: product.active,
    })),
  };
}
export type DashboardChoices = Awaited<ReturnType<typeof dashboardChoices>>;

/** The country and product of a link (`?country=SA&product=3`), when they exist. */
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

/**
 * Currencies the numbers can be shown in («عملة التقارير»): the dollar and the euro, the base currency and the
 * currencies of the countries.
 */
export function reportCurrencies(choices: DashboardChoices): string[] {
  return [...new Set(['USD', 'EUR', storeConfig.baseCurrency, ...choices.markets.map((m) => m.currency)])];
}

/**
 * Units of `currency` for 1 unit of the base currency today: the rate of a country that uses it (the one its prices
 * are made with), else today's rate of the feeds (the rough built-in one when they cannot be reached).
 */
async function rateToday(currency: string, choices: DashboardChoices): Promise<number> {
  if (currency === storeConfig.baseCurrency) return 1;
  const market = choices.markets.find((m) => m.currency === currency && m.rate > 0);
  if (market) return market.rate;
  const { rates } = await ratesOrApproximate(storeConfig.baseCurrency);
  return rateFor(rates, currency) ?? 1;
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
  cityName: string;
  customerId: number;
  createdAt: Date;
  trafficSource: string | null;
  utmSource: string | null;
  device: Device | null;
  landingPage: string | null;
  /** The visitor of the visit the order came from (a key of that day), null without a counted visit. */
  visitor: string | null;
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
      cityName: orders.cityName,
      customerId: orders.customerId,
      createdAt: orders.createdAt,
      trafficSource: orders.trafficSource,
      utmSource: orders.utmSource,
      device: orders.device,
      landingPage: orders.landingPage,
      visitor: orders.visitor,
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

type ProductLine = { productId: number | null; name: string; row: OrderRow };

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
      cityName: orders.cityName,
      customerId: orders.customerId,
      createdAt: orders.createdAt,
      trafficSource: orders.trafficSource,
      utmSource: orders.utmSource,
      device: orders.device,
      landingPage: orders.landingPage,
      visitor: orders.visitor,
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
  return rows.map(({ productId, name, lines, items, fromPage, ...row }) => {
    const order = whole.get(row.id) ?? { lines, items };
    const share = order.lines > 0 ? lines / order.lines : items / (order.items || 1);
    return { productId, name, row: { ...row, share, fromPage: Boolean(fromPage) } };
  });
}

export type Summary = {
  orders: number;
  /** Orders made on the product's page (all orders without a product). */
  pageOrders: number;
  /**
   * Visitors who ordered (on the product's page, for one product): the conversion is visitorsOrdered ÷ visitors, as
   * Shopify's sessions converted ÷ sessions. Orders without a counted visit are left out, so it never passes 100%.
   */
  visitorsOrdered: number;
  /** Orders that came from a counted visit: the others (a team member's test order…) are not in the conversion. */
  withVisit: number;
  confirmed: number;
  delivered: number;
  returned: number;
  cancelled: number;
  confirmationRate: number | null;
  deliveryRate: number | null;
  /** Value of all the orders (with their delivery fee), whatever happened to them. */
  ordered: number;
  cancelledValue: number;
  returnedValue: number;
  /** Orders not delivered, returned or cancelled yet: to confirm, confirmed or on the way. */
  openValue: number;
  /** Delivered orders: the money really collected. */
  revenue: number;
  /** Cost of the products of the delivered orders. */
  productCost: number;
  /** Courier cost of the delivered and returned parcels. */
  shippingCost: number;
  /** revenue − productCost − shippingCost, before advertising. */
  profit: number;
  /** Average value of an order. */
  aov: number | null;
};

/** Visitors who ordered: each visitor once, even with several orders that day. */
function visitorsWhoOrdered(rows: OrderRow[], when: (row: OrderRow) => boolean = () => true): number {
  const seen = new Set<string>();
  for (const r of rows) if (r.visitor && r.fromPage && when(r)) seen.add(r.visitor);
  return seen.size;
}

function summarize(rows: OrderRow[], money: Money): Summary {
  const s = { orders: rows.length, pageOrders: 0, withVisit: 0, confirmed: 0, delivered: 0, returned: 0, cancelled: 0 };
  let ordered = 0;
  let cancelledValue = 0;
  let returnedValue = 0;
  let openValue = 0;
  let revenue = 0;
  let productCost = 0;
  let shippingCost = 0;
  for (const r of rows) {
    if (r.fromPage) s.pageOrders++;
    if (r.visitor) s.withVisit++;
    if (CONFIRMED_STATUSES.includes(r.status)) s.confirmed++;
    const total = money.amount(r.total, r.currency, r.fxRate) * r.share;
    const shipping = money.amount(r.shippingCost, r.currency, r.fxRate) * r.share;
    ordered += total;
    if (r.status === 'delivered') {
      s.delivered++;
      revenue += total;
      productCost += money.cost(r.cost, r.currency, r.fxRate);
      shippingCost += shipping;
    } else if (r.status === 'returned') {
      s.returned++;
      returnedValue += total;
      shippingCost += shipping;
    } else if (r.status === 'cancelled') {
      s.cancelled++;
      cancelledValue += total;
    } else {
      openValue += total;
    }
  }
  return {
    ...s,
    visitorsOrdered: visitorsWhoOrdered(rows),
    confirmationRate: rows.length ? s.confirmed / rows.length : null,
    deliveryRate: s.delivered + s.returned ? s.delivered / (s.delivered + s.returned) : null,
    ordered: Math.round(ordered),
    cancelledValue: Math.round(cancelledValue),
    returnedValue: Math.round(returnedValue),
    openValue: Math.round(openValue),
    revenue: Math.round(revenue),
    productCost: Math.round(productCost),
    shippingCost: Math.round(shippingCost),
    profit: Math.round(revenue - productCost - shippingCost),
    aov: rows.length ? Math.round(ordered / rows.length) : null,
  };
}

/** Where an order came from: the source of the customer's visit, else the source of the ad link. */
function sourceKey(row: OrderRow): string {
  if (row.trafficSource) return row.trafficSource;
  if (row.utmSource) return sourceOf(`?${new URLSearchParams({ utm_source: row.utmSource })}`, '', '');
  return 'unknown';
}

function groupBy<K>(rows: OrderRow[], keyOf: (row: OrderRow) => K | null): Map<K, OrderRow[]> {
  const groups = new Map<K, OrderRow[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/** Customers of these orders who ordered more than once (counting their orders until `end`). */
async function returningCustomers(rows: OrderRow[], end: Date): Promise<{ customers: number; returning: number }> {
  const ids = [...new Set(rows.map((r) => r.customerId))];
  if (ids.length === 0) return { customers: 0, returning: 0 };
  const db = await getDb();
  let returning = 0;
  for (let i = 0; i < ids.length; i += 1000) {
    const counts = await db
      .select({ customerId: orders.customerId, n: count() })
      .from(orders)
      .where(and(inArray(orders.customerId, ids.slice(i, i + 1000)), lt(orders.createdAt, end)))
      .groupBy(orders.customerId);
    returning += counts.filter((row) => row.n > 1).length;
  }
  return { customers: ids.length, returning };
}

/* ───────────────────────── Analytics ───────────────────────── */

/** Numbers of one point of the charts. */
type Bucket = {
  orders: number;
  pageOrders: number;
  /** Visitors who ordered (see Summary.visitorsOrdered). */
  visitorsOrdered: number;
  confirmed: number;
  delivered: number;
  returned: number;
  ordered: number;
  revenue: number;
  profit: number;
  visitors: number;
};
const bucket = (): Bucket => ({ orders: 0, pageOrders: 0, visitorsOrdered: 0, confirmed: 0, delivered: 0, returned: 0, ordered: 0, revenue: 0, profit: 0, visitors: 0 });

/**
 * Numbers of the analytics for a period, compared with another one (`compare`). `light`: only the totals and the
 * points of the charts (the home page).
 */
export async function getAnalytics(
  range: DateRange,
  filter: DashboardFilter,
  choices: DashboardChoices,
  { compare = 'previous', locale = 'ar', light = false }: { compare?: CompareKey; locale?: AdminLocale; light?: boolean } = {},
) {
  const previous = comparisonRange(range, compare);
  const start = startOfDay(range.from);
  const end = startOfDay(addDays(range.to, 1));
  const previousStart = startOfDay(previous.from);
  const previousEnd = startOfDay(addDays(previous.to, 1));

  // One query when the two periods touch, two for the year before.
  let current: OrderRow[];
  let before: OrderRow[];
  if (compare === 'previous') {
    const rows = await orderRows(previousStart, end, filter);
    current = rows.filter((r) => r.createdAt >= start);
    before = rows.filter((r) => r.createdAt < start);
  } else {
    [current, before] = await Promise.all([orderRows(start, end, filter), orderRows(previousStart, previousEnd, filter)]);
  }

  // Currency of the amounts: the one chosen in «عملة التقارير» (e.g. USD), else the country's, or the only currency
  // of the orders. Orders in several currencies are converted to the base currency.
  const base = storeConfig.baseCurrency;
  const marketOf = new Map(choices.markets.map((m) => [m.country, m]));
  const market = filter.country ? marketOf.get(filter.country) : undefined;
  const only = (list: OrderRow[]) => {
    const currencies = new Set(list.map((r) => r.currency));
    return currencies.size === 1 ? [...currencies][0] : null;
  };
  const saved = (await getReportSettings()).currency;
  const chosen = saved && reportCurrencies(choices).includes(saved) ? saved : null;
  const currency = chosen ?? market?.currency ?? (current.length ? only(current) : only(before)) ?? base;
  const rateOf = (code: string) => (code === base ? 1 : (choices.markets.find((m) => m.currency === code)?.rate ?? 1));
  const money = moneyIn(currency, chosen ? await rateToday(chosen, choices) : (market?.rate ?? rateOf(currency)));
  /** Currencies of the orders of the period. Others than `currency` are converted: the amounts are then not exact. */
  const currencies = [...new Set(current.map((r) => r.currency))];

  // Points of the charts, with the compared period on the same points.
  const previousPoints = chartPoints(previous, locale);
  const series = chartPoints(range, locale).map((point, i) => ({
    ...point,
    previousLabel: previousPoints[i]?.label ?? '',
    current: bucket(),
    previous: bucket(),
  }));
  /** Visitors who ordered, per point: each visitor once. */
  const ordering = new Map<Bucket, Set<string>>();
  const add = (b: Bucket, r: OrderRow) => {
    const total = money.amount(r.total, r.currency, r.fxRate) * r.share;
    const shipping = money.amount(r.shippingCost, r.currency, r.fxRate) * r.share;
    b.orders++;
    if (r.fromPage) b.pageOrders++;
    if (r.fromPage && r.visitor) {
      const seen = ordering.get(b) ?? new Set<string>();
      seen.add(r.visitor);
      ordering.set(b, seen);
      b.visitorsOrdered = seen.size;
    }
    if (CONFIRMED_STATUSES.includes(r.status)) b.confirmed++;
    b.ordered += total;
    if (r.status === 'delivered') {
      b.delivered++;
      b.revenue += total;
      b.profit += total - money.cost(r.cost, r.currency, r.fxRate) - shipping;
    } else if (r.status === 'returned') {
      b.returned++;
      b.profit -= shipping;
    }
  };
  for (const r of current) {
    const i = pointIndex(range, dayKey(r.createdAt), localHour(r.createdAt));
    if (i >= 0) add(series[i].current, r);
  }
  for (const r of before) {
    const i = pointIndex(previous, dayKey(r.createdAt), localHour(r.createdAt));
    if (i >= 0 && series[i]) add(series[i].previous, r);
  }

  const byHour = stepOf(range) === 'hour';
  const [visitRows, previousVisitRows, visitTotals, previousVisitTotals] = await Promise.all([
    visitsBetween(range.from, range.to, byHour, filter),
    visitsBetween(previous.from, previous.to, byHour, filter),
    visitBreakdown(range.from, range.to, filter),
    visitBreakdown(previous.from, previous.to, filter),
  ]);
  for (const r of visitRows) {
    const i = pointIndex(range, r.day, r.hour);
    if (i >= 0) series[i].current.visitors += r.visitors;
  }
  for (const r of previousVisitRows) {
    const i = pointIndex(previous, r.day, r.hour);
    if (i >= 0 && series[i]) series[i].previous.visitors += r.visitors;
  }
  for (const point of series) {
    for (const b of [point.current, point.previous]) {
      b.ordered = Math.round(b.ordered);
      b.revenue = Math.round(b.revenue);
      b.profit = Math.round(b.profit);
    }
  }

  const summary = summarize(current, money);
  const previousSummary = summarize(before, money);
  const head = {
    previousRange: previous,
    currency,
    /** The currency chosen in «عملة التقارير», null when automatic. */
    chosenCurrency: chosen,
    currencies,
    converted: currencies.some((code) => code !== currency),
    summary,
    previous: previousSummary,
    series,
    visitors: visitTotals.visitors,
    previousVisitors: previousVisitTotals.visitors,
  };
  if (light) return { ...head, full: null };

  const byStatus = new Map<OrderStatus, number>();
  /** Value of the orders of each status. */
  const statusValue = new Map<OrderStatus, number>();
  for (const r of current) {
    byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    statusValue.set(r.status, (statusValue.get(r.status) ?? 0) + money.amount(r.total, r.currency, r.fxRate) * r.share);
  }
  for (const [status, value] of statusValue) statusValue.set(status, Math.round(value));

  // Each product, in the currency of the report (when it shows all products).
  const productRows: (Summary & {
    key: string;
    productId: number | null;
    name: string;
    visitors: number;
    previousOrdered: number;
    previousOrders: number;
  })[] = [];
  if (filter.productId === null) {
    const names = new Map(choices.products.map((product) => [product.id, product.name]));
    const [lines, previousLines, visitorsByProduct] = await Promise.all([
      productLines(start, end, filter.country),
      productLines(previousStart, previousEnd, filter.country),
      productVisitors(range.from, range.to, filter.country),
    ]);
    const keyOf = (line: ProductLine) => (line.productId === null ? `name:${line.name}` : String(line.productId));
    const groups = new Map<string, { productId: number | null; name: string; rows: OrderRow[]; before: OrderRow[] }>();
    const groupOf = (line: ProductLine) => {
      const key = keyOf(line);
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { productId: line.productId, name: line.name, rows: [], before: [] }));
      return group;
    };
    for (const line of lines) groupOf(line).rows.push(line.row);
    for (const line of previousLines) groupOf(line).before.push(line.row);
    for (const productId of visitorsByProduct.keys()) {
      if (!groups.has(String(productId))) groups.set(String(productId), { productId, name: '', rows: [], before: [] });
    }
    for (const [key, group] of groups) {
      const was = summarize(group.before, money);
      productRows.push({
        key,
        productId: group.productId,
        name: (group.productId !== null ? names.get(group.productId) : undefined) || group.name || '—',
        visitors: group.productId === null ? 0 : (visitorsByProduct.get(group.productId) ?? 0),
        previousOrdered: was.ordered,
        previousOrders: was.orders,
        ...summarize(group.rows, money),
      });
    }
    productRows.sort((a, b) => b.ordered - a.ordered || b.orders - a.orders || b.visitors - a.visitors);
  }

  // Each country in its own currency (when the report shows all countries), or all in the chosen currency.
  const countryRows: (Summary & { country: string; currency: string; visitors: number; converted: boolean })[] = [];
  if (!filter.country) {
    const groups = groupBy(current, (r) => r.country);
    for (const country of visitTotals.byCountry.keys()) if (!groups.has(country)) groups.set(country, []);
    for (const [country, list] of groups) {
      const home = marketOf.get(country);
      const own = chosen ?? home?.currency ?? only(list) ?? base;
      countryRows.push({
        country,
        currency: own,
        visitors: visitTotals.byCountry.get(country) ?? 0,
        converted: list.some((r) => r.currency !== own),
        ...summarize(list, chosen ? money : moneyIn(own, home?.rate ?? rateOf(own))),
      });
    }
    countryRows.sort((a, b) => b.orders - a.orders || b.visitors - a.visitors);
  }

  /** Orders and visitors of each value of a dimension (source, device, landing page), with the conversion. */
  const joinVisits = <K extends string>(groups: Map<K, OrderRow[]>, visitors: { key: K; visitors: number }[]) => {
    const visitorsOf = new Map(visitors.map((row) => [row.key, row.visitors]));
    const keys = new Set<K>([...groups.keys(), ...visitorsOf.keys()]);
    return [...keys]
      .map((key) => ({ key, visitors: visitorsOf.get(key) ?? 0, ...summarize(groups.get(key) ?? [], money) }))
      .sort((a, b) => b.orders - a.orders || b.visitors - a.visitors);
  };
  const sources = joinVisits(
    groupBy(current, sourceKey),
    visitTotals.sources.map((row) => ({ key: row.source, visitors: row.visitors })),
  );
  const devices = joinVisits(
    groupBy(current, (r) => r.device),
    visitTotals.devices.map((row) => ({ key: row.device, visitors: row.visitors })),
  );
  const landings = joinVisits(
    groupBy(current, (r) => r.landingPage),
    visitTotals.landings.map((row) => ({ key: row.page, visitors: row.visitors })),
  );

  const cities = [...groupBy(current, (r) => `${r.country}|${r.cityName.trim().toLowerCase()}`).values()]
    .map((list) => ({ country: list[0].country, city: list[0].cityName.trim(), ...summarize(list, money) }))
    .sort((a, b) => b.orders - a.orders);

  const hours = Array.from({ length: 24 }, () => 0);
  for (const r of current) hours[localHour(r.createdAt)]++;

  const [customers, previousCustomers] = await Promise.all([returningCustomers(current, end), returningCustomers(before, previousEnd)]);

  // Like Shopify's funnel, every step counts visitors (each once), so a step is never more than the one before it.
  const funnel = (visits: typeof visitTotals, rows: OrderRow[]) => ({
    visitors: visits.visitors,
    productViewers: visits.productViewers,
    ordered: visitorsWhoOrdered(rows),
    confirmed: visitorsWhoOrdered(rows, (r) => CONFIRMED_STATUSES.includes(r.status)),
    delivered: visitorsWhoOrdered(rows, (r) => r.status === 'delivered'),
  });

  return {
    ...head,
    full: {
      byStatus,
      statusValue,
      products: productRows,
      countries: countryRows,
      sources,
      devices,
      landings,
      cities,
      hours,
      customers,
      previousCustomers,
      funnel: funnel(visitTotals, current),
      previousFunnel: funnel(previousVisitTotals, before),
      visits: visitTotals,
      previousVisits: previousVisitTotals,
    },
  };
}

export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;
export type FullAnalytics = NonNullable<Analytics['full']>;

/** The latest orders (of one country and/or with one product). */
export async function recentOrders(filter: DashboardFilter, limit = 8) {
  const db = await getDb();
  return db
    .select({
      id: orders.id,
      status: orders.status,
      customerName: orders.customerName,
      cityName: orders.cityName,
      country: orders.country,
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
    .limit(limit);
}
