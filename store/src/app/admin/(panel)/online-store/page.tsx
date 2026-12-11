import { asc, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { getDb } from '@/db';
import { products, settings } from '@/db/schema';
import { getMessages, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { countryName, flag, languageLabel } from '@/lib/countries';
import { fullHome } from '@/lib/home';
import { getActiveMarkets } from '@/lib/markets';
import { MANAGERS } from '@/lib/roles';
import { getStoreInfo, HOME_DRAFT_KEY, HOME_KEY } from '@/lib/settings';
import { textLocales } from '../settings/text-locales';
import { HomeEditor } from './home-editor';
import type { HomeProduct, ReadyTexts } from './types';
import { getT } from '@/i18n/admin/server';
import { marketLanguage } from '@/i18n/admin/names';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الصفحة الرئيسية') };
}

export default async function HomeSettingsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [saved, rows, markets, store] = await Promise.all([
    db.select().from(settings).where(inArray(settings.key, [HOME_KEY, HOME_DRAFT_KEY])),
    db.select().from(products).orderBy(asc(products.sortOrder), asc(products.id)),
    getActiveMarkets(),
    getStoreInfo(),
  ]);
  // The editor goes on from the changes of the last visit, saved as a draft that customers do not see.
  const published = fullHome(saved.find((row) => row.key === HOME_KEY)?.value);
  const draft = saved.find((row) => row.key === HOME_DRAFT_KEY);
  const home = draft ? fullHome(draft.value) : published;

  const productList: HomeProduct[] = rows.map((product) => ({
    id: product.id,
    slug: product.slug,
    name: tr(product.name, 'ar'),
    image: product.images[0] ?? '',
    active: product.active,
    price: product.price,
    hasSku: !!product.sku,
    soldOut: product.trackStock && product.stock <= 0,
  }));
  // The default country first: the preview opens on it.
  const previewMarkets = [...markets]
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    .map((m) => ({ country: m.country, locale: m.language, label: `${flag(m.country)} ${countryName(m.country, t.locale)} · ${marketLanguage(t, m.language, m.dialect)}` }));

  const shop = getMessages('ar');
  const ready: ReadyTexts = {
    announcement: shop.announcement,
    badge: shop.hero.badge,
    title: shop.hero.title,
    subtitle: shop.hero.subtitle,
    cta: shop.hero.cta,
    products: shop.home.products,
    productsSubtitle: shop.home.productsSubtitle,
    trust: [
      { icon: '💵', ...shop.trust.cod },
      { icon: '🚚', ...shop.trust.shipping },
      { icon: '🛡️', ...shop.trust.quality },
      { icon: '🎧', ...shop.trust.support },
    ],
    features: shop.page.featuresTitle,
    reviews: shop.page.reviews,
    faq: shop.product.faq,
    videos: shop.page.videos,
    steps: shop.page.stepsTitle,
    countdown: shop.page.countdown,
    ctaTitle: shop.page.ctaTitle,
    ctaText: shop.page.ctaText,
  };

  return (
    <HomeEditor
      initial={home}
      published={published}
      fromDraft={!!draft}
      languages={textLocales(markets, home)}
      products={productList}
      markets={previewMarkets}
      ready={ready}
      whatsapp={store.whatsapp}
    />
  );
}
