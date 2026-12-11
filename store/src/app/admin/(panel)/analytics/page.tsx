import { ChartColumn, FileChartColumn, Radio } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AnalyticsFilters } from '@/components/admin/analytics-filters';
import { hrefOf, linkParams } from '@/lib/analytics-links';
import { Breakdown, Card, CompareBars, Funnel, MetricCard, NoData, ReportLink, type BarRow } from '@/components/admin/analytics-ui';
import { ColumnChart, MeterList } from '@/components/admin/charts';
import { Donut } from '@/components/admin/donut';
import { TrendChart, type TrendMetric } from '@/components/admin/line-chart';
import { StatusBadge } from '@/components/admin/status-badge';
import { buttonClass } from '@/components/ui';
import { DEVICES, ORDER_STATUSES } from '@/db/schema';
import { adminDateLocale } from '@/i18n/admin/config';
import { adminFormat, ORDERS_COUNT } from '@/i18n/admin/format';
import { getT } from '@/i18n/admin/server';
import { DEVICE_COLORS, DEVICE_NAMES, slugOfPage, SOURCE_NAMES } from '@/lib/analytics-labels';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName, currencyName, flag } from '@/lib/countries';
import { dashboardChoices, getAnalytics, parseCompare, parseDateRange, parseFilter, rangeLabel } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('التحليلات') };
}

type Search = { range?: string; from?: string; to?: string; compare?: string; country?: string; product?: string };

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);
const SHOWN = 6;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin(MANAGERS);
  const t = await getT();
  const f = adminFormat(t.locale);
  const params = await searchParams;
  const range = parseDateRange(params);
  const compare = parseCompare(params.compare);
  const choices = await dashboardChoices(t.locale);
  const filter = parseFilter(params, choices);
  const data = await getAnalytics(range, filter, choices, { compare, locale: t.locale });
  const full = data.full;
  if (!full) return null;
  const s = data.summary;
  const p = data.previous;
  const currency = data.currency;
  const productChosen = filter.productId !== null;
  const keep = linkParams(range, compare, filter);
  const report = (slug: string) => hrefOf(`/admin/analytics/reports/${slug}`, keep);
  // Amounts converted from several currencies are marked ≈.
  const moneyShort = (minor: number) => `${data.converted ? '≈ ' : ''}${f.moneyCompact(minor, currency)}`;
  const rate = (value: number | null, small = false) => (value === null ? '—' : f.percent(value, small));

  const conversion = ratio(s.visitorsOrdered, data.visitors);
  const previousConversion = ratio(p.visitorsOrdered, data.previousVisitors);
  const points = data.series.map(({ key, label, previousLabel }) => ({ key, label, previousLabel }));
  type Bucket = (typeof data.series)[number]['current'];
  const line = (key: string, label: string, format: TrendMetric['format'], pick: (b: Bucket) => number | null): TrendMetric => ({
    key,
    label,
    format,
    values: data.series.map((point) => pick(point.current)),
    previous: data.series.map((point) => pick(point.previous)),
  });
  const spark = (pick: (b: Bucket) => number | null) => ({
    values: data.series.map((point) => pick(point.current)),
    previous: data.series.map((point) => pick(point.previous)),
  });
  const currentLabel = rangeLabel(range, t.locale);
  const previousLabel = rangeLabel(data.previousRange, t.locale);
  const updated = new Intl.DateTimeFormat(adminDateLocale(t.locale), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: storeConfig.timeZone,
  }).format(new Date());

  const sourceName = (source: string) =>
    SOURCE_NAMES[source] ? t(SOURCE_NAMES[source]) : <span dir="ltr">{source}</span>;
  const productBySlug = new Map(choices.products.map((product) => [product.slug, product.name]));
  const pageName = (page: string) => {
    if (page === '/') return t('الصفحة الرئيسية');
    const slug = slugOfPage(page);
    const name = slug ? productBySlug.get(decodeURIComponent(slug)) : undefined;
    return name ?? <span dir="ltr">{page}</span>;
  };

  const productRows: BarRow[] = full.products.slice(0, SHOWN).map((row) => ({
    key: row.key,
    name: row.name,
    value: row.ordered,
    previous: row.previousOrdered,
    figure: moneyShort(row.ordered),
    note: t(ORDERS_COUNT, { n: row.orders }),
    href: row.productId === null ? undefined : hrefOf('/admin/analytics', { ...keep, product: String(row.productId) }),
  }));
  const visitorCountries = [...full.visits.byCountry.entries()].sort((a, b) => b[1] - a[1]);
  const previousCountries = full.previousVisits.byCountry;
  const countryRows: BarRow[] = visitorCountries.slice(0, SHOWN).map(([country, visitors]) => ({
    key: country,
    name: (
      <>
        <span className="me-1.5" aria-hidden>
          {flag(country)}
        </span>
        {countryName(country, t.locale)}
      </>
    ),
    value: visitors,
    previous: previousCountries.get(country) ?? 0,
    figure: f.number(visitors),
  }));
  const previousSources = new Map(full.previousVisits.sources.map((row) => [row.source, row.visitors]));
  const sourceRows: BarRow[] = full.visits.sources.slice(0, SHOWN).map((row) => ({
    key: row.source,
    name: sourceName(row.source),
    value: row.visitors,
    previous: previousSources.get(row.source) ?? 0,
    figure: f.number(row.visitors),
  }));
  const orderSourceRows: BarRow[] = full.sources
    .filter((row) => row.orders > 0)
    .slice(0, SHOWN)
    .map((row) => ({
      key: row.key,
      name: sourceName(row.key),
      value: row.orders,
      figure: f.number(row.orders),
      note: row.visitors ? t('تحويل {rate}', { rate: f.percent(row.visitorsOrdered / row.visitors, true) }) : undefined,
    }));
  const cityRows: BarRow[] = full.cities.slice(0, 8).map((row) => ({
    key: `${row.country}|${row.city}`,
    name: (
      <>
        <span className="me-1.5" aria-hidden>
          {flag(row.country)}
        </span>
        {row.city}
      </>
    ),
    value: row.orders,
    figure: f.number(row.orders),
    note: row.deliveryRate === null ? undefined : t('تسليم {rate}', { rate: f.percent(row.deliveryRate) }),
  }));
  const maxStatus = Math.max(0, ...full.byStatus.values());
  const returningRate = ratio(full.customers.returning, full.customers.customers);
  const previousReturningRate = ratio(full.previousCustomers.returning, full.previousCustomers.customers);
  const landingRows = full.landings.filter((row) => row.visitors > 0 || row.orders > 0).slice(0, 8);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-zinc-900">
            <ChartColumn className="size-5 text-zinc-500" aria-hidden />
            {t('التحليلات')}
          </h1>
          <span className="text-xs text-zinc-500">{t('آخر تحديث اليوم على {time}', { time: updated })}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/analytics/live" className={buttonClass('outline', 'sm')}>
            <Radio className="size-4" aria-hidden />
            {t('العرض المباشر')}
          </Link>
          <Link href={hrefOf('/admin/analytics/reports', keep)} className={buttonClass('primary', 'sm')}>
            <FileChartColumn className="size-4" aria-hidden />
            {t('التقارير')}
          </Link>
        </div>
      </div>

      <AnalyticsFilters path="/admin/analytics" range={range} compare={compare} filter={filter} choices={choices} />
      <p className="mt-3 text-xs text-zinc-500">
        {currentLabel}
        <span className="text-zinc-400">
          {' · '}
          {t('مقارنة بـ {period}', { period: previousLabel })}
          {' · '}
        </span>
        {t('العملة: {name}', { name: currencyName(currency, t.locale) })} (<span dir="ltr">{currency}</span>)
      </p>
      {data.converted ? (
        <p role="note" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {data.chosenCurrency
            ? t(
                'طلبات هذه الفترة بعملة أخرى ({list}): المبالغ محوّلة إلى {currency}، العملة التي اخترتها، بسعر يوم كل طلب، فهي تقريبية (≈). لترى أرقام كل دولة بعملتها، اختر «تلقائية» في العملة.',
                { list: data.currencies.filter((code) => code !== currency).join(', '), currency: currencyName(currency, t.locale) },
              )
            : t(
                'طلبات هذه الفترة بأكثر من عملة ({list}): المبالغ محوّلة إلى {currency} بسعر يوم كل طلب، فهي تقريبية. اختر دولة لترى أرقامها الحقيقية بعملتها، أو افتح تقرير «حسب الدولة».',
                { list: data.currencies.join(', '), currency: currencyName(currency, t.locale) },
              )}
        </p>
      ) : null}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label={t('الطلبات')}
          definition={t('كل الطلبات التي وصلت في هذه الفترة، مهما كانت حالتها.')}
          value={f.number(s.orders)}
          current={s.orders}
          previous={p.orders}
          spark={spark((b) => b.orders)}
          href={report('sales-over-time')}
        />
        <MetricCard
          label={t('نسبة التأكيد')}
          definition={t('الطلبات التي أكدها الزبون في المكالمة ÷ كل الطلبات.')}
          value={rate(s.confirmationRate)}
          current={s.confirmationRate}
          previous={p.confirmationRate}
          spark={spark((b) => ratio(b.confirmed, b.orders))}
          href={report('orders-by-status')}
        />
        <MetricCard
          label={t('نسبة التسليم')}
          definition={t('الطلبات المُسلَّمة ÷ (المُسلَّمة + المرتجعة). الطلبات التي في الطريق لا تُحسب بعد.')}
          value={rate(s.deliveryRate)}
          current={s.deliveryRate}
          previous={p.deliveryRate}
          spark={spark((b) => ratio(b.delivered, b.delivered + b.returned))}
          href={report('orders-by-city')}
        />
        <MetricCard
          label={t('المبيعات المُسلَّمة')}
          definition={
            productChosen
              ? t('نصيب المنتج من مبالغ الطلبات المُسلَّمة: المال الذي وصلك فعلاً.')
              : t('مبالغ الطلبات المُسلَّمة: المال الذي وصلك فعلاً.')
          }
          value={moneyShort(s.revenue)}
          current={s.revenue}
          previous={p.revenue}
          spark={spark((b) => b.revenue)}
          href={report('sales-by-product')}
        />
        <MetricCard
          label={t('الربح التقديري')}
          definition={t('المبيعات المُسلَّمة − تكلفة المنتجات − تكلفة الشحن (بما فيها الطرود المرتجعة)، قبل مصاريف الإعلانات.')}
          value={moneyShort(s.profit)}
          current={s.profit}
          previous={p.profit}
          spark={spark((b) => b.profit)}
          href={report('sales-by-country')}
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card title={t('الأداء عبر الوقت')} className="lg:col-span-2" action={<ReportLink href={report('sales-over-time')} />}>
          <TrendChart
            currency={currency}
            currentLabel={currentLabel}
            previousLabel={previousLabel}
            points={points}
            metrics={[
              line('ordered', t('قيمة الطلبات'), 'money', (b) => b.ordered),
              line('orders', t('الطلبات'), 'number', (b) => b.orders),
              line('revenue', t('المبيعات المُسلَّمة'), 'money', (b) => b.revenue),
              line('visitors', t('الزوار'), 'number', (b) => b.visitors),
            ]}
          />
        </Card>
        <Card
          title={t('تفصيل المبيعات')}
          definition={t('من قيمة كل الطلبات إلى الربح: ما أُلغي، وما رجع، وما لم يُسلَّم بعد، ثم التكاليف.')}
          action={<ReportLink href={report('sales-by-product')} />}
        >
          <Breakdown
            rows={[
              { label: t('قيمة الطلبات'), value: f.money(s.ordered, currency), current: s.ordered, previous: p.ordered },
              {
                label: t('الملغاة'),
                value: `− ${f.money(s.cancelledValue, currency)}`,
                current: s.cancelledValue,
                previous: p.cancelledValue,
                lowerIsBetter: true,
              },
              {
                label: t('المرتجعة'),
                value: `− ${f.money(s.returnedValue, currency)}`,
                current: s.returnedValue,
                previous: p.returnedValue,
                lowerIsBetter: true,
              },
              {
                label: t('قيد المعالجة'),
                definition: t('طلبات لم تُسلَّم بعد: جديدة، لا يجيب، مؤجلة، مؤكدة أو في الطريق.'),
                value: `− ${f.money(s.openValue, currency)}`,
                current: s.openValue,
                previous: p.openValue,
              },
              { label: t('المبيعات المُسلَّمة'), value: f.money(s.revenue, currency), current: s.revenue, previous: p.revenue, kind: 'total' },
              {
                label: t('تكلفة المنتجات'),
                value: `− ${f.money(s.productCost, currency)}`,
                current: s.productCost,
                previous: p.productCost,
                lowerIsBetter: true,
              },
              {
                label: t('تكلفة الشحن'),
                definition: t('تكلفة توصيل الطرود المُسلَّمة والمرتجعة.'),
                value: `− ${f.money(s.shippingCost, currency)}`,
                current: s.shippingCost,
                previous: p.shippingCost,
                lowerIsBetter: true,
              },
              { label: t('الربح التقديري'), value: f.money(s.profit, currency), current: s.profit, previous: p.profit, kind: 'total' },
            ]}
          />
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card title={t('الطلبات حسب الحالة')} action={<ReportLink href={report('orders-by-status')} />}>
          {s.orders === 0 ? (
            <NoData />
          ) : (
            <MeterList
              rows={ORDER_STATUSES.filter((status) => full.byStatus.get(status)).map((status) => ({
                key: status,
                name: <StatusBadge status={status} />,
                value: full.byStatus.get(status) ?? 0,
                max: maxStatus,
                // Side by side in a flex box: in Arabic the two numbers would otherwise run together («66.4%»).
                figure: (
                  <span className="inline-flex items-baseline gap-1.5">
                    <span>{f.number(full.byStatus.get(status) ?? 0)}</span>
                    <span className="text-xs font-normal text-zinc-400">{f.percent((full.byStatus.get(status) ?? 0) / s.orders)}</span>
                  </span>
                ),
              }))}
            />
          )}
        </Card>
        <Card
          title={t('متوسط قيمة الطلب عبر الوقت')}
          definition={t('قيمة الطلبات ÷ عددها، في كل يوم (أو ساعة، أو أسبوع).')}
          action={<span className="text-sm font-semibold text-zinc-900 tabular-nums">{s.aov === null ? '—' : moneyShort(s.aov)}</span>}
        >
          <TrendChart
            currency={currency}
            currentLabel={currentLabel}
            previousLabel={previousLabel}
            points={points}
            height={150}
            metrics={[line('aov', t('متوسط قيمة الطلب'), 'money', (b) => (b.orders ? b.ordered / b.orders : null))]}
          />
        </Card>
        {productChosen ? (
          <Card title={t('أكثر المدن طلباً')} action={<ReportLink href={report('orders-by-city')} />}>
            {cityRows.length ? <CompareBars rows={cityRows} compare={false} /> : <NoData />}
          </Card>
        ) : (
          <Card
            title={t('المبيعات حسب المنتج')}
            definition={t('قيمة طلبات كل منتج (نصيبه من كل طلب حسب ثمنه)، والشريط الرمادي للفترة المقارنة.')}
            action={<ReportLink href={report('sales-by-product')} />}
          >
            {productRows.length ? <CompareBars rows={productRows} /> : <NoData />}
          </Card>
        )}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card
          title={productChosen ? t('زوار صفحة المنتج عبر الوقت') : t('الزوار عبر الوقت')}
          definition={t('كل زائر يُحسب مرة واحدة في اليوم، مهما فتح من صفحات.')}
          action={<span className="text-sm font-semibold text-zinc-900 tabular-nums">{f.number(data.visitors)}</span>}
        >
          <TrendChart
            currency={currency}
            currentLabel={currentLabel}
            previousLabel={previousLabel}
            points={points}
            height={150}
            metrics={[line('visitors', t('الزوار'), 'number', (b) => b.visitors)]}
          />
        </Card>
        <Card
          title={t('نسبة التحويل عبر الوقت')}
          definition={
            productChosen
              ? t('زوار صفحة المنتج الذين طلبوا منها ÷ كل زوار صفحته.')
              : t('الزوار الذين طلبوا ÷ كل الزوار: من كل 100 زائر، كم واحداً طلب.')
          }
          action={<span className="text-sm font-semibold text-zinc-900 tabular-nums">{rate(conversion, true)}</span>}
        >
          <TrendChart
            currency={currency}
            currentLabel={currentLabel}
            previousLabel={previousLabel}
            points={points}
            height={150}
            metrics={[line('conversion', t('نسبة التحويل'), 'percent', (b) => ratio(b.visitorsOrdered, b.visitors))]}
          />
          <p className="mt-1 text-xs text-zinc-500">
            {t('الفترة المقارنة: {rate}', { rate: rate(previousConversion, true) })}
          </p>
        </Card>
        <Card
          title={t('مسار التحويل')}
          definition={t('من الزوار إلى الطلبات المُسلَّمة: كم بقي في كل خطوة.')}
          action={<ReportLink href={report('visits-by-source')} />}
        >
          <Funnel
            steps={[
              { label: t('الزوار'), value: full.funnel.visitors, previous: full.previousFunnel.visitors },
              { label: t('شاهدوا منتجاً'), value: full.funnel.productViewers, previous: full.previousFunnel.productViewers },
              { label: t('طلبوا'), value: full.funnel.ordered, previous: full.previousFunnel.ordered },
              { label: t('مؤكدة'), value: full.funnel.confirmed, previous: full.previousFunnel.confirmed },
              { label: t('مُسلَّمة'), value: full.funnel.delivered, previous: full.previousFunnel.delivered },
            ]}
          />
          {s.orders > s.withVisit ? (
            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              {t(
                'طلبات بدون زيارة مسجّلة: {n}. لا تُحسب في نسبة التحويل، مثلاً طلب أرسله أحد فريقك وهو مسجّل الدخول في لوحة التحكم، أو زبون يمنع متصفحه العدّ.',
                { n: s.orders - s.withVisit },
              )}
            </p>
          ) : null}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card title={t('الزوار حسب الجهاز')} action={<ReportLink href={report('visits-by-device')} />}>
          {data.visitors === 0 ? (
            <NoData />
          ) : (
            <Donut
              totalLabel={t('زائر')}
              slices={DEVICES.map((device) => ({
                key: device,
                label: t(DEVICE_NAMES[device]),
                value: full.visits.devices.find((row) => row.device === device)?.visitors ?? 0,
                color: DEVICE_COLORS[device],
              }))}
            />
          )}
        </Card>
        <Card title={t('الزوار حسب الدولة')} action={<ReportLink href={report('sales-by-country')} />}>
          {countryRows.length ? <CompareBars rows={countryRows} /> : <NoData />}
        </Card>
        <Card
          title={t('الزوار حسب المصدر')}
          definition={t('«مباشر»: رابط محفوظ أو مكتوب باليد، أو تطبيق لا يقول من أين جاء الزائر. أضف utm_source إلى روابط إعلاناتك لتعرف مصدرها.')}
          action={<ReportLink href={report('visits-by-source')} />}
        >
          {sourceRows.length ? <CompareBars rows={sourceRows} /> : <NoData />}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card
          title={t('الطلبات حسب المصدر')}
          definition={t('مصدر زيارة الزبون يوم طلبه. الطلبات التي قبل هذا التحديث تأخذ مصدر رابط الإعلان (utm_source) إن وُجد.')}
          action={<ReportLink href={report('visits-by-source')} />}
        >
          {orderSourceRows.length ? <CompareBars rows={orderSourceRows} compare={false} /> : <NoData />}
        </Card>
        <Card title={t('أكثر المدن طلباً')} action={<ReportLink href={report('orders-by-city')} />}>
          {cityRows.length ? <CompareBars rows={cityRows} compare={false} /> : <NoData />}
        </Card>
        <Card
          title={t('العملاء العائدون')}
          definition={t('الزبائن الذين طلبوا أكثر من مرة ÷ كل زبائن الفترة.')}
          action={<ReportLink href="/admin/customers" />}
        >
          {full.customers.customers === 0 ? (
            <NoData />
          ) : (
            <div>
              <p className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold text-zinc-900 tabular-nums">{rate(returningRate)}</span>
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {t('الفترة المقارنة: {rate}', { rate: rate(previousReturningRate) })}
              </p>
              <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                <div className="rounded-s-full bg-brand-600" style={{ flexGrow: full.customers.returning }} />
                <div className="rounded-e-full bg-zinc-200" style={{ flexGrow: full.customers.customers - full.customers.returning }} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <span className="size-2 rounded-full bg-brand-600" aria-hidden />
                    {t('عائدون')}
                  </dt>
                  <dd className="font-semibold text-zinc-900 tabular-nums">{f.number(full.customers.returning)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <span className="size-2 rounded-full bg-zinc-300" aria-hidden />
                    {t('جدد')}
                  </dt>
                  <dd className="font-semibold text-zinc-900 tabular-nums">{f.number(full.customers.customers - full.customers.returning)}</dd>
                </div>
              </dl>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card
          title={t('الزوار حسب صفحة الدخول')}
          definition={t('أول صفحة فتحها الزائر في يومه. تُحسب من تاريخ هذا التحديث.')}
          action={<ReportLink href={report('visits-by-landing-page')} />}
          bodyClassName="px-0 pb-2"
        >
          {landingRows.length === 0 ? (
            <div className="px-4">
              <NoData />
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-zinc-500">
                <tr className="border-b border-zinc-100">
                  <th scope="col" className="px-4 py-2 text-start font-medium">
                    {t('الصفحة')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-end font-medium">
                    {t('الزوار')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-end font-medium">
                    {t('الطلبات')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-end font-medium">
                    {t('التحويل')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {landingRows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" title={row.key} className="w-full max-w-0 truncate px-4 py-2 text-start font-normal text-zinc-700">
                      {pageName(row.key)}
                    </th>
                    <td className="px-3 py-2 text-end tabular-nums">{f.number(row.visitors)}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{f.number(row.orders)}</td>
                    <td className="px-4 py-2 text-end tabular-nums">{row.visitors ? f.percent(row.visitorsOrdered / row.visitors, true) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card
          title={t('الطلبات حسب ساعة اليوم')}
          definition={t('متى يطلب زبائنك: ساعات توقيت المتجر. فيها تعرف متى يحتاج فريق التأكيد أن يكون جاهزاً.')}
        >
          {s.orders === 0 ? (
            <NoData />
          ) : (
            <ColumnChart
              points={full.hours.map((value, hour) => ({ key: String(hour), label: `${String(hour).padStart(2, '0')}:00`, value }))}
              valueLabel={(value) => t(ORDERS_COUNT, { n: value })}
              tableCaption={t('الطلبات حسب ساعة اليوم')}
              labelEvery={3}
            />
          )}
        </Card>
      </div>

      <div className="mt-4 space-y-1 text-xs text-zinc-400">
        <p>
          {t(
            'الربح التقديري = المبيعات المُسلَّمة − تكلفة المنتجات − تكلفة الشحن (بما فيها الطرود المرتجعة). تكلفة المنتجات مسجّلة بعملة المتجر الأساسية ({base}) وتُحوَّل إلى عملة كل طلب بسعر يومه.',
            { base: storeConfig.baseCurrency },
          )}
        </p>
        <p>
          {t(
            'لكل منتج: نصيبه من مبلغ كل طلب ومن تكلفة شحنه حسب ثمنه في الطلب. تحويل المنتج = الطلبات من صفحته ÷ زوار صفحته، دون ما أُضيف في استمارة الطلب أو بعد الطلب.',
          )}
        </p>
      </div>
    </>
  );
}
