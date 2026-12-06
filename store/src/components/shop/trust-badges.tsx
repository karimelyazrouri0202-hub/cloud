import { Banknote, Headset, ShieldCheck, Truck } from 'lucide-react';
import type { Messages } from '@/i18n';
import { cn } from '@/lib/utils';

export function TrustBadges({ t, compact = false }: { t: Messages['trust']; compact?: boolean }) {
  const items = [
    { icon: Banknote, ...t.cod },
    { icon: Truck, ...t.shipping },
    { icon: ShieldCheck, ...t.quality },
    { icon: Headset, ...t.support },
  ];
  return (
    <ul className={cn('grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
      {items.map(({ icon: Icon, title, text }) => (
        <li
          key={title}
          className={cn(
            'flex gap-3 rounded-2xl border border-zinc-200 bg-white',
            compact ? 'items-center p-3' : 'flex-col p-5 sm:flex-row sm:items-start',
          )}
        >
          <span className={cn('grid shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700', compact ? 'size-9' : 'size-11')}>
            <Icon className={compact ? 'size-4.5' : 'size-5'} />
          </span>
          <span>
            <span className={cn('block font-semibold text-zinc-900', compact && 'text-sm')}>{title}</span>
            {compact ? null : <span className="mt-0.5 block text-sm text-zinc-500">{text}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
