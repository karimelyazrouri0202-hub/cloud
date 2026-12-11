import Link from 'next/link';
import { Suspense } from 'react';
import type { Market } from '@/db/schema';
import type { Locale, Messages } from '@/i18n';
import { countryName, flag } from '@/lib/countries';
import type { AnnouncementMode } from '@/lib/home';
import { marketLocales } from '@/lib/markets';
import { AnnouncementBar, type BarMessage } from './announcement-bar';
import { LocaleSwitcher, MarketSwitcher } from './switchers';

/** Name and logo of the store in the visitor's language («الإعدادات» → «معلومات المتجر»). */
export type StoreBrand = { name: string; logo: string; logoOnly: boolean };

export function StoreLogo({ store }: { store: StoreBrand }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight text-zinc-900">
      {store.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={store.logo} alt={store.logoOnly ? store.name : ''} className="h-9 w-auto max-w-40 shrink-0 object-contain" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-600 text-base text-white shadow-sm">
          {store.name.charAt(0)}
        </span>
      )}
      {store.logo && store.logoOnly ? null : <span className="truncate">{store.name}</span>}
    </span>
  );
}

export function Header({
  locale,
  t,
  markets,
  market,
  announcement,
  store,
}: {
  locale: Locale;
  t: Messages;
  markets: Market[];
  market: Market;
  /** The bar above the header, set in the home page editor; null = hidden. */
  announcement: { messages: BarMessage[]; mode: AnnouncementMode; background: string; color: string } | null;
  store: StoreBrand;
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
          <Link href={`/${locale}`} aria-label={store.name} className="min-w-0">
            <StoreLogo store={store} />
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
