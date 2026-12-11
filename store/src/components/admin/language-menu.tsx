'use client';

import { Check, Languages } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { setAdminLocaleAction } from '@/app/admin/actions';
import { useT } from '@/i18n/admin/client';
import { adminDir, adminLocaleNames, adminLocales, type AdminLocale } from '@/i18n/admin/config';
import { cn } from '@/lib/utils';

/** One button per language: choosing one shows the page again in it. */
function Choices({ current, onChoose, className }: { current: AdminLocale; onChoose?: () => void; className?: string }) {
  return (
    <div className={className}>
      {adminLocales.map((locale) => (
        <form
          key={locale}
          // The menu closes once the language is saved: closing it on click would remove the form before it is sent.
          action={async (formData) => {
            await setAdminLocaleAction(formData);
            onChoose?.();
          }}
        >
          <input type="hidden" name="locale" value={locale} />
          <button
            type="submit"
            role="menuitemradio"
            aria-checked={locale === current}
            lang={locale}
            dir={adminDir(locale)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm text-zinc-700 hover:bg-zinc-100"
          >
            <span className="flex-1">{adminLocaleNames[locale]}</span>
            {locale === current ? <Check className="size-4 text-brand-700" /> : null}
          </button>
        </form>
      ))}
    </div>
  );
}

/**
 * The language of the panel: a button that opens the four languages. `tone` is the color of the place it sits in
 * (the dark menu of the panel, or a light page). `up`: the list opens above the button (at the bottom of a menu).
 */
export function LanguageMenu({
  tone = 'light',
  compact = false,
  up = false,
}: {
  tone?: 'dark' | 'light';
  compact?: boolean;
  up?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={compact ? t('لغة لوحة التحكم') : undefined}
        className={cn(
          'flex items-center gap-2 rounded-lg text-sm font-medium transition',
          compact ? 'size-9 justify-center' : 'h-9 px-2.5',
          tone === 'dark' ? 'text-zinc-400 hover:bg-white/10 hover:text-white' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
        )}
      >
        <Languages className="size-[18px] shrink-0" />
        <span className={compact ? 'sr-only' : undefined}>{adminLocaleNames[t.locale]}</span>
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={t('لغة لوحة التحكم')}
          className={cn(
            'absolute z-50 w-48 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg',
            up ? 'bottom-full mb-2' : 'top-full mt-2',
            compact ? 'start-0' : 'end-0',
          )}
        >
          <Choices current={t.locale} onChoose={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}

/** The four languages side by side, for the account page. */
export function LanguageChoices() {
  const t = useT();
  return (
    <div role="menu" aria-label={t('لغة لوحة التحكم')}>
      <Choices current={t.locale} className="grid gap-1 sm:grid-cols-2" />
    </div>
  );
}
