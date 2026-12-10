'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { niceTicks } from './charts';

const numberFormat = new Intl.NumberFormat('ar-u-nu-latn');

export type LinePoint = { key: string; label: string; value: number; previous: number; previousLabel: string };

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

const HEIGHT = 240;
/** Room for the numbers of the scale, on the side where the reading starts. */
const AXIS = 40;
const TOP = 10;
const BOTTOM = 4;

/**
 * Line chart of a period, with the period before as a dashed line to compare. Time runs from right to left, as the
 * page reads. Pointing at the chart (or the arrow keys) shows the numbers of each day; the data is also a table.
 */
export function LineChart({
  points,
  valueLabel,
  currentLabel,
  previousLabel,
  tableCaption,
}: {
  points: LinePoint[];
  valueLabel: string;
  currentLabel: string;
  previousLabel: string;
  tableCaption: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const n = points.length;
  const ticks = niceTicks(Math.max(0, ...points.flatMap((p) => [p.value, p.previous])));
  const top = ticks[ticks.length - 1];
  const first = width - AXIS; // the oldest point, on the right
  const last = 6;
  const step = n > 1 ? (first - last) / (n - 1) : 0;
  const x = (i: number) => (n > 1 ? first - i * step : (first + last) / 2);
  const y = (value: number) => TOP + (1 - value / top) * (HEIGHT - TOP - BOTTOM);
  const line = curve(points.map((p, i) => [x(i), y(p.value)]));
  const before = curve(points.map((p, i) => [x(i), y(p.previous)]));
  const area = n > 1 ? `${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z` : '';
  const labelEvery = Math.max(1, Math.ceil(n / 6));
  const point = active === null ? null : points[active];

  function pointAt(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const i = step ? Math.round((first - (event.clientX - rect.left)) / step) : 0;
    setActive(Math.min(n - 1, Math.max(0, i)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const now = active ?? n - 1;
    // Left goes to newer days, as time runs from right to left.
    const next = { ArrowLeft: now + 1, ArrowRight: now - 1, Home: 0, End: n - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, next)));
  }

  return (
    <figure>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-brand-600" aria-hidden />
          {currentLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-zinc-400" aria-hidden />
          {previousLabel}
        </span>
      </div>
      <div
        ref={box}
        tabIndex={0}
        role="group"
        aria-label={`منحنى ${valueLabel}: استعمل الأسهم للتنقل بين النقاط`}
        onPointerMove={pointAt}
        onPointerDown={pointAt}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? n - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
        className="relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        style={{ height: HEIGHT }}
      >
        {width > AXIS ? (
          <svg width={width} height={HEIGHT} className="absolute inset-0 overflow-visible" aria-hidden>
            <defs>
              <linearGradient id="line-chart-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--color-brand-600)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--color-brand-600)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <line key={t} x1={last} x2={first} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-zinc-200' : 'stroke-zinc-100'} />
            ))}
            <path d={area} fill="url(#line-chart-fill)" />
            <path d={before} fill="none" strokeWidth={1.5} strokeDasharray="4 4" className="stroke-zinc-400" />
            <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-brand-600" />
            {point && active !== null ? (
              <g>
                <line x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} className="stroke-zinc-300" />
                <circle cx={x(active)} cy={y(point.previous)} r={3.5} strokeWidth={1.5} className="fill-white stroke-zinc-400" />
                <circle cx={x(active)} cy={y(point.value)} r={4.5} strokeWidth={2} className="fill-white stroke-brand-600" />
              </g>
            ) : null}
          </svg>
        ) : null}
        {width > AXIS
          ? ticks.map((t) => (
              <span
                key={t}
                className="pointer-events-none absolute -translate-y-1/2 text-[11px] text-zinc-400 tabular-nums"
                style={{ top: y(t), right: 0, width: AXIS - 8, textAlign: 'left' }}
                aria-hidden
              >
                {numberFormat.format(t)}
              </span>
            ))
          : null}
        {point && active !== null ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-zinc-900 px-3 py-2 text-xs whitespace-nowrap text-zinc-300 shadow-lg"
            style={{ left: Math.min(width - 80, Math.max(80, x(active))), top: Math.max(0, Math.min(y(point.value), y(point.previous)) - 10) }}
          >
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-brand-500" aria-hidden />
              {point.label}
              <span className="ms-auto ps-3 text-sm font-semibold text-white tabular-nums">{numberFormat.format(point.value)}</span>
            </span>
            <span className="mt-1 flex items-center gap-1.5">
              <span className="size-2 rounded-full border border-zinc-400" aria-hidden />
              {point.previousLabel}
              <span className="ms-auto ps-3 font-medium text-zinc-200 tabular-nums">{numberFormat.format(point.previous)}</span>
            </span>
          </div>
        ) : null}
      </div>
      <div className="relative mt-2 h-4" aria-hidden>
        {width > AXIS
          ? points.map((p, i) =>
              i % labelEvery === 0 ? (
                <span key={p.key} className="absolute -translate-x-1/2 text-[11px] whitespace-nowrap text-zinc-400" style={{ left: x(i) }}>
                  {p.label}
                </span>
              ) : null,
            )
          : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {point ? `${point.label}: ${numberFormat.format(point.value)} ${valueLabel}، والفترة السابقة ${numberFormat.format(point.previous)}` : ''}
      </p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-zinc-500 hover:text-zinc-800">عرض البيانات كجدول</summary>
        <table className="mt-2 w-full text-xs">
          <caption className="sr-only">{tableCaption}</caption>
          <thead className="text-zinc-500">
            <tr>
              <th className="py-1 text-start font-medium">التاريخ</th>
              <th className="py-1 text-end font-medium">{valueLabel}</th>
              <th className="py-1 text-end font-medium">الفترة السابقة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {points.map((p) => (
              <tr key={p.key}>
                <td className="py-1 text-zinc-500">{p.label}</td>
                <td className="py-1 text-end font-medium tabular-nums">{numberFormat.format(p.value)}</td>
                <td className="py-1 text-end text-zinc-500 tabular-nums">{numberFormat.format(p.previous)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
