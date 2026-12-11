'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { cn } from '@/lib/utils';

/**
 * One choice of a report page (a country, a product…): the page is shown again for the new choice at once. The other
 * choices of the page (`query`, e.g. its period) stay in the link, so it can be saved or shared.
 */
export function FilterSelect({
  id,
  label,
  name,
  value,
  options,
  path,
  query,
}: {
  id: string;
  label: string;
  /** Name of the choice in the link (`?country=SA`). */
  name: string;
  /** The chosen option, '' for all. */
  value: string;
  options: { value: string; label: string }[];
  path: string;
  query: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(value);
  return (
    <div
      className={cn(
        'flex h-9 items-center gap-2 rounded-lg border bg-white ps-3 pe-1 text-sm shadow-[0_1px_0_rgb(0_0_0/0.04)]',
        value ? 'border-zinc-900' : 'border-zinc-200',
      )}
    >
      <label htmlFor={id} className="text-zinc-500">
        {label}
      </label>
      <select
        id={id}
        value={shown}
        aria-busy={pending || undefined}
        onChange={(event) => {
          const next = event.target.value;
          const params = new URLSearchParams(query);
          if (next) params.set(name, next);
          else params.delete(name);
          const search = params.toString();
          startTransition(() => {
            setShown(next);
            router.push(search ? `${path}?${search}` : path, { scroll: false });
          });
        }}
        className={cn(
          'h-7 max-w-60 min-w-0 rounded-md border border-zinc-200 bg-white px-2 text-zinc-900 focus:border-brand-600 focus:outline-none',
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
