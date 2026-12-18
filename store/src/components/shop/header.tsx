import Link from 'next/link';
import type { Locale, Messages } from '@/i18n';
import type { AnnouncementMode } from '@/lib/home';
import { cn } from '@/lib/utils';
import { AnnouncementBar, type BarMessage } from './announcement-bar';

/** Name and logo of the store in the visitor's language («الإعدادات» → «معلومات المتجر»). */
export type StoreBrand = { name: string; logo: string; logoOnly: boolean; logoCentered: boolean };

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

/**
 * The store's header: logo and links, without a country or language menu. Each customer arrives from the ad link
 * already in their language and currency (the link's ?m=XX, or their country), so a menu would only let them change
 * the country of their order by mistake.
 */
export function Header({
  locale,
  t,
  announcement,
  store,
}: {
  locale: Locale;
  t: Messages;
  /** The bar above the header, set in the home page editor; null = hidden. */
  announcement: { messages: BarMessage[]; mode: AnnouncementMode; background: string; color: string } | null;
  store: StoreBrand;
}) {
  return (
    <>
      {announcement ? <AnnouncementBar {...announcement} /> : null}
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div
          className={cn(
            'container-page flex h-16 items-center gap-3 md:grid md:grid-cols-[1fr_auto_1fr]',
            store.logoCentered && 'justify-center',
          )}
        >
          <Link href={`/${locale}`} aria-label={store.name} className="min-w-0 md:justify-self-start">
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
        </div>
      </header>
    </>
  );
}
