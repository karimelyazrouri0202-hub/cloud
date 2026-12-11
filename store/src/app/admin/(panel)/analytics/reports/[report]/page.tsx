import { ArrowDown, ArrowUp, Download } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AnalyticsFilters } from '@/components/admin/analytics-filters';
import { Card, CompareBars, Definition, NoData } from '@/components/admin/analytics-ui';
import { ColumnChart } from '@/components/admin/charts';
import { TrendChart, type TrendMetric } from '@/components/admin/line-chart';
import { buttonClass } from '@/components/ui';
import { adminFormat, ORDERS_COUNT } from '@/i18n/admin/format';
import { getT } from '@/i18n/admin/server';
import { hrefOf } from '@/lib/analytics-links';
import { requireAdmin } from '@/lib/auth';
import { currencyName } from '@/lib/countries';
import { isReportSlug, REPORTS, type ReportColumn, type ReportRow } from '@/lib/report-tables';
import { rangeLabel } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { loadReport, type ReportSearch } from '../load-report';

type Params = { params: Promise<{ report: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { report } = await params;
  const t = await getT();
  return { title: isReportSlug(report) ? t(REPORTS[report].title) : t('التقارير') };
}

/** Rows shown on the page; the download has them all. */
const SHOWN_ROWS = 500;

export default async function ReportPage({ params, searchParams }: Params & { searchParams: Promise<ReportSearch> }) {
  await requireAdmin(MANAGERS);
  const { report } = await params;
  if (!isReportSlug(report)) notFound();
  const t = await getT();
  const f = adminFormat(t.locale);
  const search = await searchParams;
  const { info, range, compare, choices, filter, data, keep, table, rows, sort, direction } = await loadReport(report, search, t);
  const path = `/admin/analytics/reports/${report}`;
  const sorting = sort ? { sort, dir: direction === 'asc' ? 'asc' : null } : {};

  const format = (column: ReportColumn, row: ReportRow) => {
    const value = row.cells[column.key];
    if (value === null || value === undefined) return '—';
    if (typeof value !== 'number') return value;
    if (column.kind === 'money') return `${row.approx ? '≈ ' : ''}${f.money(value, row.currency ?? data.currency)}`;
    if (column.kind === 'rate') return f.percent(value);
    if (column.kind === 'smallRate') return f.percent(value, true);
    return f.number(value);
  };
  const activeKey = sort ?? table.defaultSort;
  const activeDir = sort ? direction : 'desc';
  /** Link of a column's title: sorts by it (numbers from the largest, names from A), a second click the other way. */
  const sortHref = (column: ReportColumn) => {
    const first = column.kind === 'text' ? 'asc' : 'desc';
    const next = activeKey === column.key && activeDir === first ? (first === 'asc' ? 'desc' : 'asc') : first;
    return hrefOf(path, { ...keep, sort: column.key, dir: next === 'asc' ? 'asc' : null });
  };

  let chart = null;
  if (table.chart === 'trend') {
    type Bucket = (typeof data.series)[number]['current'];
    const line = (key: string, label: string, kind: TrendMetric['format'], pick: (b: Bucket) => number | null): TrendMetric => ({
      key,
      label,
      format: kind,
      values: data.series.map((point) => pick(point.current)),
      previous: data.series.map((point) => pick(point.previous)),
    });
    chart = (
      <TrendChart
        currency={data.currency}
        currentLabel={rangeLabel(range, t.locale)}
        previousLabel={rangeLabel(data.previousRange, t.locale)}
        points={data.series.map(({ key, label, previousLabel }) => ({ key, label, previousLabel }))}
        metrics={[
          line('ordered', t('قيمة الطلبات'), 'money', (b) => b.ordered),
          line('orders', t('الطلبات'), 'number', (b) => b.orders),
          line('revenue', t('المبيعات المُسلَّمة'), 'money', (b) => b.revenue),
          line('profit', t('الربح التقديري'), 'money', (b) => b.profit),
          line('visitors', t('الزوار'), 'number', (b) => b.visitors),
        ]}
      />
    );
  } else if (table.chart === 'hours' && data.full) {
    chart = (
      <ColumnChart
        points={data.full.hours.map((value, hour) => ({ key: String(hour), label: `${String(hour).padStart(2, '0')}:00`, value }))}
        valueLabel={(value) => t(ORDERS_COUNT, { n: value })}
        tableCaption={t(info.title)}
        labelEvery={3}
      />
    );
  } else if (table.chart === 'bars' && table.barColumn) {
    const barColumn = table.columns.find((column) => column.key === table.barColumn);
    const top = [...table.rows]
      .filter((row) => typeof row.cells[table.barColumn!] === 'number' && (row.cells[table.barColumn!] as number) > 0)
      .sort((a, b) => (b.cells[table.barColumn!] as number) - (a.cells[table.barColumn!] as number))
      .slice(0, 8);
    chart =
      barColumn && top.length ? (
        <CompareBars
          compare={false}
          rows={top.map((row) => ({
            key: row.key,
            name: (
              <>
                {row.flag ? (
                  <span className="me-1.5" aria-hidden>
                    {row.flag}
                  </span>
                ) : null}
                <span dir={row.ltr ? 'ltr' : undefined}>{String(row.cells.name ?? '')}</span>
              </>
            ),
            value: row.cells[table.barColumn!] as number,
            figure: format(barColumn, row),
            href: row.href,
          }))}
        />
      ) : null;
  }

  return (
    <>
      <nav aria-label={t('مسار الصفحة')} className="mb-1 flex items-center gap-1.5 text-sm text-zinc-500">
        <Link href={hrefOf('/admin/analytics', keep)} className="hover:text-zinc-900">
          {t('التحليلات')}
        </Link>
        <span aria-hidden>/</span>
        <Link href={hrefOf('/admin/analytics/reports', keep)} className="hover:text-zinc-900">
          {t('التقارير')}
        </Link>
      </nav>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">{t(info.title)}</h1>
          <p className="mt-0.5 text-sm text-zinc-500">{t(info.description)}</p>
        </div>
        <a href={hrefOf(`${path}/export`, { ...keep, ...sorting })} className={buttonClass('outline', 'sm')} download>
          <Download className="size-4" aria-hidden />
          {t('تحميل CSV')}
        </a>
      </div>

      <AnalyticsFilters
        path={path}
        range={range}
        compare={compare}
        filter={filter}
        choices={choices}
        show={{ compare: table.chart === 'trend', country: info.country, product: info.product }}
      />
      <p className="mt-3 text-xs text-zinc-500">
        {rangeLabel(range, t.locale)}
        {' · '}
        {rows.some((row) => row.currency)
          ? t('كل دولة بعملتها')
          : t('العملة: {name}', { name: currencyName(data.currency, t.locale) })}
      </p>
      {data.converted && !rows.some((row) => row.currency) ? (
        <p role="note" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {data.chosenCurrency
            ? t('المبالغ محوّلة من {list} إلى {currency}، العملة التي اخترتها، بسعر يوم كل طلب، فهي تقريبية (≈).', {
                list: data.currencies.filter((code) => code !== data.currency).join(', '),
                currency: currencyName(data.currency, t.locale),
              })
            : t('المبالغ محوّلة من أكثر من عملة ({list}) بسعر يوم كل طلب، فهي تقريبية (≈). اختر دولة لترى أرقامها الحقيقية.', {
                list: data.currencies.join(', '),
              })}
        </p>
      ) : null}

      {chart ? (
        <Card title={t(info.title)} className="mt-4">
          {chart}
        </Card>
      ) : null}

      <section className="mt-3 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]">
        {rows.length === 0 ? (
          <div className="p-4">
            <NoData />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-max text-sm">
              <caption className="sr-only">{t(info.title)}</caption>
              <thead className="bg-zinc-50 text-xs text-zinc-500">
                <tr className="border-b border-zinc-200">
                  {table.columns.map((column, i) => {
                    const active = activeKey === column.key;
                    const Arrow = activeDir === 'asc' ? ArrowUp : ArrowDown;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        aria-sort={active ? (activeDir === 'asc' ? 'ascending' : 'descending') : undefined}
                        className={cn(
                          'px-4 py-2.5 font-medium whitespace-nowrap',
                          column.kind === 'text' ? 'text-start' : 'text-end',
                          i === 0 && 'sticky start-0 z-10 bg-zinc-50',
                        )}
                      >
                        <Link
                          href={sortHref(column)}
                          scroll={false}
                          className={cn('inline-flex items-center gap-1 hover:text-zinc-900', active && 'text-zinc-900')}
                        >
                          <Definition text={column.definition}>{column.label}</Definition>
                          {active ? <Arrow className="size-3.5" aria-hidden /> : null}
                        </Link>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {table.total ? (
                  <tr className="bg-zinc-50/60 font-semibold text-zinc-900">
                    {table.columns.map((column, i) => (
                      <td
                        key={column.key}
                        className={cn(
                          'px-4 py-2.5 whitespace-nowrap tabular-nums',
                          column.kind === 'text' ? 'text-start' : 'text-end',
                          i === 0 && 'sticky start-0 bg-zinc-50',
                        )}
                      >
                        {column.kind === 'text' && i > 0 ? '' : format(column, table.total!)}
                      </td>
                    ))}
                  </tr>
                ) : null}
                {rows.slice(0, SHOWN_ROWS).map((row) => (
                  <tr key={row.key} className="hover:bg-zinc-50/60">
                    {table.columns.map((column, i) =>
                      i === 0 ? (
                        <th key={column.key} scope="row" className="sticky start-0 max-w-72 bg-white px-4 py-2.5 text-start font-normal">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {row.flag ? <span aria-hidden>{row.flag}</span> : null}
                            {row.href ? (
                              <Link href={row.href} className="truncate font-medium text-zinc-900 hover:text-brand-700 hover:underline">
                                <span dir={row.ltr ? 'ltr' : undefined}>{format(column, row)}</span>
                              </Link>
                            ) : (
                              <span className="truncate text-zinc-800" dir={row.ltr ? 'ltr' : undefined}>
                                {format(column, row)}
                              </span>
                            )}
                          </span>
                        </th>
                      ) : (
                        <td
                          key={column.key}
                          className={cn(
                            'px-4 py-2.5 whitespace-nowrap tabular-nums',
                            column.kind === 'text' ? 'text-start text-zinc-600' : 'text-end',
                            column.key === 'profit' && typeof row.cells.profit === 'number' && row.cells.profit < 0 && 'text-rose-700',
                          )}
                          dir={column.key === 'path' ? 'ltr' : undefined}
                        >
                          {format(column, row)}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > SHOWN_ROWS ? (
          <p className="border-t border-zinc-100 px-4 py-2.5 text-xs text-zinc-500">
            {t('تظهر أول {shown} صف من {all}. حمّل ملف CSV لترى الكل.', { shown: SHOWN_ROWS, all: rows.length })}
          </p>
        ) : null}
      </section>
    </>
  );
}
