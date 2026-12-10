import Link from 'next/link';
import { Suspense } from 'react';
import type { Market } from '@/db/schema';
import type { Locale, Messages } from '@/i18n';
import { tr } from '@/i18n/format';
import { storeConfig } from '@/lib/config';
import { countryName, flag } from '@/lib/countries';
import type { AnnouncementMode } from '@/lib/home';
import { marketLocales } from '@/lib/markets';
import { AnnouncementBar, type BarMessage } from './announcement-bar';
import { LocaleSwitcher, MarketSwitcher } from './switchers';

export function StoreLogo({ locale }: { locale: Locale }) {
  const name = tr(storeConfig.name, locale);
  return (
    <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-zinc-900">
      <span className="grid size-9 place-items-center rounded-xl bg-brand-600 text-base text-white shadow-sm">
        {name.charAt(0)}
      </span>
      {name}
    </span>
  );
}

export function Header({
  locale,
  t,
  markets,
  market,
  announcement,
}: {
  locale: Locale;
  t: Messages;
  markets: Market[];
  market: Market;
  /** The bar above the header, set in the home page editor; null = hidden. */
  announcement: { messages: BarMessage[]; mode: AnnouncementMode; background: string; color: string } | null;
}) {
  const options = markets.map((m) => ({
    country: m.country,
    name: countryName(m.country, locale),
    currency: m.currency,
    flag: flag(m.country),
  }));
  return (
    <>
      {announcement ? <AnnouncementBar {...announcement} /> : null}
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <Link href={`/${locale}`} aria-label={tr(storeConfig.name, locale)}>
            <StoreLogo locale={locale} />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-zinc-600 md:flex">
            <Link href={`/${locale}`} className="hover:text-zinc-900">
              {t.nav.home}
            </Link>
            <Link href={`/${locale}#products`} className="hover:text-zinc-900">
              {t.nav.products}
            </Link>
            <a href="#contact" className="hover:text-zinc-900">
              {t.nav.contact}
            </a>
          </nav>
          <div className="flex items-center gap-1.5">
            <Suspense fallback={null}>
              <MarketSwitcher current={market.country} options={options} label={t.switcher.country} />
            </Suspense>
            <Suspense fallback={null}>
              <LocaleSwitcher locale={locale} options={marketLocales(markets)} label={t.switcher.language} />
            </Suspense>
          </div>
        </div>
      </header>
    </>
  );
}
