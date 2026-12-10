import { ArrowDown, ArrowUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const numberFormat = new Intl.NumberFormat('ar-u-nu-latn');

/** Clean axis ticks for counts: 0 / 5 / 10, 0 / 10 / 20 / 30… */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1, 2];
  const rough = max / 3;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, Math.ceil([1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? rough));
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return ticks;
}

/**
 * Single-series column chart (orders per day/hour). Columns are capped at 24px with a 4px rounded top,
 * every column shows its value on hover or keyboard focus, and the same data is available as a table.
 */
export function ColumnChart({
  points,
  valueLabel,
  tableCaption,
}: {
  points: { key: string; label: string; value: number }[];
  valueLabel: string;
  tableCaption: string;
}) {
  const ticks = niceTicks(Math.max(0, ...points.map((p) => p.value)));
  const top = ticks[ticks.length - 1];
  const labelEvery = Math.ceil(points.length / 7);
  return (
    <figure>
      <div className="relative h-56">
        <div className="absolute inset-y-0 start-0 w-8" aria-hidden>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute end-2 translate-y-1/2 text-[11px] text-zinc-400 tabular-nums"
              style={{ bottom: `${(t / top) * 100}%` }}
            >
              {numberFormat.format(t)}
            </span>
          ))}
        </div>
        <div className="absolute inset-y-0 end-0 start-8" aria-hidden>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-zinc-100" style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
        </div>
        <div className="absolute inset-y-0 end-0 start-8 flex items-end gap-0.5">
          {points.map((p) => {
            const height = (p.value / top) * 100;
            return (
              <div
                key={p.key}
                tabIndex={0}
                aria-label={`${p.label}: ${p.value} ${valueLabel}`}
                className="group relative flex h-full flex-1 items-end justify-center rounded outline-none focus-visible:bg-zinc-50"
              >
                {p.value > 0 ? (
                  <div
                    className="w-full max-w-6 rounded-t bg-brand-600 transition-colors group-hover:bg-brand-700 group-focus-visible:bg-brand-700"
                    style={{ height: `${height}%` }}
                  />
                ) : null}
                <div
                  role="tooltip"
                  className="pointer-events-none absolute left-1/2 z-10 hidden -translate-x-1/2 -translate-y-2 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-center whitespace-nowrap shadow-lg group-hover:block group-focus-visible:block"
                  style={{ bottom: `${height}%` }}
                >
                  <span className="block text-sm font-semibold text-white">
                    {numberFormat.format(p.value)} {valueLabel}
                  </span>
                  <span className="block text-[11px] text-zinc-300">{p.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="ms-8 mt-2 flex gap-0.5" aria-hidden>
        {points.map((p, i) => (
          <span key={p.key} className="flex-1 truncate text-center text-[11px] text-zinc-400">
            {i % labelEvery === 0 ? p.label : ''}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-zinc-500 hover:text-zinc-800">عرض البيانات كجدول</summary>
        <table className="mt-2 w-full text-xs">
          <caption className="sr-only">{tableCaption}</caption>
          <tbody className="divide-y divide-zinc-100">
            {points.map((p) => (
              <tr key={p.key}>
                <td className="py-1 text-zinc-500">{p.label}</td>
                <td className="py-1 text-end font-medium tabular-nums">{numberFormat.format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** A list of rows, each with a name, an aligned bar (share of the largest/total) and a figure. */
export function MeterList({
  rows,
}: {
  rows: { key: string; name: ReactNode; value: number; max: number; figure: ReactNode }[];
}) {
  // One grid for all rows: names as wide as the longest one (at most 9rem) and figures aligned, so the bars get
  // the rest of the width.
  return (
    <ul className="grid grid-cols-[fit-content(9rem)_1fr_auto] items-center gap-x-3 gap-y-3.5">
      {rows.map((row) => (
        <li key={row.key} className="col-span-3 grid grid-cols-subgrid items-center text-sm">
          <span className="truncate">{row.name}</span>
          <span className="h-2 overflow-hidden rounded-full bg-brand-100" aria-hidden>
            <span
              className="block h-full rounded-full bg-brand-600"
              style={{ width: `${row.max > 0 ? (row.value / row.max) * 100 : 0}%` }}
            />
          </span>
          <span className="text-end font-medium text-zinc-900 tabular-nums">{row.figure}</span>
        </li>
      ))}
    </ul>
  );
}

export function StatTile({
  label,
  value,
  delta,
  hint,
  plain = false,
}: {
  label: string;
  value: ReactNode;
  /** Change vs the previous period; `good` says whether this direction is good news. */
  delta?: { text: string; up: boolean; good: boolean } | null;
  hint?: string;
  /** Without its card, inside a panel. */
  plain?: boolean;
}) {
  return (
    <div className={plain ? undefined : 'rounded-2xl border border-zinc-200 bg-white p-5'}>
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900">{value}</p>
      {delta ? (
        <p className={cn('mt-1.5 flex items-center gap-1 text-xs font-medium', delta.good ? 'text-emerald-700' : 'text-rose-700')}>
          {delta.up ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
          <span dir="ltr">{delta.text}</span>
          <span className="font-normal text-zinc-400">عن الفترة السابقة</span>
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-zinc-400">{hint}</p>
      ) : null}
    </div>
  );
}
