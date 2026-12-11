import Link from 'next/link';
import type { ReactNode } from 'react';
import { ColumnChart, MeterList, StatTile } from '@/components/admin/charts';
import { FilterSelect } from '@/components/admin/filter-select';
import { LineChart } from '@/components/admin/line-chart';
import { EmptyState, PageHeader, Panel, StatusBadge } from '@/components/admin/ui';
import { ORDER_STATUSES, type Device } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName, currencyName, flag } from '@/lib/countries';
import { formatMoney, formatMoneyCompact } from '@/lib/money';
import {
  dashboardChoices,
  getDashboard,
  parseDateRange,
  parseFilter,
  PRESETS,
  previousRange,
  rangeLabel,
  stepOf,
  type PresetKey,
  type Summary,
} from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { cn, orderNumber, timeAgo } from '@/lib/utils';

const percent = new Intl.NumberFormat('ar-u-nu-latn', { style: 'percent', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('ar-u-nu-latn', { notation: 'compact', maximumFractionDigits: 1 });
/** Whole numbers of the tables: 1,234. */
const whole = new Intl.NumberFormat('ar-u-nu-latn');
/** Conversion rates are small (often 1–3 %): two decimals. */
const smallPercent = new Intl.NumberFormat('ar-u-nu-latn', { style: 'percent', maximumFractionDigits: 2 });

function changeOf(current: number, previous: number) {
  if (previous === 0) return null;
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.0005) return null;
  return { text: `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`, up: change > 0, good: change > 0 };
}

function pointsOf(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  const diff = (current - previous) * 100;
  if (Math.abs(diff) < 0.05) return null;
  return { text: `${diff > 0 ? '+' : ''}${diff.toFixed(1)} pt`, up: diff > 0, good: diff > 0 };
}

/** Names of the places visitors come from (`source` of a visit). Others are shown as their website. */
const SOURCE_NAMES: Record<string, string> = {
  direct: 'مباشر',
  facebook: 'فيسبوك',
  instagram: 'إنستغرام',
  tiktok: 'تيك توك',
  snapchat: 'سناب شات',
  google: 'جوجل',
  youtube: 'يوتيوب',
  whatsapp: 'واتساب',
  x: 'X (تويتر)',
  bing: 'Bing',
  pinterest: 'Pinterest',
};
const DEVICE_NAMES: Record<Device, string> = { mobile: 'هاتف', desktop: 'كمبيوتر', tablet: 'لوحي' };
const SHOWN_SOURCES = 6;
const STEP_TITLES = { hour: 'الطلبات حسب الساعة', day: 'الطلبات حسب اليوم', week: 'الطلبات حسب الأسبوع' };

/** Query of a dashboard link; empty choices are left out. */
function queryOf(params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  return search.toString();
}

function dashboardHref(params: Record<string, string | null | undefined>): string {
  const query = queryOf(params);
  return query ? `/admin?${query}` : '/admin';
}

type StatsRow = Summary & {
  key: string;
  name: ReactNode;
  /** The dashboard of this country or product alone. */
  href: string | null;
  visitors: number;
  currency: string;
  /** Some amounts were converted from another currency. */
  approx: boolean;
};

/** Numbers of each country or product: visitors, orders, rates and money. */
function StatsTable({ first, rows }: { first: string; rows: StatsRow[] }) {
  const money = (row: StatsRow, minor: number) => `${row.approx ? '≈ ' : ''}${formatMoney(minor, row.currency)}`;
  return (
    <table className="w-full min-w-[48rem] text-sm">
      <thead className="text-xs text-zinc-500">
        <tr className="border-b border-zinc-100">
          <th scope="col" className="px-5 py-2.5 text-start font-medium">
            {first}
          </th>
          <th scope="col" className="px-3 py-2.5 text-end font-medium">
            الزوار
          </th>
          <th scope="col" className="px-3 py-2.5 text-end font-medium">
            الطلبات
          </th>
          <th scope="col" className="px-3 py-2.5 text-end font-medium">
            التحويل
          </th>
          <th scope="col" className="px-3 py-2.5 text-end font-medium">
            التأكيد
          </th>
          <th scope="col" className="px-3 py-2.5 text-end font-medium">
            التسليم
          </th>
          <th scope="col" className="px-3 py-2.5 text-end font-medium">
            المبيعات المُسلَّمة
          </th>
          <th scope="col" className="px-5 py-2.5 text-end font-medium">
            الربح التقديري
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row" className="px-5 py-3 text-start font-normal">
              {row.href ? (
                <Link href={row.href} className="block max-w-72 truncate font-medium text-zinc-900 hover:text-brand-700 hover:underline">
                  {row.name}
                </Link>
              ) : (
                <span className="block max-w-72 truncate">{row.name}</span>
              )}
            </th>
            <td className="px-3 py-3 text-end tabular-nums">{whole.format(row.visitors)}</td>
            <td className="px-3 py-3 text-end tabular-nums">{whole.format(row.orders)}</td>
            <td className="px-3 py-3 text-end tabular-nums">{row.visitors ? smallPercent.format(row.pageOrders / row.visitors) : '—'}</td>
            <td className="px-3 py-3 text-end tabular-nums">{row.confirmationRate === null ? '—' : percent.format(row.confirmationRate)}</td>
            <td className="px-3 py-3 text-end tabular-nums">{row.deliveryRate === null ? '—' : percent.format(row.deliveryRate)}</td>
            <td className="px-3 py-3 text-end font-medium whitespace-nowrap tabular-nums">{row.delivered ? money(row, row.revenue) : '—'}</td>
            <td className={cn('px-5 py-3 text-end whitespace-nowrap tabular-nums', row.profit < 0 && 'text-rose-700')}>
              {row.delivered || row.returned ? money(row, row.profit) : '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string; country?: string; product?: string }>;
}) {
  await requireAdmin(MANAGERS);
  const params = await searchParams;
  const range = parseDateRange(params);
  const previous = previousRange(range);
  const choices = await dashboardChoices();
  const filter = parseFilter(params, choices);
  const data = await getDashboard(range, filter, choices);
  const s: Summary = data.summary;
  const p: Summary = data.previous;
  const v = data.visits;
  const base = storeConfig.baseCurrency;
  const currency = data.currency;
  // Amounts converted from several currencies are marked ≈, small so that the amount keeps its line.
  const money = (minor: number) =>
    data.converted ? (
      <span className="whitespace-nowrap">
        <span className="me-1 text-base font-normal text-zinc-400">≈</span>
        {formatMoneyCompact(minor, currency)}
      </span>
    ) : (
      formatMoneyCompact(minor, currency)
    );
  const productChosen = filter.productId !== null;
  const maxStatus = Math.max(0, ...data.byStatus.values());

  // Links keep the period and the other choice.
  const period = range.key === 'custom' ? { from: range.from, to: range.to } : { range: range.key };
  const chosen = { country: filter.country, product: productChosen ? String(filter.productId) : null };
  const countryOptions = [
    { value: '', label: 'كل الدول' },
    ...choices.markets.map((m) => ({ value: m.country, label: `${countryName(m.country)} (${m.currency})${m.active ? '' : ' · موقوفة'}` })),
  ];
  const productOptions = [
    { value: '', label: 'كل المنتجات' },
    ...choices.products.map((product) => ({ value: String(product.id), label: `${product.name}${product.active ? '' : ' · موقوف'}` })),
  ];

  // Conversion: orders for each visitor of the period (with a product: orders made on its page for each visitor of it).
  const conversion = v.visitors ? s.pageOrders / v.visitors : null;
  const previousConversion = v.previous.visitors ? p.pageOrders / v.previous.visitors : null;
  const sources = v.sources.slice(0, SHOWN_SOURCES);
  const otherSources = v.sources.slice(SHOWN_SOURCES).reduce((sum, row) => sum + row.visitors, 0);
  if (otherSources) sources.push({ source: 'other', visitors: otherSources });
  const maxSource = Math.max(0, ...sources.map((row) => row.visitors));

  const productRows: StatsRow[] = data.products.map((row) => ({
    ...row,
    href: row.productId === null ? null : dashboardHref({ ...period, ...chosen, product: String(row.productId) }),
    currency,
    approx: data.converted,
  }));
  const countryRows: StatsRow[] = data.countries.map((row) => ({
    ...row,
    key: row.country,
    name: (
      <>
        <span className="me-2" aria-hidden>
          {flag(row.country)}
        </span>
        {countryName(row.country)}
        <span className="ms-1.5 text-xs font-normal text-zinc-400" dir="ltr">
          {row.currency}
        </span>
      </>
    ),
    href: choices.markets.some((m) => m.country === row.country) ? dashboardHref({ ...period, ...chosen, country: row.country }) : null,
    approx: row.converted,
  }));

  return (
    <>
      <PageHeader title="لوحة التحكم" description="نظرة عامة على الزوار والطلبات والمبيعات والأرباح" />

      <div className="mb-2 flex flex-wrap items-center gap-3">
        <nav aria-label="الفترة" className="inline-flex flex-wrap rounded-xl border border-zinc-200 bg-white p-1 text-sm">
          {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
            <Link
              key={key}
              href={dashboardHref({ range: key, ...chosen })}
              aria-current={key === range.key ? 'page' : undefined}
              className={cn(
                'rounded-lg px-3 py-1.5 font-medium transition',
                key === range.key ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100',
              )}
            >
              {PRESETS[key].label}
            </Link>
          ))}
        </nav>
        {/* Any period: two days of the calendar. Sent as a link, so the period can be saved or shared. */}
        <form
          key={`${range.from}-${range.to}`}
          action="/admin"
          className={cn(
            'flex flex-wrap items-center gap-2 rounded-xl border bg-white p-1 ps-3 text-sm',
            range.key === 'custom' ? 'border-zinc-900' : 'border-zinc-200',
          )}
        >
          {chosen.country ? <input type="hidden" name="country" value={chosen.country} /> : null}
          {chosen.product ? <input type="hidden" name="product" value={chosen.product} /> : null}
          <label htmlFor="range-from" className="text-zinc-500">
            من
          </label>
          <input
            id="range-from"
            type="date"
            name="from"
            defaultValue={range.from}
            max={range.today}
            required
            dir="ltr"
            className="h-8 rounded-lg border border-zinc-200 px-2 text-zinc-900 focus:border-brand-600 focus:outline-none"
          />
          <label htmlFor="range-to" className="text-zinc-500">
            إلى
          </label>
          <input
            id="range-to"
            type="date"
            name="to"
            defaultValue={range.to}
            max={range.today}
            required
            dir="ltr"
            className="h-8 rounded-lg border border-zinc-200 px-2 text-zinc-900 focus:border-brand-600 focus:outline-none"
          />
          <button type="submit" className="h-8 rounded-lg bg-zinc-900 px-3.5 font-medium text-white hover:bg-zinc-700">
            عرض
          </button>
        </form>
        <FilterSelect
          id="filter-country"
          label="الدولة"
          name="country"
          value={chosen.country ?? ''}
          options={countryOptions}
          path="/admin"
          query={queryOf({ ...period, product: chosen.product })}
        />
        <FilterSelect
          id="filter-product"
          label="المنتج"
          name="product"
          value={chosen.product ?? ''}
          options={productOptions}
          path="/admin"
          query={queryOf({ ...period, country: chosen.country })}
        />
      </div>
      <p className="mb-6 text-sm text-zinc-500">
        {rangeLabel(range)} <span className="text-zinc-400">· مقارنة بـ {rangeLabel(previous)}</span>
        <span className="text-zinc-400"> · </span>
        العملة: {currencyName(currency)} (<span dir="ltr">{currency}</span>)
      </p>
      {data.converted ? (
        <p role="note" className="-mt-3 mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          طلبات هذه الفترة بأكثر من عملة (<span dir="ltr">{data.currencies.join(', ')}</span>): المبالغ محوّلة إلى{' '}
          {currencyName(currency)} بسعر يوم كل طلب، فهي تقريبية. اختر دولة لترى أرقامها الحقيقية بعملتها، أو انظر جدول «حسب
          الدولة» أسفله.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label="الطلبات" value={integer.format(s.orders)} delta={changeOf(s.orders, p.orders)} hint="لا توجد بيانات للمقارنة" />
        <StatTile
          label="نسبة التأكيد"
          value={s.confirmationRate === null ? '—' : percent.format(s.confirmationRate)}
          delta={pointsOf(s.confirmationRate, p.confirmationRate)}
          hint={`${s.confirmed} طلب مؤكد`}
        />
        <StatTile
          label="نسبة التسليم"
          value={s.deliveryRate === null ? '—' : percent.format(s.deliveryRate)}
          delta={pointsOf(s.deliveryRate, p.deliveryRate)}
          hint={`${s.delivered} مُسلَّم · ${s.returned} مرتجع`}
        />
        <StatTile
          label="المبيعات المُسلَّمة"
          value={money(s.revenue)}
          delta={changeOf(s.revenue, p.revenue)}
          hint={productChosen ? 'نصيب المنتج من الطلبات المُسلَّمة' : 'المبالغ المحصّلة فعلاً'}
        />
        <StatTile label="الربح التقديري" value={money(s.profit)} delta={changeOf(s.profit, p.profit)} hint="قبل مصاريف الإعلانات" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title={productChosen ? 'زوار صفحة المنتج' : 'الزوار'} className="lg:col-span-2">
          <div className="mb-5 flex flex-wrap gap-x-10 gap-y-4">
            <StatTile plain label="عدد الزوار" value={integer.format(v.visitors)} delta={changeOf(v.visitors, v.previous.visitors)} hint="زائر واحد يُحسب مرة في اليوم" />
            <StatTile
              plain
              label="نسبة التحويل"
              value={conversion === null ? '—' : smallPercent.format(conversion)}
              delta={pointsOf(conversion, previousConversion)}
              hint={productChosen ? 'الطلبات من صفحته ÷ زوارها' : 'الطلبات ÷ الزوار'}
            />
            <StatTile
              plain
              label={productChosen ? 'مرات فتح الصفحة' : 'صفحات شاهدوها'}
              value={integer.format(v.pages)}
              delta={changeOf(v.pages, v.previous.pages)}
              hint={productChosen ? 'كل مرة فُتحت فيها' : 'كل الصفحات'}
            />
          </div>
          <LineChart
            points={v.points}
            valueLabel="زائر"
            currentLabel={rangeLabel(range)}
            previousLabel={rangeLabel(previous)}
            tableCaption="عدد الزوار في كل فترة، وفي الفترة السابقة"
          />
          {v.visitors === 0 && v.previous.visitors === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">
              {productChosen
                ? 'لا زيارات لصفحة هذا المنتج في هذه الفترة. زوار كل منتج يُحسبون من تاريخ هذا التحديث، فالأيام التي قبله تظهر 0.'
                : 'لا زيارات في هذه الفترة. عدّاد الزوار يعمل من تاريخ تحديث المتجر، فالأيام التي قبله تظهر 0.'}
            </p>
          ) : null}
        </Panel>
        <Panel title="من أين يأتي الزوار؟">
          {v.visitors === 0 ? (
            <EmptyState>لا زيارات في هذه الفترة.</EmptyState>
          ) : (
            <>
              <MeterList
                rows={sources.map((row) => ({
                  key: row.source,
                  name: row.source === 'other' ? 'أخرى' : (SOURCE_NAMES[row.source] ?? <span dir="ltr">{row.source}</span>),
                  value: row.visitors,
                  max: maxSource,
                  figure: (
                    <>
                      {integer.format(row.visitors)}
                      <span className="ms-1.5 text-xs font-normal text-zinc-400">{percent.format(row.visitors / v.visitors)}</span>
                    </>
                  ),
                }))}
              />
              <p className="mt-4 text-xs text-zinc-500">
                «مباشر»: رابط محفوظ أو مكتوب باليد، أو تطبيق لا يقول من أين جاء الزائر. أضف <span dir="ltr">utm_source</span> إلى
                روابط إعلاناتك لتعرف مصدرها.
              </p>
              <p className="mt-4 border-t border-zinc-100 pt-3 text-sm text-zinc-600">
                {v.devices
                  .sort((a, b) => b.visitors - a.visitors)
                  .map((row) => `${DEVICE_NAMES[row.device]} ${percent.format(row.visitors / v.visitors)}`)
                  .join(' · ')}
              </p>
            </>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title={STEP_TITLES[stepOf(range)]} className="lg:col-span-2">
          <ColumnChart points={data.buckets} valueLabel="طلب" tableCaption="عدد الطلبات في كل فترة" />
        </Panel>
        <Panel title="توزيع الحالات">
          {s.orders === 0 ? (
            <EmptyState>لا توجد طلبات في هذه الفترة.</EmptyState>
          ) : (
            <MeterList
              rows={ORDER_STATUSES.filter((status) => data.byStatus.get(status)).map((status) => ({
                key: status,
                name: <StatusBadge status={status} />,
                value: data.byStatus.get(status) ?? 0,
                max: maxStatus,
                figure: (
                  <>
                    {data.byStatus.get(status)}
                    <span className="ms-1.5 text-xs font-normal text-zinc-400">
                      {percent.format((data.byStatus.get(status) ?? 0) / s.orders)}
                    </span>
                  </>
                ),
              }))}
            />
          )}
        </Panel>
      </div>

      {productChosen ? null : (
        <Panel
          title="حسب المنتج"
          className="mt-6"
          bodyClassName="p-0 overflow-x-auto"
          actions={<span className="text-xs text-zinc-400">اضغط على منتج لترى أرقامه وحده</span>}
        >
          {productRows.length === 0 ? (
            <div className="p-5">
              <EmptyState>لا زيارات ولا طلبات للمنتجات في هذه الفترة.</EmptyState>
            </div>
          ) : (
            <StatsTable first="المنتج" rows={productRows} />
          )}
        </Panel>
      )}

      {filter.country ? null : (
        <Panel
          title="حسب الدولة"
          className="mt-6"
          bodyClassName="p-0 overflow-x-auto"
          actions={<span className="text-xs text-zinc-400">كل دولة بعملتها · اضغط على دولة لترى أرقامها وحدها</span>}
        >
          {countryRows.length === 0 ? (
            <div className="p-5">
              <EmptyState>لا زيارات ولا طلبات في هذه الفترة.</EmptyState>
            </div>
          ) : (
            <StatsTable first="الدولة" rows={countryRows} />
          )}
        </Panel>
      )}

      <Panel
        title="آخر الطلبات"
        className="mt-6"
        bodyClassName="p-0"
        actions={
          <Link href="/admin/orders" className="text-sm font-medium text-brand-700 hover:text-brand-800">
            كل الطلبات
          </Link>
        }
      >
        {data.recent.length === 0 ? (
          <div className="p-5">
            <EmptyState>
              {filter.country || productChosen ? 'لا توجد طلبات لهذا الاختيار بعد.' : 'لا توجد طلبات بعد. شارك رابط منتج وستظهر الطلبات هنا.'}
            </EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.recent.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-zinc-50">
                  <span className="w-14 font-semibold text-zinc-900" dir="ltr">
                    #{orderNumber(o.id)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {o.customerName} <span className="text-zinc-400">· {o.cityName}</span>
                  </span>
                  <span className="hidden text-zinc-500 sm:block">{timeAgo(o.createdAt)}</span>
                  <span className="font-medium tabular-nums">{formatMoney(o.total, o.currency)}</span>
                  <StatusBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="mt-4 space-y-1 text-xs text-zinc-400">
        <p>
          الربح التقديري = المبيعات المُسلَّمة − تكلفة المنتجات − تكلفة الشحن (بما فيها الطرود المرتجعة). تكلفة المنتجات مسجّلة
          بعملة المتجر الأساسية ({base}) وتُحوَّل إلى عملة كل طلب بسعر يومه.
        </p>
        <p>
          لكل منتج: نصيبه من مبلغ كل طلب ومن تكلفة شحنه حسب ثمنه في الطلب. تحويل المنتج = الطلبات من صفحته ÷ زوار صفحته، دون
          ما أُضيف في استمارة الطلب أو بعد الطلب.
        </p>
      </div>
    </>
  );
}
