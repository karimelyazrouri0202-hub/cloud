'use client';

import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { SubmitButton } from '@/components/submit-button';
import { cn } from '@/lib/utils';

/** Submit button that asks for confirmation first (for deletions). */
export function ConfirmSubmit({
  message,
  children,
  className,
  variant = 'outline',
  size = 'sm',
  name,
  value,
}: {
  message: string;
  children: ReactNode;
  className?: string;
  variant?: 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  name?: string;
  value?: string;
}) {
  return (
    <SubmitButton
      variant={variant}
      size={size}
      name={name}
      value={value}
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </SubmitButton>
  );
}

/** Read-only text with a copy button, for ad links. */
export function CopyField({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      {label ? <p className="mb-1 text-xs font-medium text-zinc-500">{label}</p> : null}
      <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 ps-3">
        <code dir="ltr" className="min-w-0 flex-1 truncate text-xs text-zinc-700">
          {value}
        </code>
        <button
          type="button"
          title="نسخ"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-xl transition',
            copied ? 'text-brand-700' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900',
          )}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </div>
    </div>
  );
}
