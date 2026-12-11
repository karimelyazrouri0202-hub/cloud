import { ArrowDownRight, ArrowUpRight, ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { adminFormat, changeOf } from '@/i18n/admin/format';
import { getT } from '@/i18n/admin/server';
import { cn } from '@/lib/utils';

/* Pieces of the analytics pages, in the look of Shopify's: white cards, a dotted title that explains the number,
   the change against the compared period, thin bars and small curves. */

/** A title underlined with dots: pointing at it (or focusing it) shows what the number means. */
export function Definition({ text, children }: { text?: string; children: ReactNode }) {
  if (!text) return <>{children}</>;
  return (
    <span
      tabIndex={0}
      className="group/def relative cursor-help underline decoration-zinc-300 decoration-dotted underline-offset-4 outline-none focus-visible:decoration-zinc-500"
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute start-0 top-full z-30 mt-2 hidden w-64 rounded-lg bg-zinc-900 px-3 py-2 text-xs leading-relaxed font-normal text-zinc-100 shadow-lg group-hover/def:block group-focus/def:block"
      >
        {text}
      </span>
    </span>
  );
}

/** Change against the compared period: an arrow and the percentage, green when it is good news, red when not. */
export async function Change({
  current,
  previous,
  lowerIsBetter = false,
  className,
}: {
  current: number | null;
  previous: number | null;
  /** Fewer is better (returns, cancellations, costs). */
  lowerIsBetter?: boolean;
  className?: string;
}) {
  const t = await getT();
  const change = changeOf(current, previous);
  if (change === null || Math.abs(change) < 0.0005) {
    return (
      <span className={cn('text-xs text-zinc-400', className)} title={t('لا توجد بيانات للمقارنة')}>
        —
      </span>
    );
  }
  const up = change > 0;
  const good = lowerIsBetter ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-medium tabular-nums', good ? 'text-emerald-700' : 'text-rose-700', className)}>
      <Icon className="size-3.5 shrink-0 rtl:-scale-x-100" aria-hidden />
      <span className="sr-only">{up ? t('ارتفاع') : t('انخفاض')}</span>
      <span dir="ltr">{adminFormat(t.locale).percent(Math.abs(change))}</span>
    </span>
  );
}

/** A white card with its title, and a link at the end of the title (usually to the full report). */
export function Card({
  title,
  definition,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: ReactNode;
  definition?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]', className)}>
      <header className="flex items-start justify-between gap-3 px-4 pt-4">
        <h2 className="text-sm font-semibold text-zinc-900">
          <Definition text={definition}>{title}</Definition>
        </h2>
        {action}
      </header>
      <div className={cn('flex-1 p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

/** «View report» at the end of a card's title. */
export async function ReportLink({ href }: { href: string }) {
  const t = await getT();
  return (
    <Link href={href} className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-zinc-500 hover:text-zinc-900">
      {t('عرض التقرير')}
      <ChevronLeft className="size-3.5 ltr:rotate-180" aria-hidden />
    </Link>
  );
}

/** Text of a card without numbers for the period. */
export async function NoData({ children }: { children?: ReactNode }) {
  const t = await getT();
  return <p className="grid min-h-28 place-items-center text-center text-sm text-zinc-400">{children ?? t('لا توجد بيانات لهذه الفترة')}</p>;
}

/**
 * A small curve of a number over the period, the compared period dashed under it. Time runs in the reading
 * direction: right to left in Arabic.
 */
export function Sparkline({
  values,
  previous,
  className,
}: {
  values: (number | null)[];
  previous?: (number | null)[];
  className?: string;
}) {
  const numbers = [...values, ...(previous ?? [])].filter((v): v is number => v !== null && Number.isFinite(v));
  const max = Math.max(0, ...numbers);
  const min = Math.min(0, ...numbers);
  const width = 100;
  const height = 32;
  const x = (i: number, n: number) => (n > 1 ? (i / (n - 1)) * width : width / 2);
  const y = (v: number) => height - 2 - ((v - min) / (max - min || 1)) * (height - 4);
  const path = (list: (number | null)[]) => {
    let d = '';
    let drawing = false;
    list.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        drawing = false;
        return;
      }
      d += `${drawing ? 'L' : 'M'}${x(i, list.length).toFixed(2)},${y(v).toFixed(2)} `;
      drawing = true;
    });
    return d;
  };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={cn('h-8 w-full rtl:-scale-x-100', className)} aria-hidden>
      <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="stroke-zinc-100" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {previous ? (
        <path d={path(previous)} fill="none" className="stroke-zinc-300" strokeWidth={1.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      ) : null}
      <path
        d={path(values)}
        fill="none"
        className="stroke-brand-600"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export type MetricItem = {
  label: string;
  definition?: string;
  value: ReactNode;
  current: number | null;
  previous: number | null;
  /** Fewer is better (returns, cancellations, costs). */
  lowerIsBetter?: boolean;
  spark?: { values: (number | null)[]; previous: (number | null)[] };
  /** The report of this number. */
  href?: string;
};

/** Name (with what it means), value, change and curve of one number. */
async function MetricBody({ label, definition, value, current, previous, lowerIsBetter, spark, href }: MetricItem) {
  return (
    <>
      <h2 className="text-sm font-medium text-zinc-600">
        <Definition text={definition}>{label}</Definition>
      </h2>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {href ? (
          <Link href={href} className="text-2xl font-semibold tracking-tight whitespace-nowrap text-zinc-900 tabular-nums hover:underline">
            {value}
          </Link>
        ) : (
          <p className="text-2xl font-semibold tracking-tight whitespace-nowrap text-zinc-900 tabular-nums">{value}</p>
        )}
        <Change current={current} previous={previous} lowerIsBetter={lowerIsBetter} />
      </div>
      {spark ? <Sparkline values={spark.values} previous={spark.previous} className="mt-3" /> : null}
    </>
  );
}

/** A number of the top row of the analytics, in its own card. */
export async function MetricCard(props: MetricItem) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white p-4 shadow-[0_1px_0_rgb(0_0_0/0.04)]">
      <MetricBody {...props} />
    </section>
  );
}

/** Several numbers side by side in one card, as on Shopify's home page. */
export async function MetricStrip({ items, footer }: { items: MetricItem[]; footer?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]">
      <div className="grid gap-px bg-zinc-100 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="min-w-0 bg-white p-4">
            <MetricBody {...item} />
          </div>
        ))}
      </div>
      {footer ? <div className="border-t border-zinc-100 px-4 py-2.5">{footer}</div> : null}
    </section>
  );
}

/** A number without comparison (the live view, the customers): `live` adds a beating green dot. */
export function StatCard({
  label,
  definition,
  value,
  live,
}: {
  label: string;
  definition?: string;
  value: ReactNode;
  live?: boolean;
}) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[0_1px_0_rgb(0_0_0/0.04)]">
      <h2 className="flex items-center gap-2 text-sm font-medium text-zinc-600">
        {live ? (
          <span className="relative flex size-2" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
        ) : null}
        <Definition text={definition}>{label}</Definition>
      </h2>
      <p className="mt-1.5 text-3xl font-semibold tracking-tight text-zinc-900 tabular-nums">{value}</p>
    </section>
  );
}

export type BarRow = {
  key: string;
  name: ReactNode;
  value: number;
  /** The same number in the compared period: a thin grey bar under the bar, and the change. */
  previous?: number;
  figure: ReactNode;
  /** A second line under the name (orders, share…). */
  note?: ReactNode;
  href?: string;
  lowerIsBetter?: boolean;
};

/** Rows of a list, each with a bar for its share of the largest one, and the compared period in thin grey. */
export async function CompareBars({ rows, compare = true }: { rows: BarRow[]; compare?: boolean }) {
  const max = Math.max(0, ...rows.flatMap((row) => [row.value, compare ? (row.previous ?? 0) : 0]));
  const width = (value: number) => `${max > 0 ? Math.max(value > 0 ? 1.5 : 0, (value / max) * 100) : 0}%`;
  return (
    <ul className="space-y-3.5">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-zinc-700">
              {row.href ? (
                <Link href={row.href} className="hover:text-zinc-950 hover:underline">
                  {row.name}
                </Link>
              ) : (
                row.name
              )}
              {row.note ? <span className="ms-1.5 inline-block text-xs text-zinc-400">{row.note}</span> : null}
            </span>
            <span className="flex shrink-0 items-baseline gap-2">
              <span className="font-medium text-zinc-900 tabular-nums">{row.figure}</span>
              {compare && row.previous !== undefined ? (
                <Change current={row.value} previous={row.previous} lowerIsBetter={row.lowerIsBetter} className="min-w-12 justify-end" />
              ) : null}
            </span>
          </div>
          <div className="mt-1.5 space-y-[3px]" aria-hidden>
            <div className="h-2 rounded-full bg-zinc-100">
              <div className="h-2 rounded-full bg-brand-600" style={{ width: width(row.value) }} />
            </div>
            {compare && row.previous !== undefined ? (
              <div className="h-1 rounded-full" style={{ width: width(row.previous) }}>
                <div className="h-1 rounded-full bg-zinc-300" />
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export type BreakdownRow = {
  label: string;
  definition?: string;
  value: ReactNode;
  current: number;
  previous: number;
  /** Subtracted lines are shown with a minus, totals in bold over a line. */
  kind?: 'plus' | 'minus' | 'total';
  lowerIsBetter?: boolean;
  href?: string;
};

/** Lines of an amount from the first to the last: the orders, what is taken away, and what is left. */
export async function Breakdown({ rows }: { rows: BreakdownRow[] }) {
  return (
    <dl className="text-sm">
      {rows.map((row) => (
        <div
          key={row.label}
          className={cn(
            'flex items-center justify-between gap-3 py-2.5',
            row.kind === 'total' ? 'border-t border-zinc-200 font-semibold text-zinc-900' : 'text-zinc-600',
          )}
        >
          <dt className="min-w-0">
            {row.href ? (
              <Link href={row.href} className="text-brand-700 hover:underline">
                <Definition text={row.definition}>{row.label}</Definition>
              </Link>
            ) : (
              <Definition text={row.definition}>{row.label}</Definition>
            )}
          </dt>
          <dd className="flex shrink-0 items-center gap-3 tabular-nums">
            <span className={cn(row.kind === 'total' ? 'text-zinc-900' : 'text-zinc-800')}>{row.value}</span>
            <Change current={row.current} previous={row.previous} lowerIsBetter={row.lowerIsBetter} className="min-w-14 justify-end" />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type FunnelStep = { label: string; value: number; previous: number };

/**
 * Steps from the visitors to the delivered orders, like Shopify's conversion funnel: each step as a column, its
 * share of the first step, and between the steps the share that went on.
 */
export async function Funnel({ steps }: { steps: FunnelStep[] }) {
  const t = await getT();
  const f = adminFormat(t.locale);
  const first = steps[0]?.value ?? 0;
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((step, i) => {
        const share = first > 0 ? step.value / first : 0;
        const fromBefore = i > 0 && steps[i - 1].value > 0 ? step.value / steps[i - 1].value : null;
        return (
          <li key={step.label} className="flex min-w-0 flex-col">
            <p className="line-clamp-2 min-h-8 text-xs leading-4 font-medium text-zinc-600" title={step.label}>
              {step.label}
            </p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-base font-semibold text-zinc-900 tabular-nums">{f.number(step.value)}</span>
              <Change current={step.value} previous={step.previous} />
            </p>
            <div className="relative mt-2 h-32 overflow-hidden rounded-md bg-zinc-50" aria-hidden>
              {/* Never taller than its box, whatever the numbers. */}
              <div
                className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-brand-600"
                style={{ height: `${Math.min(100, Math.max(step.value > 0 ? 2 : 0, share * 100))}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-zinc-500 tabular-nums">
              {i === 0 ? '100%' : first > 0 ? f.percent(share, share < 0.1) : '—'}
            </p>
            {fromBefore !== null ? (
              <p className="text-[11px] text-zinc-400 tabular-nums" title={t('من الخطوة السابقة')}>
                {t('{rate} من السابقة', { rate: f.percent(fromBefore, fromBefore < 0.1) })}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
