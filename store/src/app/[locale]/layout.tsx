import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../globals.css';
import { Footer } from '@/components/shop/footer';
import { Header } from '@/components/shop/header';
import { PreviewGuard } from '@/components/shop/preview-guard';
import { VisitTracker } from '@/components/shop/visit-tracker';
import { defaultLocale, fmt, isLocale, localeDir, tr, trOwn, type Locale } from '@/i18n';
import { plex } from '@/lib/fonts';
import { announcementMessages } from '@/lib/home';
import { scheduleRateRefresh } from '@/lib/fx';
import { scheduleDeliveryRetries } from '@/lib/integrations';
import { getActiveMarkets, getStoreLocales, getStoreText } from '@/lib/markets';
import { brandShades } from '@/lib/product-page';
import { getHomeSettings, getStoreInfo, getStorePreview } from '@/lib/settings';

type Params = { params: Promise<{ locale: string }> };

async function resolveLocale(params: Params['params']): Promise<Locale> {
  const { locale } = await params;
  return isLocale(locale) ? locale : defaultLocale;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const [{ t }, info] = await Promise.all([getStoreText(locale), getStoreInfo()]);
  const store = tr(info.name, locale);
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
    title: { default: fmt(t.meta.title, { store }), template: `%s | ${store}` },
    description: t.meta.description,
    alternates: { languages: Object.fromEntries((await getStoreLocales()).map((l) => [l, `/${l}`])) },
    openGraph: { siteName: store, locale },
    // Pages of the home page editor's preview stay out of search engines.
    ...((await getStorePreview()) ? { robots: { index: false, follow: false } } : {}),
  };
}

/** Color of the phone browser's bar: the dark shade of the store's color. */
export async function generateViewport(): Promise<Viewport> {
  const shades = brandShades((await getStoreInfo()).color);
  return { themeColor: shades?.[800] ?? '#065f46', width: 'device-width', initialScale: 1 };
}

export default async function ShopLayout({ children, params }: Params & { children: ReactNode }) {
  const locale = await resolveLocale(params);
  const [markets, { market, content, t }, home, preview, info] = await Promise.all([
    getActiveMarkets(),
    getStoreText(locale),
    getHomeSettings(),
    getStorePreview(),
    getStoreInfo(),
  ]);
  const { announcement } = home;
  const store = { name: tr(info.name, locale), logo: info.logo, logoOnly: info.logoOnly };
  // The store's color in place of the default green (globals.css). A product page with its own color sets it again.
  const shades = brandShades(info.color);
  // Daily exchange rates: refreshed after the response is sent, at most one check an hour.
  scheduleRateRefresh();
  // Orders that did not reach Google Sheets, COD Services or a webhook: tried again, at most once a minute.
  scheduleDeliveryRetries();
  return (
    <html lang={content} dir={localeDir(locale)} data-scroll-behavior="smooth" className={plex.variable}>
      <body className="flex min-h-dvh flex-col font-sans">
        {shades ? (
          <style>{`:root{${Object.entries(shades)
            .map(([shade, color]) => `--color-brand-${shade}:${color}`)
            .join(';')}}`}</style>
        ) : null}
        <Header
          locale={locale}
          t={t}
          markets={markets}
          market={market}
          announcement={
            announcement.enabled
              ? {
                  messages: announcementMessages(announcement, content, locale, t.announcement),
                  mode: announcement.mode,
                  background: announcement.background,
                  color: announcement.color,
                }
              : null
          }
          store={store}
        />
        <main className="flex-1">{children}</main>
        <Footer
          locale={locale}
          t={t}
          store={{
            ...store,
            about: trOwn(info.about, content) || t.footer.about,
            whatsapp: info.whatsapp,
            phone: info.phone,
            email: info.email,
            social: info.social,
          }}
        />
        {/* The editor's preview is not a visit. */}
        {preview ? <PreviewGuard mode={preview} /> : <VisitTracker country={market.country} />}
      </body>
    </html>
  );
}
