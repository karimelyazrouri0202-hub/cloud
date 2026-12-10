import { asc, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { getDb } from '@/db';
import { products, settings, type ContentLocale, type Market } from '@/db/schema';
import { getMessages, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName, flag, languageLabel } from '@/lib/countries';
import { fullHome, type HomeSettings } from '@/lib/home';
import { getActiveMarkets } from '@/lib/markets';
import { MANAGERS } from '@/lib/roles';
import { HOME_DRAFT_KEY, HOME_KEY } from '@/lib/settings';
import { HomeEditor } from './home-editor';
import { TAB_ORDER } from './labels';
import type { HomeProduct, ReadyTexts } from './types';

export const metadata: Metadata = { title: 'الصفحة الرئيسية' };

/** Language tabs: Arabic, English and French, those of the active countries, and any language already written in. */
function textLocales(markets: Market[], home: HomeSettings): ContentLocale[] {
  const used = new Set<string>(['ar', 'en', 'fr']);
  for (const market of markets) {
    used.add(market.language);
    if (market.dialect) used.add(market.dialect);
  }
  JSON.stringify(home, (key: string, value: unknown) => {
    if (typeof value === 'string' && value.trim() && (TAB_ORDER as string[]).includes(key)) used.add(key);
    return value;
  });
  return TAB_ORDER.filter((code) => used.has(code));
}

export default async function HomeSettingsPage() {
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [saved, rows, markets] = await Promise.all([
    db.select().from(settings).where(inArray(settings.key, [HOME_KEY, HOME_DRAFT_KEY])),
    db.select().from(products).orderBy(asc(products.sortOrder), asc(products.id)),
    getActiveMarkets(),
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
    .map((m) => ({ country: m.country, locale: m.language, label: `${flag(m.country)} ${countryName(m.country)} · ${languageLabel(m.language, m.dialect)}` }));

  const t = getMessages('ar');
  const ready: ReadyTexts = {
    announcement: t.announcement,
    badge: t.hero.badge,
    title: t.hero.title,
    subtitle: t.hero.subtitle,
    cta: t.hero.cta,
    products: t.home.products,
    productsSubtitle: t.home.productsSubtitle,
    trust: [
      { icon: '💵', ...t.trust.cod },
      { icon: '🚚', ...t.trust.shipping },
      { icon: '🛡️', ...t.trust.quality },
      { icon: '🎧', ...t.trust.support },
    ],
    features: t.page.featuresTitle,
    reviews: t.page.reviews,
    faq: t.product.faq,
    videos: t.page.videos,
    steps: t.page.stepsTitle,
    countdown: t.page.countdown,
    ctaTitle: t.page.ctaTitle,
    ctaText: t.page.ctaText,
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
      whatsapp={storeConfig.contact.whatsapp}
    />
  );
}
