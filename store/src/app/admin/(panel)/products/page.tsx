import { getT } from '@/i18n/admin/server';
import { asc, count, eq, sql } from 'drizzle-orm';
import { Eye, EyeOff, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/admin/ui';
import { Badge, buttonClass } from '@/components/ui';
import { getDb } from '@/db';
import { orderItems, orders, products } from '@/db/schema';
import { defaultLocale, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { getProductPageSettings } from '@/lib/settings';
import { formatMoney } from '@/lib/money';
import { MANAGERS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { toggleProductAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('المنتجات') };
}

export default async function ProductsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [rows, sales] = await Promise.all([
    db.select().from(products).orderBy(asc(products.sortOrder), asc(products.id)),
    db
      .select({
        productId: orderItems.productId,
        orders: count(),
        delivered: sql<number>`count(*) filter (where ${orders.status} = 'delivered')`.mapWith(Number),
        returned: sql<number>`count(*) filter (where ${orders.status} = 'returned')`.mapWith(Number),
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .groupBy(orderItems.productId),
  ]);
  const salesBy = new Map(sales.map((s) => [s.productId, s]));
  const base = storeConfig.baseCurrency;
  const { lowStock: lowStockAt } = await getProductPageSettings();

  return (
    <>
      <PageHeader
        title={t('المنتجات')}
        description={t('{length} منتج · الأسعار بعملة {base}، وتُحوَّل تلقائياً لكل دولة', { length: rows.length, base })}
        actions={
          <Link href="/admin/products/new" className={buttonClass('primary')}>
            <Plus className="size-4" />
            {t('منتج جديد')}
          </Link>
        }
      />
      {rows.length === 0 ? (
        <EmptyState>{t('لا توجد منتجات بعد. أضف منتجك الأول لتبدأ استقبال الطلبات.')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-zinc-100 text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t('المنتج')}</th>
                <th className="px-4 py-3 text-start font-medium">{t('السعر')}</th>
                <th className="px-4 py-3 text-start font-medium">{t('المخزون')}</th>
                <th className="px-4 py-3 text-start font-medium">{t('الطلبات')}</th>
                <th className="px-4 py-3 text-start font-medium">{t('نسبة التسليم')}</th>
                <th className="px-4 py-3 text-end font-medium">{t('الظهور')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((product) => {
                const s = salesBy.get(product.id);
                const closed = (s?.delivered ?? 0) + (s?.returned ?? 0);
                const lowStock = product.trackStock && product.stock <= lowStockAt;
                return (
                  <tr key={product.id} className={cn('hover:bg-zinc-50/60', !product.active && 'opacity-60')}>
                    <td className="px-4 py-3">
                      <Link href={`/admin/products/${product.id}`} className="flex items-center gap-3">
                        {product.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={product.images[0]} alt="" className="size-12 rounded-xl object-cover ring-1 ring-zinc-200" />
                        ) : (
                          <span className="size-12 rounded-xl bg-zinc-100" />
                        )}
                        <span className="min-w-0">
                          <span className="block font-semibold text-zinc-900 hover:underline">{tr(product.name, defaultLocale)}</span>
                          <span dir="ltr" className="block text-xs text-zinc-500 rtl:text-right">
                            /p/{product.slug}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className="font-medium">{formatMoney(product.price, base, t.locale)}</span>
                      {product.comparePrice ? (
                        <span className="ms-1.5 text-xs text-zinc-400 line-through">{formatMoney(product.comparePrice, base, t.locale)}</span>
                      ) : null}
                      {product.offers.some((o) => o.qty > 1) ? (
                        <span className="block text-xs text-brand-700">
                          {product.offers.filter((o) => o.qty > 1).length}{' '}{t('عروض كمية')}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {!product.trackStock ? (
                        <span className="text-zinc-400">{t('غير متتبَّع')}</span>
                      ) : product.stock === 0 ? (
                        <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{t('نفدت الكمية')}</Badge>
                      ) : (
                        <span className={cn('tabular-nums', lowStock && 'font-semibold text-amber-700')}>{product.stock}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{s?.orders ?? 0}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {closed > 0 ? (
                        <span title={t('{value} مُسلَّم · {value2} مرتجع', { value: s?.delivered ?? 0, value2: s?.returned ?? 0 })}>
                          {Math.round(((s?.delivered ?? 0) / closed) * 100)}%
                        </span>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <form action={toggleProductAction} className="inline">
                        <input type="hidden" name="id" value={product.id} />
                        <input type="hidden" name="active" value={product.active ? '0' : '1'} />
                        <button
                          type="submit"
                          title={product.active ? t('إخفاء من المتجر') : t('إظهار في المتجر')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                            product.active ? 'text-brand-700 hover:bg-brand-50' : 'text-zinc-500 hover:bg-zinc-100',
                          )}
                        >
                          {product.active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                          {product.active ? t('ظاهر') : t('مخفي')}
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
