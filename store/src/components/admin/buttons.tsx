'use client';

import { useT } from '@/i18n/admin/client';
import { Check, Copy } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui';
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
  const t = useT();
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
          title={t('نسخ')}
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

/** Code to paste somewhere else: a scrolling preview and a large copy button. */
export function CopyBlock({ value, label }: { value: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200">
      <pre ref={ref} dir="ltr" className="max-h-36 overflow-auto bg-zinc-50 p-3 text-left text-xs leading-relaxed text-zinc-700">
        {value}
      </pre>
      <div className="border-t border-zinc-200 p-2">
        <Button
          variant={copied ? 'soft' : 'primary'}
          size="sm"
          className="w-full"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            } catch {
              // The browser refused: select the code, ready for Ctrl+C.
              if (ref.current) window.getSelection()?.selectAllChildren(ref.current);
            }
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? t('تم النسخ') : label}
        </Button>
      </div>
    </div>
  );
}
