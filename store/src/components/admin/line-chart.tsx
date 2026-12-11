'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useT } from '@/i18n/admin/client';
import { adminFormat } from '@/i18n/admin/format';
import { fromMinor } from '@/lib/money';
import { cn } from '@/lib/utils';

export type TrendFormat = 'number' | 'money' | 'percent';

/** One number that the chart can show, with its value at each point and at the same point of the compared period. */
export type TrendMetric = {
  key: string;
  /** Name in the panel's language. */
  label: string;
  format: TrendFormat;
  values: (number | null)[];
  previous: (number | null)[];
};

export type TrendPoint = { key: string; label: string; previousLabel: string };

/** Smooth curve through the points that never bulges above or below them (monotone cubic, as in Shopify's charts). */
function curve(points: [number, number][]): string {
  const n = points.length;
  if (n === 0) return '';
  const [x0, y0] = points[0];
  if (n === 1) return `M${x0},${y0}`;
  const slopes: number[] = [];
  for (let k = 0; k < n - 1; k++) slopes.push((points[k + 1][1] - points[k][1]) / (points[k + 1][0] - points[k][0]));
  const tangents = points.map((_, k) => {
    if (k === 0) return slopes[0];
    if (k === n - 1) return slopes[n - 2];
    return slopes[k - 1] * slopes[k] <= 0 ? 0 : (slopes[k - 1] + slopes[k]) / 2;
  });
  for (let k = 0; k < n - 1; k++) {
    if (slopes[k] === 0) {
      tangents[k] = 0;
      tangents[k + 1] = 0;
      continue;
    }
    const a = tangents[k] / slopes[k];
    const b = tangents[k + 1] / slopes[k];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      tangents[k] = t * a * slopes[k];
      tangents[k + 1] = t * b * slopes[k];
    }
  }
  let d = `M${x0},${y0}`;
  for (let k = 0; k < n - 1; k++) {
    const [xa, ya] = points[k];
    const [xb, yb] = points[k + 1];
    const h = (xb - xa) / 3;
    d += ` C${xa + h},${ya + tangents[k] * h} ${xb - h},${yb - tangents[k + 1] * h} ${xb},${yb}`;
  }
  return d;
}

/** Curves through the runs of points that have a value (no line across the points without one). */
function curves(points: ([number, number] | null)[]): string {
  const runs: [number, number][][] = [[]];
  for (const point of points) {
    if (point) runs[runs.length - 1].push(point);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  return runs
    .filter((run) => run.length)
    .map((run) => (run.length === 1 ? `M${run[0][0] - 1.5},${run[0][1]} h3` : curve(run)))
    .join(' ');
}

/** Clean steps for the scale: 0 / 5 / 10, 0 / 2.5K / 5K, 0 / 1% / 2%… */
function scaleTicks(max: number, integer: boolean): number[] {
  const rough = max / 3;
  const pow = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? rough;
  if (integer) step = Math.max(1, Math.ceil(step));
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let i = 0; i * step <= top + step / 1e6; i++) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
}

const AXIS = 46;
const PAD = 8;
const TOP = 10;
const BOTTOM = 4;

/**
 * Line chart of a period, with the compared period dashed under it, like Shopify's «over time» charts. Several
 * numbers can share it: tabs above switch between them. Time runs in the reading direction (right to left in
 * Arabic). Pointing at the chart (or the arrow keys) shows the numbers of each point; the data is also a table.
 */
export function TrendChart({
  metrics,
  points,
  currentLabel,
  previousLabel,
  currency,
  height = 240,
}: {
  metrics: TrendMetric[];
  points: TrendPoint[];
  currentLabel: string;
  previousLabel: string;
  currency: string;
  height?: number;
}) {
  const t = useT();
  const f = adminFormat(t.locale);
  const rtl = t.locale === 'ar';
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [chosen, setChosen] = useState(metrics[0]?.key);
  const metric = metrics.find((m) => m.key === chosen) ?? metrics[0];

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  if (!metric) return null;
  const n = points.length;
  const format = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return '—';
    if (metric.format === 'money') return f.money(Math.round(value), currency);
    if (metric.format === 'percent') return f.percent(value, true);
    return f.number(Math.round(value * 100) / 100);
  };
  const axisLabel = (value: number) =>
    metric.format === 'money' ? f.compact(fromMinor(value, currency)) : metric.format === 'percent' ? f.percent(value) : f.compact(value);

  const numbers = [...metric.values, ...metric.previous].filter((v): v is number => v !== null && Number.isFinite(v));
  const highest = Math.max(0, ...numbers);
  const fallback = metric.format === 'percent' ? 0.02 : metric.format === 'money' ? 10 ** 4 : 2;
  const ticks = scaleTicks(highest > 0 ? highest : fallback, metric.format === 'number' && metric.key !== 'aov');
  const top = ticks[ticks.length - 1] || 1;
  // The oldest point is at the start of the reading direction, beside the scale.
  const start = rtl ? width - AXIS : AXIS;
  const end = rtl ? PAD : width - PAD;
  const x = (i: number) => (n > 1 ? start + ((end - start) * i) / (n - 1) : (start + end) / 2);
  const y = (value: number) => TOP + (1 - value / top) * (height - TOP - BOTTOM);
  const line = curves(metric.values.map((v, i) => (v === null || !Number.isFinite(v) ? null : [x(i), y(v)])));
  const before = curves(metric.previous.map((v, i) => (v === null || !Number.isFinite(v) ? null : [x(i), y(v)])));
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(width / 90))));
  const point = active === null ? null : points[active];

  function pointAt(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const step = n > 1 ? (end - start) / (n - 1) : 0;
    const i = step ? Math.round((event.clientX - rect.left - start) / step) : 0;
    setActive(Math.min(n - 1, Math.max(0, i)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const now = active ?? n - 1;
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    const next = { [forward]: now + 1, [back]: now - 1, Home: 0, End: n - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, next)));
  }

  return (
    <figure>
      {metrics.length > 1 ? (
        <div role="tablist" aria-label={t('الرقم المعروض')} className="mb-4 flex flex-wrap gap-1 rounded-lg bg-zinc-100 p-1 text-sm">
          {metrics.map((m) => (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={m.key === metric.key}
              onClick={() => setChosen(m.key)}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition',
                m.key === metric.key ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600 hover:text-zinc-900',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-brand-600" aria-hidden />
          {currentLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-zinc-300" aria-hidden />
          {previousLabel}
        </span>
      </div>
      <div
        ref={box}
        tabIndex={0}
        role="group"
        aria-label={t('منحنى {name}: استعمل الأسهم للتنقل بين النقاط', { name: metric.label })}
        onPointerMove={pointAt}
        onPointerDown={pointAt}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? n - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
        className="relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        style={{ height }}
      >
        {width > AXIS ? (
          <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden>
            {ticks.map((tick) => (
              <line
                key={tick}
                x1={Math.min(start, end)}
                x2={Math.max(start, end)}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? 'stroke-zinc-300' : 'stroke-zinc-100'}
              />
            ))}
            <path d={before} fill="none" strokeWidth={1.75} strokeDasharray="4 4" strokeLinecap="round" className="stroke-zinc-300" />
            <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-brand-600" />
            {point && active !== null ? (
              <g>
                <line x1={x(active)} x2={x(active)} y1={TOP} y2={height - BOTTOM} className="stroke-zinc-300" />
                {metric.previous[active] !== null ? (
                  <circle cx={x(active)} cy={y(metric.previous[active] ?? 0)} r={4} strokeWidth={2} className="fill-white stroke-zinc-400" />
                ) : null}
                {metric.values[active] !== null ? (
                  <circle cx={x(active)} cy={y(metric.values[active] ?? 0)} r={5} strokeWidth={2} className="fill-white stroke-brand-600" />
                ) : null}
              </g>
            ) : null}
          </svg>
        ) : null}
        {width > AXIS
          ? ticks.map((tick) => (
              <span
                key={tick}
                className="pointer-events-none absolute -translate-y-1/2 text-[11px] text-zinc-500 tabular-nums"
                style={{ top: y(tick), [rtl ? 'right' : 'left']: 0, width: AXIS - 8, textAlign: rtl ? 'left' : 'right' }}
                aria-hidden
              >
                {axisLabel(tick)}
              </span>
            ))
          : null}
        {point && active !== null ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-full rounded-lg bg-zinc-900 px-3 py-2 text-xs whitespace-nowrap text-zinc-300 shadow-lg"
            style={{
              left: Math.min(width - 90, Math.max(90, x(active))),
              top: Math.max(0, Math.min(y(metric.values[active] ?? 0), y(metric.previous[active] ?? 0)) - 12),
            }}
          >
            <p className="mb-1 font-medium text-zinc-400">{metric.label}</p>
            <p className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-brand-500" aria-hidden />
              {point.label}
              <span className="ms-auto ps-4 text-sm font-semibold text-white tabular-nums">{format(metric.values[active])}</span>
            </p>
            <p className="mt-1 flex items-center gap-1.5">
              <span className="size-2 rounded-full border border-zinc-400" aria-hidden />
              {point.previousLabel}
              <span className="ms-auto ps-4 font-medium text-zinc-200 tabular-nums">{format(metric.previous[active])}</span>
            </p>
          </div>
        ) : null}
      </div>
      <div className="relative mt-2 h-4" aria-hidden>
        {width > AXIS
          ? points.map((p, i) =>
              (n - 1 - i) % labelEvery === 0 ? (
                <span key={p.key} className="absolute -translate-x-1/2 text-[11px] whitespace-nowrap text-zinc-500" style={{ left: x(i) }}>
                  {p.label}
                </span>
              ) : null,
            )
          : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {point && active !== null
          ? t('{date}: {value}، والفترة المقارنة {previous}', {
              date: point.label,
              value: format(metric.values[active]),
              previous: format(metric.previous[active]),
            })
          : ''}
      </p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-zinc-500 hover:text-zinc-800">{t('عرض البيانات كجدول')}</summary>
        <table className="mt-2 w-full text-xs">
          <caption className="sr-only">{metric.label}</caption>
          <thead className="text-zinc-500">
            <tr>
              <th className="py-1 text-start font-medium">{t('التاريخ')}</th>
              <th className="py-1 text-end font-medium">{currentLabel}</th>
              <th className="py-1 text-end font-medium">{previousLabel}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {points.map((p, i) => (
              <tr key={p.key}>
                <td className="py-1 text-zinc-500">{p.label}</td>
                <td className="py-1 text-end font-medium tabular-nums">{format(metric.values[i])}</td>
                <td className="py-1 text-end text-zinc-500 tabular-nums">{format(metric.previous[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
