import { and, count, eq } from 'drizzle-orm';
import { ArrowRight, ExternalLink, Trash } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfirmSubmit, CopyField } from '@/components/admin/buttons';
import { PageHeader, Panel } from '@/components/admin/ui';
import { Alert, buttonClass } from '@/components/ui';
import { getDb } from '@/db';
import { markets, orderItems, orders, productPrices, products } from '@/db/schema';
import { defaultLocale, localeNames, locales, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName } from '@/lib/countries';
import { getSiteOrigin } from '@/lib/request';
import { MANAGERS } from '@/lib/roles';
import { deleteProductAction } from '../actions';
import { loadFormMarkets, toFormValues } from '../data';
import { ProductForm } from '../product-form';

export const metadata: Metadata = { title: 'تعديل المنتج' };

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  await requireAdmin(MANAGERS);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!product) notFound();

  const [overrides, marketList, activeMarkets, [ordered], [delivered], origin, { created }] = await Promise.all([
    db.select().from(productPrices).where(eq(productPrices.productId, id)),
    loadFormMarkets(),
    db.select({ country: markets.country }).from(markets).where(eq(markets.active, true)),
    db.select({ n: count() }).from(orderItems).where(eq(orderItems.productId, id)),
    db
      .select({ n: count() })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orderItems.productId, id), eq(orders.status, 'delivered'))),
    getSiteOrigin(),
    searchParams,
  ]);
  const name = tr(product.name, defaultLocale);

  return (
    <>
      <Link href="/admin/products" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4" />
        المنتجات
      </Link>
      <PageHeader
        title={name}
        description={`${ordered.n} طلب · ${delivered.n} مُسلَّم${product.active ? '' : ' · مخفي من المتجر'}`}
        actions={
          <a href={`/${defaultLocale}/p/${product.slug}`} target="_blank" rel="noopener" className={buttonClass('outline')}>
            <ExternalLink className="size-4" />
            عرض في المتجر
          </a>
        }
      />
      {created ? (
        <Alert tone="success" className="mb-6">
          تم إنشاء المنتج. انسخ رابط الإعلان من الأسفل واستعمله في حملاتك.
        </Alert>
      ) : null}

      <ProductForm initial={toFormValues(product, overrides, marketList)} markets={marketList} baseCurrency={storeConfig.baseCurrency} />

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="روابط الإعلانات" className="lg:col-span-2">
          <p className="mb-4 text-sm text-zinc-500">
            كل رابط يفتح صفحة المنتج بلغة الإعلان وعملة الدولة. أضف في آخره{' '}
            <code dir="ltr" className="rounded bg-zinc-100 px-1 text-xs">
              {'&utm_source=facebook&utm_campaign=…'}
            </code>{' '}
            لتعرف مصدر كل طلب.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {activeMarkets.flatMap((m) =>
              locales.map((locale) => (
                <CopyField
                  key={`${m.country}-${locale}`}
                  label={`${countryName(m.country)} · ${localeNames[locale]}`}
                  value={`${origin}/${locale}/p/${product.slug}?m=${m.country}`}
                />
              )),
            )}
          </div>
        </Panel>
        <Panel title="حذف المنتج">
          <p className="mb-4 text-sm text-zinc-500">
            الطلبات السابقة تحتفظ باسم المنتج. إذا أردت فقط إيقافه مؤقتاً، أزل علامة «ظاهر في المتجر» بدل الحذف.
          </p>
          <form action={deleteProductAction}>
            <input type="hidden" name="id" value={product.id} />
            <ConfirmSubmit message={`حذف «${name}» نهائياً؟ لا يمكن التراجع.`} className="text-rose-700">
              <Trash className="size-4" />
              حذف المنتج نهائياً
            </ConfirmSubmit>
          </form>
        </Panel>
      </div>
    </>
  );
}
