'use client';

import { useOptimistic, useTransition } from 'react';
import { setReportCurrencyAction } from '@/app/admin/(panel)/analytics/actions';
import { useT } from '@/i18n/admin/client';
import { cn } from '@/lib/utils';

/**
 * The currency of the numbers of the home page and the analytics («عملة التقارير»), e.g. the dollar. Saved for the
 * whole team: the page is shown again in it at once.
 */
export function CurrencySelect({ value, options }: { value: string; options: { value: string; label: string }[] }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(value);
  return (
    <div
      className={cn(
        'flex h-9 items-center gap-2 rounded-lg border bg-white ps-3 pe-1 text-sm shadow-[0_1px_0_rgb(0_0_0/0.04)]',
        value ? 'border-zinc-900' : 'border-zinc-200',
      )}
    >
      <label htmlFor="report-currency" className="text-zinc-500">
        {t('العملة')}
      </label>
      <select
        id="report-currency"
        value={shown}
        aria-busy={pending || undefined}
        title={t('عملة المبالغ في الرئيسية والتحليلات، لكل فريقك. «تلقائية»: عملة الطلبات.')}
        onChange={(event) => {
          const next = event.target.value;
          startTransition(async () => {
            setShown(next);
            await setReportCurrencyAction(next);
          });
        }}
        className={cn(
          'h-7 max-w-56 min-w-0 rounded-md border border-zinc-200 bg-white px-2 text-zinc-900 focus:border-brand-600 focus:outline-none',
          pending && 'opacity-60',
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
