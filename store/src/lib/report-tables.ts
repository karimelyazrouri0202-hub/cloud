import { ORDER_STATUSES } from '@/db/schema';
import type { T } from '@/i18n/admin/translate';
import { DEVICE_NAMES, slugOfPage, SOURCE_NAMES } from './analytics-labels';
import { countryName, flag } from './countries';
import type { Analytics, DashboardChoices, Summary } from './reports';
import { STATUS_META } from './status';
import { msg } from '@/i18n/admin/msg';

/* The reports of the analytics, as Shopify's «Rapports»: each one a table (with its totals and a chart) that can be
   sorted and downloaded. Titles are Arabic keys of the panel's translations. */

export const REPORT_GROUPS = {
  sales: msg('المبيعات'),
  orders: msg('الطلبات'),
  acquisition: msg('الزوار'),
} as const;

type ReportInfo = {
  group: keyof typeof REPORT_GROUPS;
  title: string;
  description: string;
  /** Choices of the report: a report by country has no country choice, a report by product no product choice. */
  country: boolean;
  product: boolean;
};

export const REPORTS = {
  'sales-over-time': {
    group: 'sales',
    title: msg('المبيعات عبر الوقت'),
    description: msg('الطلبات وقيمتها والمبيعات المُسلَّمة والربح، يوماً بيوم.'),
    country: true,
    product: true,
  },
  'sales-by-product': {
    group: 'sales',
    title: msg('المبيعات حسب المنتج'),
    description: msg('زوار كل منتج وطلباته ونسبة تأكيدها وتسليمها، ومبيعاته وربحه.'),
    country: true,
    product: false,
  },
  'sales-by-country': {
    group: 'sales',
    title: msg('المبيعات حسب الدولة'),
    description: msg('أرقام كل دولة بعملتها: الزوار والطلبات والتأكيد والتسليم والربح.'),
    country: false,
    product: true,
  },
  'orders-by-status': {
    group: 'orders',
    title: msg('الطلبات حسب الحالة'),
    description: msg('كم طلباً في كل حالة، ونصيبها من كل الطلبات وقيمتها.'),
    country: true,
    product: true,
  },
  'orders-by-city': {
    group: 'orders',
    title: msg('الطلبات حسب المدينة'),
    description: msg('المدن التي يطلب منها زبائنك، ونسبة التسليم في كل مدينة.'),
    country: true,
    product: true,
  },
  'orders-by-hour': {
    group: 'orders',
    title: msg('الطلبات حسب ساعة اليوم'),
    description: msg('متى يطلب زبائنك، بتوقيت المتجر.'),
    country: true,
    product: true,
  },
  'visits-by-source': {
    group: 'acquisition',
    title: msg('الزوار والطلبات حسب المصدر'),
    description: msg('من أين يأتي زوارك (فيسبوك، تيك توك، جوجل…) وكم يطلب زوار كل مصدر.'),
    country: true,
    product: true,
  },
  'visits-by-device': {
    group: 'acquisition',
    title: msg('الزوار والطلبات حسب الجهاز'),
    description: msg('الهاتف والكمبيوتر واللوحي: الزوار والطلبات والتحويل.'),
    country: true,
    product: true,
  },
  'visits-by-landing-page': {
    group: 'acquisition',
    title: msg('الزوار حسب صفحة الدخول'),
    description: msg('أول صفحة يفتحها الزائر، وكم طلباً جاء منها.'),
    country: true,
    product: true,
  },
} as const satisfies Record<string, ReportInfo>;

export type ReportSlug = keyof typeof REPORTS;
export const isReportSlug = (value: string): value is ReportSlug => Object.hasOwn(REPORTS, value);

export type ColumnKind = 'text' | 'number' | 'money' | 'rate' | 'smallRate';
export type ReportColumn = { key: string; label: string; kind: ColumnKind; definition?: string };
export type CellValue = string | number | null;
export type ReportRow = {
  key: string;
  cells: Record<string, CellValue>;
  /** The analytics of this row alone (a product, a country). */
  href?: string;
  /** Currency of the amounts of this row when it is not the table's (a country). */
  currency?: string;
  /** The amounts of this row were converted from other currencies. */
  approx?: boolean;
  /** Shown before the name. */
  flag?: string;
  /** The name is a web address or a path. */
  ltr?: boolean;
};

export type ReportTable = {
  columns: ReportColumn[];
  rows: ReportRow[];
  total: ReportRow | null;
  /** Rows of the chart over the table: the number of `barColumn` of the first rows, or a chart over time. */
  chart: 'trend' | 'bars' | 'hours' | null;
  barColumn?: string;
  /** Rows sorted by `defaultSort` first (when not chosen). null keeps the order of the rows. */
  defaultSort: string | null;
};

type Context = {
  t: T;
  data: Analytics;
  choices: DashboardChoices;
  /** Link of the analytics with the same choices and another one (a product, a country). */
  analyticsHref: (params: Record<string, string>) => string;
};

function summaryColumns(t: T, withVisitors: boolean): ReportColumn[] {
  const columns: ReportColumn[] = [];
  if (withVisitors) columns.push({ key: 'visitors', label: t('الزوار'), kind: 'number' });
  columns.push({ key: 'orders', label: t('الطلبات'), kind: 'number' });
  if (withVisitors) {
    columns.push({ key: 'conversion', label: t('التحويل'), kind: 'smallRate', definition: t('الزوار الذين طلبوا ÷ كل الزوار.') });
  }
  columns.push(
    { key: 'confirmation', label: t('التأكيد'), kind: 'rate', definition: t('الطلبات المؤكدة ÷ كل الطلبات.') },
    { key: 'delivery', label: t('التسليم'), kind: 'rate', definition: t('المُسلَّمة ÷ (المُسلَّمة + المرتجعة).') },
    { key: 'ordered', label: t('قيمة الطلبات'), kind: 'money' },
    { key: 'revenue', label: t('المبيعات المُسلَّمة'), kind: 'money' },
    { key: 'profit', label: t('الربح التقديري'), kind: 'money' },
  );
  return columns;
}

function summaryCells(s: Summary, visitors: number | null): Record<string, CellValue> {
  return {
    visitors,
    orders: s.orders,
    conversion: visitors ? s.visitorsOrdered / visitors : null,
    confirmation: s.confirmationRate,
    delivery: s.deliveryRate,
    ordered: s.ordered,
    revenue: s.revenue,
    profit: s.profit,
  };
}

const sourceLabel = (t: T, source: string) => (SOURCE_NAMES[source] ? t(SOURCE_NAMES[source]) : source);

/** The table of a report for the analytics of a period. */
export function buildReport(slug: ReportSlug, { t, data, choices, analyticsHref }: Context): ReportTable {
  const full = data.full;
  const s = data.summary;
  const name = (label: string): ReportColumn => ({ key: 'name', label, kind: 'text' });
  const totalRow = (cells: Record<string, CellValue>, label = t('المجموع')): ReportRow => ({
    key: 'total',
    cells: { name: label, ...cells },
    approx: data.converted,
  });
  if (!full) return { columns: [], rows: [], total: null, chart: null, defaultSort: null };

  switch (slug) {
    case 'sales-over-time': {
      const rows = data.series.map((point) => {
        const b = point.current;
        return {
          key: point.key,
          cells: {
            name: point.label,
            visitors: b.visitors,
            orders: b.orders,
            conversion: b.visitors ? b.visitorsOrdered / b.visitors : null,
            confirmed: b.confirmed,
            delivered: b.delivered,
            ordered: b.ordered,
            revenue: b.revenue,
            profit: b.profit,
          },
        };
      });
      return {
        columns: [
          name(t('التاريخ')),
          { key: 'visitors', label: t('الزوار'), kind: 'number' },
          { key: 'orders', label: t('الطلبات'), kind: 'number' },
          { key: 'conversion', label: t('التحويل'), kind: 'smallRate' },
          { key: 'confirmed', label: t('المؤكدة'), kind: 'number' },
          { key: 'delivered', label: t('المُسلَّمة'), kind: 'number' },
          { key: 'ordered', label: t('قيمة الطلبات'), kind: 'money' },
          { key: 'revenue', label: t('المبيعات المُسلَّمة'), kind: 'money' },
          { key: 'profit', label: t('الربح التقديري'), kind: 'money' },
        ],
        rows,
        total: totalRow({
          visitors: data.visitors,
          orders: s.orders,
          conversion: data.visitors ? s.visitorsOrdered / data.visitors : null,
          confirmed: s.confirmed,
          delivered: s.delivered,
          ordered: s.ordered,
          revenue: s.revenue,
          profit: s.profit,
        }),
        chart: 'trend',
        defaultSort: null,
      };
    }

    case 'sales-by-product':
      return {
        columns: [name(t('المنتج')), ...summaryColumns(t, true)],
        rows: full.products.map((row) => ({
          key: row.key,
          cells: { name: row.name, ...summaryCells(row, row.productId === null ? null : row.visitors) },
          href: row.productId === null ? undefined : analyticsHref({ product: String(row.productId) }),
          approx: data.converted,
        })),
        total: totalRow(summaryCells(s, null)),
        chart: 'bars',
        barColumn: 'ordered',
        defaultSort: 'ordered',
      };

    case 'sales-by-country':
      return {
        columns: [name(t('الدولة')), ...summaryColumns(t, true)],
        rows: full.countries.map((row) => ({
          key: row.country,
          cells: { name: countryName(row.country, t.locale), ...summaryCells(row, row.visitors) },
          href: analyticsHref({ country: row.country }),
          // Each country in its own currency, unless one currency was chosen for all the numbers.
          currency: data.chosenCurrency ? undefined : row.currency,
          approx: row.converted,
          flag: flag(row.country),
        })),
        total: totalRow(summaryCells(s, data.visitors)),
        chart: 'bars',
        barColumn: 'orders',
        defaultSort: 'orders',
      };

    case 'orders-by-status':
      return {
        columns: [
          name(t('الحالة')),
          { key: 'orders', label: t('الطلبات'), kind: 'number' },
          { key: 'share', label: t('النسبة'), kind: 'rate' },
          { key: 'ordered', label: t('قيمة الطلبات'), kind: 'money' },
        ],
        rows: ORDER_STATUSES.filter((status) => full.byStatus.get(status)).map((status) => ({
          key: status,
          cells: {
            name: t(STATUS_META[status].label),
            orders: full.byStatus.get(status) ?? 0,
            share: s.orders ? (full.byStatus.get(status) ?? 0) / s.orders : null,
            ordered: full.statusValue.get(status) ?? 0,
          },
          approx: data.converted,
        })),
        total: totalRow({ orders: s.orders, share: s.orders ? 1 : null, ordered: s.ordered }),
        chart: 'bars',
        barColumn: 'orders',
        defaultSort: null,
      };

    case 'orders-by-city':
      return {
        columns: [name(t('المدينة')), { key: 'country', label: t('الدولة'), kind: 'text' }, ...summaryColumns(t, false)],
        rows: full.cities.map((row) => ({
          key: `${row.country}|${row.city}`,
          cells: { name: row.city, country: countryName(row.country, t.locale), ...summaryCells(row, null) },
          flag: flag(row.country),
          approx: data.converted,
        })),
        total: totalRow({ country: null, ...summaryCells(s, null) }),
        chart: 'bars',
        barColumn: 'orders',
        defaultSort: 'orders',
      };

    case 'orders-by-hour':
      return {
        columns: [
          name(t('الساعة')),
          { key: 'orders', label: t('الطلبات'), kind: 'number' },
          { key: 'share', label: t('النسبة'), kind: 'rate' },
        ],
        rows: full.hours.map((orders, hour) => ({
          key: String(hour),
          cells: { name: `${String(hour).padStart(2, '0')}:00`, orders, share: s.orders ? orders / s.orders : null },
          ltr: true,
        })),
        total: totalRow({ orders: s.orders, share: s.orders ? 1 : null }),
        chart: 'hours',
        defaultSort: null,
      };

    case 'visits-by-source':
      return {
        columns: [name(t('المصدر')), ...summaryColumns(t, true)],
        rows: full.sources.map((row) => ({
          key: row.key,
          cells: { name: sourceLabel(t, row.key), ...summaryCells(row, row.visitors) },
          ltr: !SOURCE_NAMES[row.key],
          approx: data.converted,
        })),
        total: totalRow(summaryCells(s, data.visitors)),
        chart: 'bars',
        barColumn: 'visitors',
        defaultSort: 'visitors',
      };

    case 'visits-by-device':
      return {
        columns: [name(t('الجهاز')), ...summaryColumns(t, true)],
        rows: full.devices.map((row) => ({
          key: row.key,
          cells: { name: t(DEVICE_NAMES[row.key]), ...summaryCells(row, row.visitors) },
          approx: data.converted,
        })),
        total: totalRow(summaryCells(s, data.visitors)),
        chart: 'bars',
        barColumn: 'visitors',
        defaultSort: 'visitors',
      };

    case 'visits-by-landing-page': {
      const productBySlug = new Map(choices.products.map((product) => [product.slug, product.name]));
      const pageName = (page: string) => {
        if (page === '/') return t('الصفحة الرئيسية');
        const slug = slugOfPage(page);
        return (slug && productBySlug.get(safeDecode(slug))) || page;
      };
      return {
        columns: [
          name(t('الصفحة')),
          { key: 'path', label: t('الرابط'), kind: 'text' },
          { key: 'visitors', label: t('الزوار'), kind: 'number' },
          { key: 'orders', label: t('الطلبات'), kind: 'number' },
          { key: 'conversion', label: t('التحويل'), kind: 'smallRate' },
          { key: 'ordered', label: t('قيمة الطلبات'), kind: 'money' },
        ],
        rows: full.landings.map((row) => ({
          key: row.key,
          cells: {
            name: pageName(row.key),
            path: row.key,
            visitors: row.visitors,
            orders: row.orders,
            conversion: row.visitors ? row.visitorsOrdered / row.visitors : null,
            ordered: row.ordered,
          },
          approx: data.converted,
        })),
        total: null,
        chart: 'bars',
        barColumn: 'visitors',
        defaultSort: 'visitors',
      };
    }
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Rows sorted by a column: numbers from the largest (or smallest), empty cells last. */
export function sortRows(rows: ReportRow[], column: string | null, direction: 'asc' | 'desc', locale: string): ReportRow[] {
  if (!column) return rows;
  const factor = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a.cells[column];
    const y = b.cells[column];
    if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
    if (y === null || y === undefined) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * factor;
    return String(x).localeCompare(String(y), locale) * factor;
  });
}
