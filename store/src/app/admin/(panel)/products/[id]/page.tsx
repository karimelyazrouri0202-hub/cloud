import { and, asc, count, desc, eq } from 'drizzle-orm';
import { ArrowRight, ExternalLink, Trash } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfirmSubmit, CopyField } from '@/components/admin/buttons';
import { PageHeader, Panel } from '@/components/admin/ui';
import { Alert, buttonClass } from '@/components/ui';
import { getDb } from '@/db';
import { markets, orderItems, orders, productCosts, productMarkets, productPrices, products } from '@/db/schema';
import { defaultLocale, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { getProductPageSettings, getStoreInfo } from '@/lib/settings';
import { countryName, flag, languageLabel } from '@/lib/countries';
import { getSiteOrigin } from '@/lib/request';
import { MANAGERS } from '@/lib/roles';
import { deleteProductAction } from '../actions';
import { loadFormMarkets, loadOtherProducts, optionLocalesFor, textLocalesFor, toFormValues } from '../data';
import { ProductForm } from '../product-form';
import { getT } from '@/i18n/admin/server';
import { ORDERS_COUNT } from '@/i18n/admin/format';
import { marketLanguage } from '@/i18n/admin/names';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('تعديل المنتج') };
}

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!product) notFound();

  const [overrides, costs, hiddenRows, marketList, activeMarkets, [ordered], [delivered], origin, { created }, otherProducts, store, productPage] = await Promise.all([
    db.select().from(productPrices).where(eq(productPrices.productId, id)),
    db.select().from(productCosts).where(eq(productCosts.productId, id)),
    db
      .select({ marketId: productMarkets.marketId })
      .from(productMarkets)
      .where(and(eq(productMarkets.productId, id), eq(productMarkets.hidden, true))),
    loadFormMarkets(t),
    db
      .select({ country: markets.country, language: markets.language, dialect: markets.dialect })
      .from(markets)
      .where(eq(markets.active, true))
      .orderBy(desc(markets.isDefault), asc(markets.sortOrder), asc(markets.id)),
    db.select({ n: count() }).from(orderItems).where(eq(orderItems.productId, id)),
    db
      .select({ n: count() })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orderItems.productId, id), eq(orders.status, 'delivered'))),
    getSiteOrigin(),
    searchParams,
    loadOtherProducts(id),
    getStoreInfo(),
    getProductPageSettings(),
  ]);
  const name = tr(product.name, defaultLocale);
  const textLocales = textLocalesFor(marketList, product);
  const optionLocales = optionLocalesFor(textLocales);

  return (
    <>
      <Link href="/admin/products" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t('المنتجات')}
      </Link>
      <PageHeader
        title={name}
        description={[t(ORDERS_COUNT, { n: ordered.n }), t('{n} مُسلَّم', { n: delivered.n }), product.active ? '' : t('مخفي من المتجر')].filter(Boolean).join(' · ')}
        actions={
          <a href={`/${defaultLocale}/p/${product.slug}`} target="_blank" rel="noopener" className={buttonClass('outline')}>
            <ExternalLink className="size-4" />
            {t('عرض في المتجر')}
          </a>
        }
      />
      {created ? (
        <Alert tone="success" className="mb-6">
          {t('تم إنشاء المنتج. انسخ رابط الإعلان من الأسفل واستعمله في حملاتك.')}
        </Alert>
      ) : null}

      <ProductForm
        initial={toFormValues(product, overrides, costs, hiddenRows.map((row) => row.marketId), marketList, optionLocales)}
        markets={marketList}
        baseCurrency={storeConfig.baseCurrency}
        textLocales={textLocales}
        optionLocales={optionLocales}
        otherProducts={otherProducts}
        storeDefaults={{ name: tr(store.name, 'ar'), guaranteeDays: productPage.guaranteeDays }}
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title={t('روابط الإعلانات')} className="lg:col-span-2">
          <p className="mb-4 text-sm text-zinc-500">
            {t('رابط لكل دولة مفعّلة: يفتح صفحة المنتج بلغتها ولهجتها وعملتها. أضف في آخره')}{' '}
            <code dir="ltr" className="rounded bg-zinc-100 px-1 text-xs">
              {'&utm_source=facebook&utm_campaign=…'}
            </code>{' '}{t('لتعرف مصدر كل طلب. لإعلان بلغة أخرى غيّر')}{' '}
            <code dir="ltr" className="rounded bg-zinc-100 px-1 text-xs">
              /ar/
            </code>{' '}{t('في الرابط، مثلاً إلى')}{' '}
            <code dir="ltr" className="rounded bg-zinc-100 px-1 text-xs">
              /fr/
            </code>
            .
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {activeMarkets.map((m) => (
              <CopyField
                key={m.country}
                label={`${flag(m.country)} ${countryName(m.country, t.locale)} · ${marketLanguage(t, m.language, m.dialect)}`}
                value={`${origin}/${m.language}/p/${product.slug}?m=${m.country}`}
              />
            ))}
          </div>
        </Panel>
        <Panel title={t('حذف المنتج')}>
          <p className="mb-4 text-sm text-zinc-500">
            {t('الطلبات السابقة تحتفظ باسم المنتج. إذا أردت فقط إيقافه مؤقتاً، أزل علامة «ظاهر في المتجر» بدل الحذف.')}
          </p>
          <form action={deleteProductAction}>
            <input type="hidden" name="id" value={product.id} />
            <ConfirmSubmit message={t('حذف «{name}» نهائياً؟ لا يمكن التراجع.', { name })} className="text-rose-700">
              <Trash className="size-4" />
              {t('حذف المنتج نهائياً')}
            </ConfirmSubmit>
          </form>
        </Panel>
      </div>
    </>
  );
}
