'use client';

import { ChevronDown, Globe } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { localeNames, locales, type Locale } from '@/i18n/config';
import { cn } from '@/lib/utils';

const LOCALE_PREFIX = new RegExp(`^/(${locales.join('|')})(?=/|$)`);

function Dropdown({ label, summary, children }: { label: string; summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <details ref={ref} className="group relative">
      <summary
        aria-label={label}
        className="flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
      >
        {summary}
        <ChevronDown className="size-3.5 text-zinc-400 transition group-open:rotate-180" />
      </summary>
      <div className="absolute end-0 z-50 mt-2 max-h-80 min-w-52 overflow-auto rounded-xl border border-zinc-200 bg-white p-1 shadow-xl">
        <div className="px-3 pt-1.5 pb-1 text-xs font-medium text-zinc-500">{label}</div>
        {children}
      </div>
    </details>
  );
}

const itemClass = 'flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100';

/** `options`: the store's languages (those of its active countries). The page's own language is always listed. */
export function LocaleSwitcher({ locale, options, label }: { locale: Locale; options: Locale[]; label: string }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const rest = pathname.replace(LOCALE_PREFIX, '');
  const list = locales.filter((l) => l === locale || options.includes(l));
  if (list.length < 2) return null;
  return (
    <Dropdown
      label={label}
      summary={
        <>
          <Globe className="size-4 text-zinc-500" />
          <span className="hidden sm:inline">{localeNames[locale]}</span>
          <span className="uppercase sm:hidden">{locale}</span>
        </>
      }
    >
      {list.map((l) => (
        <a
          key={l}
          href={`/${l}${rest}${query ? `?${query}` : ''}`}
          hrefLang={l}
          lang={l}
          className={cn(itemClass, l === locale && 'bg-brand-50 font-semibold text-brand-800')}
        >
          {localeNames[l]}
        </a>
      ))}
    </Dropdown>
  );
}

export type MarketOption = { country: string; name: string; currency: string; flag: string };

export function MarketSwitcher({ current, options, label }: { current: string; options: MarketOption[]; label: string }) {
  const pathname = usePathname();
  const search = useSearchParams();
  if (options.length < 2) return null;
  const active = options.find((o) => o.country === current) ?? options[0];
  const hrefFor = (country: string) => {
    const params = new URLSearchParams(search.toString());
    params.set('m', country);
    return `${pathname}?${params.toString()}`;
  };
  return (
    <Dropdown
      label={label}
      summary={
        <>
          <span aria-hidden>{active.flag}</span>
          <span dir="ltr">{active.currency}</span>
        </>
      }
    >
      {options.map((o) => (
        <a
          key={o.country}
          href={hrefFor(o.country)}
          className={cn(itemClass, o.country === current && 'bg-brand-50 font-semibold text-brand-800')}
        >
          <span>
            <span aria-hidden className="me-2">
              {o.flag}
            </span>
            {o.name}
          </span>
          <span dir="ltr" className="text-xs text-zinc-500">
            {o.currency}
          </span>
        </a>
      ))}
    </Dropdown>
  );
}
