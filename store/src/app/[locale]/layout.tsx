import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../globals.css';
import { Footer } from '@/components/shop/footer';
import { Header } from '@/components/shop/header';
import { defaultLocale, fmt, isLocale, localeDir, locales, tr, type Locale } from '@/i18n';
import { storeConfig } from '@/lib/config';
import { plex } from '@/lib/fonts';
import { scheduleRateRefresh } from '@/lib/fx';
import { scheduleDeliveryRetries } from '@/lib/integrations';
import { getActiveMarkets, getStoreText } from '@/lib/markets';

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
    alternates: { languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])) },
    openGraph: { siteName: store, locale },
  };
}

export const viewport: Viewport = { themeColor: '#065f46', width: 'device-width', initialScale: 1 };

export default async function ShopLayout({ children, params }: Params & { children: ReactNode }) {
  const locale = await resolveLocale(params);
  const [markets, { market, content, t }] = await Promise.all([getActiveMarkets(), getStoreText(locale)]);
  // Daily exchange rates: refreshed after the response is sent, at most one check an hour.
  scheduleRateRefresh();
  // Orders that did not reach Google Sheets, COD Services or a webhook: tried again, at most once a minute.
  scheduleDeliveryRetries();
  return (
    <html lang={content} dir={localeDir(locale)} className={plex.variable}>
      <body className="flex min-h-dvh flex-col font-sans">
        <Header locale={locale} t={t} markets={markets} market={market} />
        <main className="flex-1">{children}</main>
        <Footer locale={locale} t={t} />
      </body>
    </html>
  );
}
