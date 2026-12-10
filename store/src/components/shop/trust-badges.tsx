import { Banknote, Headset, ShieldCheck, Truck } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Messages } from '@/i18n';
import { cn } from '@/lib/utils';

/**
 * Small cards about buying here. `items`: the store's own cards (emoji, title, text) from the home page editor;
 * none = the ready four, translated: cash on delivery, delivery, quality, support.
 */
export function TrustBadges({ t, items = [] }: { t: Messages['trust']; items?: { icon: string; title: string; text: string }[] }) {
  const cards: { icon: ReactNode; title: string; text: string }[] =
    items.length > 0
      ? items.map((item) => ({ ...item, icon: <span className="text-xl leading-none">{item.icon}</span> }))
      : [
          { icon: <Banknote className="size-5" />, ...t.cod },
          { icon: <Truck className="size-5" />, ...t.shipping },
          { icon: <ShieldCheck className="size-5" />, ...t.quality },
          { icon: <Headset className="size-5" />, ...t.support },
        ];
  return (
    <ul
      className={cn(
        'grid gap-3',
        cards.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
        cards.length === 4 ? 'lg:grid-cols-4' : cards.length >= 3 && 'lg:grid-cols-3',
      )}
    >
      {cards.map(({ icon, title, text }, i) => (
        <li key={i} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5 sm:flex-row sm:items-start">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
            {icon}
          </span>
          <span>
            <span className="block font-semibold text-zinc-900">{title}</span>
            {text ? <span className="mt-0.5 block text-sm text-zinc-500">{text}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
