'use client';

import { useState } from 'react';
import { useT } from '@/i18n/admin/client';
import { adminFormat } from '@/i18n/admin/format';
import { cn } from '@/lib/utils';

export type DonutSlice = { key: string; label: string; value: number; color: string };

const R = 42;
const STROKE = 13;
const C = 2 * Math.PI * R;

/**
 * A ring of a few parts (3–5) of a whole, like Shopify's «by device» chart: the total in the middle, each part named
 * with its number and share beside it. Pointing at a part (or its name) shows it in the middle.
 */
export function Donut({ slices, totalLabel }: { slices: DonutSlice[]; totalLabel: string }) {
  const t = useT();
  const f = adminFormat(t.locale);
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const shown = slices.filter((slice) => slice.value > 0);
  // A 2px gap of the card's colour between the parts.
  const gap = shown.length > 1 ? 2 : 0;
  let offset = 0;
  const arcs = shown.map((slice) => {
    const length = (slice.value / total) * C;
    const arc = { ...slice, dash: Math.max(0.5, length - gap), offset };
    offset += length;
    return arc;
  });
  const current = shown.find((slice) => slice.key === active);

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative size-36 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx={50} cy={50} r={R} fill="none" strokeWidth={STROKE} className="stroke-zinc-100" />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              cx={50}
              cy={50}
              r={R}
              fill="none"
              stroke={arc.color}
              strokeWidth={arc.key === active ? STROKE + 3 : STROKE}
              strokeDasharray={`${arc.dash} ${C - arc.dash}`}
              strokeDashoffset={-arc.offset}
              className={cn('transition-[stroke-width,opacity]', active && arc.key !== active && 'opacity-40')}
              onPointerEnter={() => setActive(arc.key)}
              onPointerLeave={() => setActive(null)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-lg font-semibold text-zinc-900 tabular-nums">{f.number(current ? current.value : total)}</p>
            <p className="max-w-24 truncate text-[11px] text-zinc-500">{current ? current.label : totalLabel}</p>
          </div>
        </div>
      </div>
      <ul className="min-w-40 flex-1 space-y-2 text-sm">
        {slices.map((slice) => (
          <li
            key={slice.key}
            tabIndex={0}
            onPointerEnter={() => setActive(slice.key)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(slice.key)}
            onBlur={() => setActive(null)}
            className={cn('flex items-center gap-2 rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40', active === slice.key && 'bg-zinc-50')}
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: slice.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-zinc-700">{slice.label}</span>
            <span className="font-medium text-zinc-900 tabular-nums">{f.number(slice.value)}</span>
            <span className="w-12 text-end text-xs text-zinc-500 tabular-nums">{total > 0 ? f.percent(slice.value / total) : '—'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
