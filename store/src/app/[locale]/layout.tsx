import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../globals.css';
import { Footer } from '@/components/shop/footer';
import { Header } from '@/components/shop/header';
import { PreviewGuard } from '@/components/shop/preview-guard';
import { VisitTracker } from '@/components/shop/visit-tracker';
import { defaultLocale, fmt, isLocale, localeDir, tr, type Locale } from '@/i18n';
import { storeConfig } from '@/lib/config';
import { plex } from '@/lib/fonts';
import { announcementMessages } from '@/lib/home';
import { scheduleRateRefresh } from '@/lib/fx';
import { scheduleDeliveryRetries } from '@/lib/integrations';
import { getActiveMarkets, getStoreLocales, getStoreText } from '@/lib/markets';
import { getHomeSettings, getStorePreview } from '@/lib/settings';

type Params = { params: Promise<{ locale: string }> };

async function resolveLocale(params: Params['params']): Promise<Locale> {
  const { locale } = await params;
  return isLocale(locale) ? locale : defaultLocale;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { t } = await getStoreText(locale);
  const store = tr(storeConfig.name, locale);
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

export const viewport: Viewport = { themeColor: '#065f46', width: 'device-width', initialScale: 1 };

export default async function ShopLayout({ children, params }: Params & { children: ReactNode }) {
  const locale = await resolveLocale(params);
  const [markets, { market, content, t }, home, preview] = await Promise.all([
    getActiveMarkets(),
    getStoreText(locale),
    getHomeSettings(),
    getStorePreview(),
  ]);
  const { announcement } = home;
  // Daily exchange rates: refreshed after the response is sent, at most one check an hour.
  scheduleRateRefresh();
  // Orders that did not reach Google Sheets, COD Services or a webhook: tried again, at most once a minute.
  scheduleDeliveryRetries();
  return (
    <html lang={content} dir={localeDir(locale)} data-scroll-behavior="smooth" className={plex.variable}>
      <body className="flex min-h-dvh flex-col font-sans">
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
        />
        <main className="flex-1">{children}</main>
        <Footer locale={locale} t={t} />
        {/* The editor's preview is not a visit. */}
        {preview ? <PreviewGuard mode={preview} /> : <VisitTracker country={market.country} />}
      </body>
    </html>
  );
}
