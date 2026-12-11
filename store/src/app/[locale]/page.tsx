import { HomeSections } from '@/components/shop/home-sections';
import { Pixels } from '@/components/shop/pixels';
import { notFound } from 'next/navigation';
import { isLocale, tr } from '@/i18n';
import { getStorefrontProducts } from '@/lib/catalog';
import { getStoreText } from '@/lib/markets';
import { pagePixels } from '@/lib/pixels';
import { getHomeSettings, getProductPageSettings, getStoreInfo, getStorePreview } from '@/lib/settings';

/** The home page, made of the sections chosen in the admin panel («الصفحة الرئيسية»). */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound(); // a file address such as /robots.txt: not a store page
  const locale = raw;
  // `content` is the text variant: the URL language, or the country's Arabic dialect on /ar.
  const [{ market, content, t }, home, preview, store, productPage] = await Promise.all([
    getStoreText(locale),
    getHomeSettings(),
    getStorePreview(),
    getStoreInfo(),
    getProductPageSettings(),
  ]);
  // The editor's preview sends no pixel events: the admin's visits are not customers'.
  const [items, pixels] = await Promise.all([getStorefrontProducts(market), preview ? [] : pagePixels(market.country)]);

  return (
    <>
      {pixels.length > 0 ? <Pixels pixels={pixels} /> : null}
      <HomeSections
        home={home}
        locale={locale}
        content={content}
        t={t}
        items={items}
        preview={preview !== null}
        storeName={tr(store.name, locale)}
        guaranteeDays={productPage.guaranteeDays}
      />
    </>
  );
}
