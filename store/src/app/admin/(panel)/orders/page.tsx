import { count, desc } from 'drizzle-orm';
import { Download, PhoneOff, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@/components/admin/status-badge';
import { EmptyState, PageHeader } from '@/components/admin/ui';
import { Badge, buttonClass, Input } from '@/components/ui';
import { getDb } from '@/db';
import { ORDER_STATUSES, orders, type OrderStatus } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { flag } from '@/lib/countries';
import { formatMoney } from '@/lib/money';
import {
  blacklistedPhones,
  customerStats,
  itemsForOrders,
  orderSearchCondition,
  statusCondition,
  whereAll,
} from '@/lib/order-queries';
import { formatPhone } from '@/lib/phone';
import { STATUS_META } from '@/lib/status';
import { cn, orderNumber, timeAgo } from '@/lib/utils';
import { getT } from '@/i18n/admin/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الطلبات') };
}

const PAGE_SIZE = 25;

type Search = { status?: string; q?: string; page?: string };

function buildHref(params: { status?: string | null; q?: string; page?: number }) {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.q) sp.set('q', params.q);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const query = sp.toString();
  return `/admin/orders${query ? `?${query}` : ''}`;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const t = await getT();
  await requireAdmin();
  const sp = await searchParams;
  const status = ORDER_STATUSES.includes(sp.status as OrderStatus) ? (sp.status as OrderStatus) : null;
  const q = (sp.q ?? '').slice(0, 100);
  const page = Math.max(1, Number(sp.page) || 1);
  const db = await getDb();
  const search = orderSearchCondition(q);

  const counts = await db.select({ status: orders.status, n: count() }).from(orders).where(search).groupBy(orders.status);
  const countOf = new Map(counts.map((c) => [c.status, c.n]));
  const totalCount = counts.reduce((sum, c) => sum + c.n, 0);

  const rows = await db
    .select({
      id: orders.id,
      status: orders.status,
      customerName: orders.customerName,
      phone: orders.phone,
      country: orders.country,
      cityName: orders.cityName,
      total: orders.total,
      currency: orders.currency,
      callAttempts: orders.callAttempts,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(whereAll(search, statusCondition(status)))
    .orderBy(desc(orders.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  const hasNext = rows.length > PAGE_SIZE;
  const list = rows.slice(0, PAGE_SIZE);
  const phones = [...new Set(list.map((o) => o.phone))];
  const [items, stats, blocked] = await Promise.all([
    itemsForOrders(list.map((o) => o.id)),
    customerStats(phones),
    blacklistedPhones(phones),
  ]);

  const exportQuery = new URLSearchParams();
  if (status) exportQuery.set('status', status);
  if (q) exportQuery.set('q', q);

  return (
    <>
      <PageHeader
        title={t('الطلبات')}
        description={t('اتصل بالزبون، أكّد الطلب، ثم تابع الشحن حتى التسليم')}
        actions={
          <a href={`/admin/orders/export?${exportQuery.toString()}`} className={buttonClass('outline', 'md')}>
            <Download className="size-4" />
            {t('تصدير CSV')}
          </a>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form className="relative w-full sm:w-80" action="/admin/orders">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <Input name="q" defaultValue={q} placeholder={t('رقم الطلب، الهاتف أو الاسم')} className="h-10 ps-9" />
        </form>
        {q ? (
          <Link href={buildHref({ status })} className="text-sm text-zinc-500 hover:text-zinc-800">
            {t('مسح البحث')}
          </Link>
        ) : null}
      </div>

      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {[null, ...ORDER_STATUSES].map((s) => {
          const active = s === status;
          const n = s ? (countOf.get(s) ?? 0) : totalCount;
          return (
            <Link
              key={s ?? 'all'}
              href={buildHref({ status: s, q })}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-sm font-medium transition',
                active ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50',
              )}
            >
              {s ? <span className={cn('size-2 rounded-full', STATUS_META[s].dot)} /> : null}
              {s ? t(STATUS_META[s].label) : t('الكل')}
              <span className={cn('text-xs tabular-nums', active ? 'text-zinc-300' : 'text-zinc-400')}>{n}</span>
            </Link>
          );
        })}
      </div>

      {list.length === 0 ? (
        <EmptyState>{q || status ? t('لا توجد طلبات مطابقة.') : t('لا توجد طلبات بعد.')}</EmptyState>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="hidden grid-cols-[5.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.5fr)_7rem_8rem] gap-4 border-b border-zinc-100 bg-zinc-50/60 px-4 py-2.5 text-xs font-medium text-zinc-500 md:grid">
            <span>{t('الطلب')}</span>
            <span>{t('الزبون')}</span>
            <span>{t('المدينة')}</span>
            <span>{t('المنتج')}</span>
            <span className="text-end">{t('المبلغ')}</span>
            <span>{t('الحالة')}</span>
          </div>
          <ul className="divide-y divide-zinc-100">
            {list.map((o) => {
              const s = stats.get(o.phone);
              const orderItemsList = items.get(o.id) ?? [];
              return (
                <li key={o.id}>
                  <Link
                    href={`/admin/orders/${o.id}`}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-sm transition hover:bg-zinc-50 md:grid-cols-[5.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.5fr)_7rem_8rem]"
                  >
                    <span className="flex items-baseline gap-2 md:block">
                      <span className="font-semibold text-zinc-900" dir="ltr">
                        #{orderNumber(o.id)}
                      </span>
                      <span className="block text-xs text-zinc-400">{timeAgo(o.createdAt, t.locale)}</span>
                    </span>
                    <span className="order-last col-span-2 min-w-0 md:order-none md:col-span-1">
                      <span className="block truncate font-medium text-zinc-900">{o.customerName}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span dir="ltr" className="text-xs text-zinc-500">
                          {formatPhone(o.phone, 'national')}
                        </span>
                        {blocked.has(o.phone) ? <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{t('محظور')}</Badge> : null}
                        {s && s.returned > 0 ? (
                          <Badge className="bg-amber-50 text-amber-800 ring-amber-600/20">{t('مرتجع {returned}', { returned: s.returned })}</Badge>
                        ) : null}
                        {s && s.delivered > 0 ? (
                          <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20">{t('مُسلَّم {delivered}', { delivered: s.delivered })}</Badge>
                        ) : null}
                      </span>
                    </span>
                    <span className="hidden truncate text-zinc-600 md:block">
                      <span className="me-1.5" aria-hidden>
                        {flag(o.country)}
                      </span>
                      {o.cityName}
                    </span>
                    <span className="hidden min-w-0 text-zinc-600 md:block">
                      {orderItemsList.map((item, i) => (
                        <span key={i} className="block truncate">
                          <span className="font-medium text-zinc-900">{item.quantity}×</span> {item.productName}
                          {item.variant ? <span className="text-zinc-400"> · {item.variant}</span> : null}
                        </span>
                      ))}
                    </span>
                    <span className="hidden text-end font-semibold tabular-nums md:block">{formatMoney(o.total, o.currency, t.locale)}</span>
                    <span className="flex items-center gap-2 justify-self-end md:justify-self-start">
                      <StatusBadge status={o.status} />
                      {o.callAttempts > 0 ? (
                        <span className="flex items-center gap-0.5 text-xs text-zinc-400" title={t('محاولات اتصال بدون رد')}>
                          <PhoneOff className="size-3.5" />
                          {o.callAttempts}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {page > 1 || hasNext ? (
        <div className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={buildHref({ status, q, page: page - 1 })} className={buttonClass('outline', 'sm')}>
              {t('السابق')}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-zinc-500">{t('صفحة {page}', { page })}</span>
          {hasNext ? (
            <Link href={buildHref({ status, q, page: page + 1 })} className={buttonClass('outline', 'sm')}>
              {t('التالي')}
            </Link>
          ) : (
            <span />
          )}
        </div>
      ) : null}
    </>
  );
}
