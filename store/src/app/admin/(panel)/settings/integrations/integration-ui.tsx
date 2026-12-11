import { getT } from '@/i18n/admin/server';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui';
import type { Integration, IntegrationKind, OrderDelivery } from '@/db/schema';
import { KINDS } from '@/lib/integration-kinds';
import { cn, timeAgo } from '@/lib/utils';
import type { T } from '@/i18n/admin/translate';

/** "Google Sheets", "COD Services", "Webhook" in its color. */
export function KindBadge({ kind, className }: { kind: IntegrationKind; className?: string }) {
  return (
    <span
      dir="ltr"
      className={cn('inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-bold whitespace-nowrap', KINDS[kind].badge, className)}
    >
      {KINDS[kind].short}
    </span>
  );
}

export function integrationName(t: T, integration: Pick<Integration, 'kind' | 'name'>): string {
  return integration.name ?? t(KINDS[integration.kind].label);
}

/** Whether one order arrived. `waiting`: it is not sent yet on purpose (the thank-you page offer). */
export async function DeliveryBadge({ delivery, waiting = false }: { delivery: Pick<OrderDelivery, 'sentAt' | 'error'>; waiting?: boolean }) {
  const t = await getT();
  if (delivery.sentAt) {
    return <Badge className="bg-emerald-50 text-emerald-800 ring-emerald-600/20">{t('وصل {sentAt}', { sentAt: timeAgo(delivery.sentAt, t.locale) })}</Badge>;
  }
  if (delivery.error) return <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{t('لم يصل')}</Badge>;
  if (waiting) return <Badge className="bg-zinc-100 text-zinc-700 ring-zinc-500/20">{t('ينتظر')}</Badge>;
  return <Badge className="bg-sky-50 text-sky-800 ring-sky-600/20">{t('جاري الإرسال')}</Badge>;
}

/** State of the whole integration, with the number of orders it received or missed. */
export async function IntegrationStatus({
  integration,
  sent,
  lastSentAt,
  failed,
}: {
  integration: Pick<Integration, 'url' | 'active'>;
  sent: number;
  lastSentAt: Date | null;
  failed: number;
}) {
  const t = await getT();
  return (
    <span className="flex flex-col items-start gap-1">
      {!integration.url ? (
        <Badge className="bg-amber-50 text-amber-900 ring-amber-600/20">{t('غير مكتمل')}</Badge>
      ) : !integration.active ? (
        <Badge className="bg-zinc-100 text-zinc-500 ring-zinc-500/20">{t('موقوف')}</Badge>
      ) : failed > 0 ? (
        <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{t('طلبات لم تصل: {failed}', { failed })}</Badge>
      ) : (
        <Badge className="bg-emerald-50 text-emerald-800 ring-emerald-600/20">{t('يعمل')}</Badge>
      )}
      <span className="text-xs text-zinc-500">
        {!integration.url
          ? t('أكمل خطوات الربط')
          : lastSentAt
            ? t('الطلبات التي وصلت: {sent} · آخرها {lastSentAt}', { sent, lastSentAt: timeAgo(lastSentAt, t.locale) })
            : t('لم يصل أي طلب بعد')}
      </span>
    </span>
  );
}

/** A label of another site's menus, in the direction of its own language. */
export function Ui({ children }: { children: ReactNode }) {
  return (
    <span dir="auto" className="inline-block rounded bg-zinc-100 px-1.5 text-xs leading-5 font-medium text-zinc-800">
      {children}
    </span>
  );
}

/**
 * The same labels in English and French, for a Google account in those languages. Only under the Arabic panel: in
 * French, English or Spanish the steps already name Google's labels in that language.
 */
export async function EnFr({ children }: { children: string }) {
  const t = await getT();
  if (t.locale !== 'ar') return null;
  return (
    <span dir="ltr" className="block text-end text-xs text-zinc-500">
      {children}
    </span>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="space-y-6">{children}</ol>;
}

export function Step({ n, title, children }: { n: number; title: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1 space-y-2 pt-0.5">
        <p className="font-semibold text-zinc-900">{title}</p>
        {children ? <div className="space-y-2 text-sm leading-relaxed text-zinc-600">{children}</div> : null}
      </div>
    </li>
  );
}
