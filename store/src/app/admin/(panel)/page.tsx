import { and, count, eq, inArray, lte } from 'drizzle-orm';
import {
  CalendarClock,
  ChartColumn,
  ChevronLeft,
  CircleCheck,
  Inbox,
  PackageX,
  PhoneMissed,
  TriangleAlert,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ReportCurrency } from '@/components/admin/analytics-filters';
import { MetricStrip } from '@/components/admin/analytics-ui';
import { StatusBadge } from '@/components/admin/status-badge';
import { EmptyState } from '@/components/admin/ui';
import { getDb } from '@/db';
import { orders, products, type OrderStatus } from '@/db/schema';
import { adminDateLocale } from '@/i18n/admin/config';
import { adminFormat } from '@/i18n/admin/format';
import { getT } from '@/i18n/admin/server';
import { hrefOf } from '@/lib/analytics-links';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { failedDeliveries } from '@/lib/integrations';
import { dashboardChoices, getAnalytics, parseDateRange, PRESETS, recentOrders, rangeLabel, type PresetKey } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { getProductPageSettings } from '@/lib/settings';
import { cn, orderNumber, timeAgo } from '@/lib/utils';
import { liveVisitors } from '@/lib/visits';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الرئيسية') };
}

/** Periods of the numbers of the home page. */
const HOME_RANGES = ['today', '7d', '30d'] as const satisfies readonly PresetKey[];
type HomeRange = (typeof HOME_RANGES)[number];
const isHomeRange = (value: string | undefined): value is HomeRange => HOME_RANGES.some((key) => key === value);

type Task = { key: string; icon: LucideIcon; label: string; count: number; href: string; tone: 'blue' | 'amber' | 'rose' };

const TONES = {
  blue: 'bg-sky-50 text-sky-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
};

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);

/** The first page of the panel, as Shopify's home: what waits for the team, today's numbers and the latest orders. */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const admin = await requireAdmin();
  const t = await getT();
  const f = adminFormat(t.locale);
  const manager = MANAGERS.includes(admin.role);
  const { range: rangeParam } = await searchParams;
  const rangeKey: HomeRange = isHomeRange(rangeParam) ? rangeParam : 'today';
  const range = parseDateRange({ range: rangeKey }, new Date(), rangeKey);
  const all = { country: null, productId: null };
  const db = await getDb();
  const choicesOf = manager ? dashboardChoices(t.locale) : null;

  const [statusCounts, recent, failed, lowStock, numbers, live] = await Promise.all([
    db
      .select({ status: orders.status, n: count() })
      .from(orders)
      .where(inArray(orders.status, ['new', 'no_answer', 'postponed', 'confirmed']))
      .groupBy(orders.status),
    recentOrders(all, 8),
    manager ? failedDeliveries() : null,
    manager
      ? getProductPageSettings().then(({ lowStock: limit }) =>
          db
            .select({ n: count() })
            .from(products)
            .where(and(eq(products.active, true), eq(products.trackStock, true), lte(products.stock, limit)))
            .then(([row]) => row.n),
        )
      : 0,
    choicesOf ? choicesOf.then((choices) => getAnalytics(range, all, choices, { locale: t.locale, light: true })) : null,
    manager ? liveVisitors() : null,
  ]);

  const choices = await choicesOf;
  const waiting = new Map<OrderStatus, number>(statusCounts.map((row) => [row.status, row.n]));
  const failedCount = failed ? [...failed.values()].reduce((sum, n) => sum + n, 0) : 0;
  const tasks: Task[] = [
    {
      key: 'new',
      icon: Inbox,
      label: t('طلبات جديدة تنتظر التأكيد'),
      count: waiting.get('new') ?? 0,
      href: '/admin/orders?status=new',
      tone: 'blue' as const,
    },
    {
      key: 'no_answer',
      icon: PhoneMissed,
      label: t('زبائن لم يجيبوا: أعد الاتصال بهم'),
      count: waiting.get('no_answer') ?? 0,
      href: '/admin/orders?status=no_answer',
      tone: 'amber' as const,
    },
    {
      key: 'postponed',
      icon: CalendarClock,
      label: t('طلبات مؤجلة: اتصل في الموعد'),
      count: waiting.get('postponed') ?? 0,
      href: '/admin/orders?status=postponed',
      tone: 'amber' as const,
    },
    {
      key: 'confirmed',
      icon: Truck,
      label: t('طلبات مؤكدة تنتظر الشحن'),
      count: waiting.get('confirmed') ?? 0,
      href: '/admin/orders?status=confirmed',
      tone: 'blue' as const,
    },
    {
      key: 'failed',
      icon: TriangleAlert,
      label: t('طلبات لم تصل إلى التطبيقات المربوطة'),
      count: failedCount,
      href: '/admin/settings/integrations',
      tone: 'rose' as const,
    },
    {
      key: 'stock',
      icon: PackageX,
      label: t('منتجات قاربت على النفاد'),
      count: lowStock,
      href: '/admin/products',
      tone: 'amber' as const,
    },
  ].filter((task) => task.count > 0);

  const today = new Intl.DateTimeFormat(adminDateLocale(t.locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: storeConfig.timeZone,
  }).format(new Date());

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">{t('مرحباً، {name}', { name: admin.name })}</h1>
          <p className="mt-0.5 text-sm text-zinc-500">{today}</p>
        </div>
        {live ? (
          <Link
            href="/admin/analytics/live"
            className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-700 shadow-[0_1px_0_rgb(0_0_0/0.04)] hover:bg-zinc-50"
          >
            <span className="relative flex size-2" aria-hidden>
              {live.visitors > 0 ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" /> : null}
              <span className={cn('relative inline-flex size-2 rounded-full', live.visitors > 0 ? 'bg-emerald-500' : 'bg-zinc-300')} />
            </span>
            {t('زوار الآن: {n}', { n: live.visitors })}
          </Link>
        ) : null}
      </div>

      {numbers ? (
        <div className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <nav aria-label={t('الفترة')} className="flex flex-wrap gap-1.5">
              {HOME_RANGES.map((key) => (
                <Link
                  key={key}
                  href={key === 'today' ? '/admin' : `/admin?range=${key}`}
                  aria-current={key === rangeKey ? 'page' : undefined}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-sm font-medium shadow-[0_1px_0_rgb(0_0_0/0.04)]',
                    key === rangeKey ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50',
                  )}
                >
                  {t(PRESETS[key].label)}
                </Link>
              ))}
            </nav>
            {choices ? <ReportCurrency choices={choices} /> : null}
          </div>
          <MetricStrip
            items={[
              {
                label: t('الزوار'),
                value: f.number(numbers.visitors),
                current: numbers.visitors,
                previous: numbers.previousVisitors,
                spark: {
                  values: numbers.series.map((p) => p.current.visitors),
                  previous: numbers.series.map((p) => p.previous.visitors),
                },
              },
              {
                label: t('الطلبات'),
                value: f.number(numbers.summary.orders),
                current: numbers.summary.orders,
                previous: numbers.previous.orders,
                spark: { values: numbers.series.map((p) => p.current.orders), previous: numbers.series.map((p) => p.previous.orders) },
                href: '/admin/orders',
              },
              {
                label: t('نسبة التحويل'),
                definition: t('الزوار الذين طلبوا ÷ كل الزوار: من كل 100 زائر، كم واحداً طلب.'),
                value:
                  ratio(numbers.summary.visitorsOrdered, numbers.visitors) === null
                    ? '—'
                    : f.percent(numbers.summary.visitorsOrdered / numbers.visitors, true),
                current: ratio(numbers.summary.visitorsOrdered, numbers.visitors),
                previous: ratio(numbers.previous.visitorsOrdered, numbers.previousVisitors),
                spark: {
                  values: numbers.series.map((p) => ratio(p.current.visitorsOrdered, p.current.visitors)),
                  previous: numbers.series.map((p) => ratio(p.previous.visitorsOrdered, p.previous.visitors)),
                },
              },
              {
                label: t('قيمة الطلبات'),
                definition: t('مبالغ كل الطلبات التي وصلت، مهما كانت حالتها.'),
                value: `${numbers.converted ? '≈ ' : ''}${f.moneyCompact(numbers.summary.ordered, numbers.currency)}`,
                current: numbers.summary.ordered,
                previous: numbers.previous.ordered,
                spark: { values: numbers.series.map((p) => p.current.ordered), previous: numbers.series.map((p) => p.previous.ordered) },
              },
            ]}
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                <span>{t('مقارنة بـ {period}', { period: rangeLabel(numbers.previousRange, t.locale) })}</span>
                <Link
                  href={hrefOf('/admin/analytics', { range: rangeKey === '30d' ? null : rangeKey })}
                  className="flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950"
                >
                  <ChartColumn className="size-3.5" aria-hidden />
                  {t('عرض التحليلات')}
                  <ChevronLeft className="size-3.5 ltr:rotate-180" aria-hidden />
                </Link>
              </div>
            }
          />
        </div>
      ) : null}

      <section aria-labelledby="tasks-title" className="mb-6">
        <h2 id="tasks-title" className="mb-3 text-sm font-semibold text-zinc-900">
          {t('ما ينتظرك')}
        </h2>
        {tasks.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3.5 text-sm text-zinc-600 shadow-[0_1px_0_rgb(0_0_0/0.04)]">
            <CircleCheck className="size-5 text-emerald-600" aria-hidden />
            {t('لا شيء ينتظرك الآن: كل الطلبات عولجت.')}
          </p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]">
            {tasks.map((task, i) => (
              <li key={task.key} className={cn(i > 0 && 'border-t border-zinc-100')}>
                <Link href={task.href} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-zinc-50">
                  <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', TONES[task.tone])}>
                    <task.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 font-medium text-zinc-800">{task.label}</span>
                  <span className="rounded-full bg-zinc-900 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums">
                    {f.number(task.count)}
                  </span>
                  <ChevronLeft className="size-4 text-zinc-400 ltr:rotate-180" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="recent-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="recent-title" className="text-sm font-semibold text-zinc-900">
            {t('آخر الطلبات')}
          </h2>
          <Link href="/admin/orders" className="text-sm font-medium text-zinc-600 hover:text-zinc-950">
            {t('كل الطلبات')}
          </Link>
        </div>
        {recent.length === 0 ? (
          <EmptyState>{t('لا توجد طلبات بعد. شارك رابط منتج وستظهر الطلبات هنا.')}</EmptyState>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]">
            {recent.map((order, i) => (
              <li key={order.id} className={cn(i > 0 && 'border-t border-zinc-100')}>
                <Link href={`/admin/orders/${order.id}`} className="flex items-center gap-4 px-4 py-3 text-sm hover:bg-zinc-50">
                  <span className="w-14 font-semibold text-zinc-900" dir="ltr">
                    #{orderNumber(order.id)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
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
      </section>
    </div>
  );
}
