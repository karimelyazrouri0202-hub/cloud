import { Radio } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CompareBars, NoData, StatCard } from '@/components/admin/analytics-ui';
import { AutoRefresh } from '@/components/admin/auto-refresh';
import { StatusBadge } from '@/components/admin/status-badge';
import { DEVICES } from '@/db/schema';
import { adminFormat } from '@/i18n/admin/format';
import { getT } from '@/i18n/admin/server';
import { DEVICE_NAMES, SOURCE_NAMES } from '@/lib/analytics-labels';
import { requireAdmin } from '@/lib/auth';
import { countryName, flag } from '@/lib/countries';
import { dashboardChoices, getAnalytics, parseDateRange, recentOrders } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { cn, orderNumber, timeAgo } from '@/lib/utils';
import { LIVE_MINUTES, liveVisitors } from '@/lib/visits';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('العرض المباشر') };
}

/** Who is on the store now and today's numbers, as Shopify's «Vue en direct»; the page updates itself. */
export default async function LivePage() {
  await requireAdmin(MANAGERS);
  const t = await getT();
  const f = adminFormat(t.locale);
  const all = { country: null, productId: null };
  const range = parseDateRange({ range: 'today' }, new Date(), 'today');
  const [live, choices, recent] = await Promise.all([liveVisitors(), dashboardChoices(t.locale), recentOrders(all, 10)]);
  const today = await getAnalytics(range, all, choices, { locale: t.locale, light: true });
  const productNames = new Map(choices.products.map((product) => [product.id, product.name]));
  const money = (minor: number) => `${today.converted ? '≈ ' : ''}${f.money(minor, today.currency)}`;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav aria-label={t('مسار الصفحة')} className="mb-1 text-sm">
            <Link href="/admin/analytics" className="text-zinc-500 hover:text-zinc-900">
              {t('التحليلات')}
            </Link>
          </nav>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-zinc-900">
            <Radio className="size-5 text-zinc-500" aria-hidden />
            {t('العرض المباشر')}
          </h1>
        </div>
        <AutoRefresh seconds={20} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          live
          label={t('الزوار الآن')}
          definition={t('زوار فتحوا صفحة من المتجر في آخر {n} دقائق.', { n: LIVE_MINUTES })}
          value={f.number(live.visitors)}
        />
        <StatCard label={t('في صفحات المنتجات الآن')} value={f.number(live.onProductPages)} />
        <StatCard label={t('زوار اليوم')} value={f.number(today.visitors)} />
        <StatCard
          label={t('طلبات اليوم')}
          value={
            <>
              {f.number(today.summary.orders)}
              <span className="ms-2 text-base font-medium text-zinc-500">{money(today.summary.ordered)}</span>
            </>
          }
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title={t('المنتجات المفتوحة الآن')}>
          {live.products.length === 0 ? (
            <NoData>{t('لا أحد في صفحات المنتجات الآن.')}</NoData>
          ) : (
            <CompareBars
              compare={false}
              rows={live.products.slice(0, 8).map((row) => ({
                key: String(row.productId),
                name: productNames.get(row.productId) ?? `#${row.productId}`,
                value: row.visitors,
                figure: f.number(row.visitors),
                href: productNames.has(row.productId) ? `/admin/products/${row.productId}` : undefined,
              }))}
            />
          )}
        </Card>
        <Card title={t('الزوار الآن حسب الدولة')}>
          {live.countries.length === 0 ? (
            <NoData>{t('لا زوار الآن.')}</NoData>
          ) : (
            <CompareBars
              compare={false}
              rows={live.countries.slice(0, 8).map((row) => ({
                key: row.country || 'unknown',
                name: row.country ? (
                  <>
                    <span className="me-1.5" aria-hidden>
                      {flag(row.country)}
                    </span>
                    {countryName(row.country, t.locale)}
                  </>
                ) : (
                  t('غير معروف')
                ),
                value: row.visitors,
                figure: f.number(row.visitors),
              }))}
            />
          )}
        </Card>
        <Card title={t('الزوار الآن حسب المصدر')}>
          {live.sources.length === 0 ? (
            <NoData>{t('لا زوار الآن.')}</NoData>
          ) : (
            <CompareBars
              compare={false}
              rows={live.sources.slice(0, 8).map((row) => ({
                key: row.source,
                name: SOURCE_NAMES[row.source] ? t(SOURCE_NAMES[row.source]) : <span dir="ltr">{row.source}</span>,
                value: row.visitors,
                figure: f.number(row.visitors),
              }))}
            />
          )}
        </Card>
        <Card title={t('الزوار الآن حسب الجهاز')}>
          {live.visitors === 0 ? (
            <NoData>{t('لا زوار الآن.')}</NoData>
          ) : (
            <CompareBars
              compare={false}
              rows={DEVICES.map((device) => ({
                key: device,
                name: t(DEVICE_NAMES[device]),
                value: live.devices.find((row) => row.device === device)?.visitors ?? 0,
                figure: f.number(live.devices.find((row) => row.device === device)?.visitors ?? 0),
              }))}
            />
          )}
        </Card>
      </div>

      <Card title={t('آخر الطلبات')} className="mt-3" bodyClassName="p-0 pb-1">
        {recent.length === 0 ? (
          <div className="p-4">
            <NoData>{t('لا توجد طلبات بعد.')}</NoData>
          </div>
        ) : (
          <ul>
            {recent.map((order, i) => (
              <li key={order.id} className={cn(i > 0 && 'border-t border-zinc-100')}>
                <Link href={`/admin/orders/${order.id}`} className="flex items-center gap-4 px-4 py-2.5 text-sm hover:bg-zinc-50">
                  <span className="w-14 font-semibold text-zinc-900" dir="ltr">
                    #{orderNumber(order.id)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span aria-hidden className="me-1.5">
                      {flag(order.country)}
                    </span>
                    {order.customerName} <span className="text-zinc-400">· {order.cityName}</span>
                  </span>
                  <span className="hidden text-zinc-500 sm:block">{timeAgo(order.createdAt, t.locale)}</span>
                  <span className="font-medium tabular-nums">{f.money(order.total, order.currency)}</span>
                  <StatusBadge status={order.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
