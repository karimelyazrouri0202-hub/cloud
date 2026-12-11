import { getT } from '@/i18n/admin/server';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/auth';
import { tr } from '@/i18n/format';
import { storeConfig } from '@/lib/config';
import { getProductPageSettings, getStoreInfo } from '@/lib/settings';
import { MANAGERS } from '@/lib/roles';
import { emptyProduct, loadFormMarkets, loadOtherProducts, optionLocalesFor, textLocalesFor } from '../data';
import { ProductForm } from '../product-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('منتج جديد') };
}

export default async function NewProductPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const [markets, otherProducts, store, productPage] = await Promise.all([
    loadFormMarkets(t),
    loadOtherProducts(),
    getStoreInfo(),
    getProductPageSettings(),
  ]);
  const textLocales = textLocalesFor(markets);
  return (
    <>
      <Link href="/admin/products" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t('المنتجات')}
      </Link>
      <PageHeader title={t('منتج جديد')} description={t('املأ الاسم والسعر والصور. يمكنك إكمال الترجمات والعروض لاحقاً.')} />
      <ProductForm
        initial={emptyProduct}
        markets={markets}
        baseCurrency={storeConfig.baseCurrency}
        textLocales={textLocales}
        optionLocales={optionLocalesFor(textLocales)}
        otherProducts={otherProducts}
        storeDefaults={{ name: tr(store.name, 'ar'), guaranteeDays: productPage.guaranteeDays }}
      />
    </>
  );
}
