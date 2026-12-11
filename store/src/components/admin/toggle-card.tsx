import type { ReactNode } from 'react';

/** A checkbox (or one choice of a radio group) as a card with a title and a line about it. */
export function ToggleCard({
  name,
  title,
  about,
  defaultChecked,
  type = 'checkbox',
  value,
}: {
  name: string;
  title: ReactNode;
  about: ReactNode;
  defaultChecked: boolean;
  type?: 'checkbox' | 'radio';
  value?: string;
}) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-xl border border-zinc-200 p-3 transition-colors has-checked:border-brand-600 has-checked:bg-brand-50/50">
      <input type={type} name={name} value={value} defaultChecked={defaultChecked} className="mt-0.5 size-4 shrink-0 accent-brand-600" />
      <span>
        <span className="block text-sm font-medium text-zinc-900">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">{about}</span>
      </span>
    </label>
  );
}
