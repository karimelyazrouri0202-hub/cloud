'use client';

import { useT } from '@/i18n/admin/client';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ActionForm } from '@/components/admin/action-form';
import { SubmitButton } from '@/components/submit-button';
import { cn } from '@/lib/utils';
import { bulkAddMarketsAction } from './actions';

export type BulkCountry = { code: string; name: string; flag: string; currency: string; language: string; taken: boolean };
export type BulkRegion = { key: string; label: string; countries: BulkCountry[] };

/**
 * Add the countries of a region at once (Arab countries, Africa, Asia), each with its usual currency,
 * today's exchange rate and its language or Arabic dialect. Any country can be unticked first.
 */
export function BulkAddForm({ regions }: { regions: BulkRegion[] }) {
  const t = useT();
  const [regionKey, setRegionKey] = useState(regions[0]?.key ?? '');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const region = regions.find((r) => r.key === regionKey) ?? regions[0];
  if (!region) return null;

  // Countries added since they were ticked (after a successful submit) drop out by themselves.
  const taken = new Set(regions.flatMap((r) => r.countries.filter((c) => c.taken).map((c) => c.code)));
  const chosen = [...selected].filter((code) => !taken.has(code));
  const free = region.countries.filter((c) => !c.taken);
  const allOn = free.length > 0 && free.every((c) => selected.has(c.code));

  function toggle(code: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });
  }

  function toggleRegion(on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of free) {
        if (on) next.add(c.code);
        else next.delete(c.code);
      }
      return next;
    });
  }

  return (
    <ActionForm action={bulkAddMarketsAction} className="space-y-4">
      {chosen.map((code) => (
        <input key={code} type="hidden" name="country" value={code} />
      ))}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('المنطقة')}>
        {regions.map((r) => {
          const left = r.countries.filter((c) => !c.taken).length;
          return (
            <button
              key={r.key}
              type="button"
              aria-pressed={r.key === region.key}
              onClick={() => setRegionKey(r.key)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm font-medium transition-colors',
                r.key === region.key ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50',
              )}
            >
              {r.label} <span className="tabular-nums text-zinc-500">({left})</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={allOn}
            disabled={free.length === 0}
            onChange={(e) => toggleRegion(e.target.checked)}
            className="size-4 accent-brand-600"
          />
          {t('تحديد كل {label}', { label: region.label })}
        </label>
        <span className="text-xs text-zinc-500 tabular-nums">
          {t('{length} غير مضافة من {length2}', { length: free.length, length2: region.countries.length })}
        </span>
      </div>

      <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
        {region.countries.map((c) => (
          <li key={c.code}>
            <label
              className={cn(
                'flex items-center gap-2.5 px-3 py-2 text-sm',
                c.taken ? 'cursor-default text-zinc-400' : 'cursor-pointer hover:bg-zinc-50',
              )}
            >
              {c.taken ? (
                <Check className="size-4 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <input
                  type="checkbox"
                  checked={selected.has(c.code)}
                  onChange={(e) => toggle(c.code, e.target.checked)}
                  className="size-4 shrink-0 accent-brand-600"
                />
              )}
              <span aria-hidden>{c.flag}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
              <span className="shrink-0 text-xs text-zinc-500">{c.taken ? t('مضافة') : `${c.currency} · ${c.language}`}</span>
            </label>
          </li>
        ))}
      </ul>

      <div className="space-y-2.5">
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" name="autoRate" className="mt-0.5 size-4 accent-brand-600" />
          <span>
            {t('تحديث سعر الصرف كل يوم (اختياري)')}
            <span className="block text-xs text-zinc-500">
              {t('غير ضروري إذا كتبت سعر كل منتج بعملة كل دولة. سعر الصرف يُستعمل فقط للمنتجات التي ليس لها سعر بعملة الدولة.')}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" name="activate" className="mt-0.5 size-4 accent-brand-600" />
          <span>
            {t('تفعيل الدول فوراً')}
            <span className="block text-xs text-zinc-500">
              {t('بدون تفعيل تبقى موقوفة ولا تظهر للزبائن، ثم تفعّل فقط الدول التي توصل إليها.')}
            </span>
          </span>
        </label>
      </div>

      <SubmitButton className="w-full" disabled={chosen.length === 0} pendingText={t('جاري الإضافة…')}>
        {t('إضافة الدول المحددة ({length})', { length: chosen.length })}
      </SubmitButton>
    </ActionForm>
  );
}
