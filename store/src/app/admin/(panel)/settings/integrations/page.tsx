import { asc, count, desc, max } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass } from '@/components/ui';
import { getDb } from '@/db';
import { INTEGRATION_KINDS, integrations, orderDeliveries } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { countryName, flag } from '@/lib/countries';
import { KINDS, TRIGGER_LABELS } from '@/lib/integration-kinds';
import { failedDeliveries } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { createIntegrationAction, toggleIntegrationAction } from './actions';
import { IntegrationStatus, KindBadge } from './integration-ui';
import { getT } from '@/i18n/admin/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('ربط الطلبات') };
}

export default async function IntegrationsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [rows, failed, sentRows] = await Promise.all([
    db.select().from(integrations).orderBy(desc(integrations.active), asc(integrations.id)),
    failedDeliveries(),
    db
      .select({ id: orderDeliveries.integrationId, sent: count(orderDeliveries.sentAt), lastSentAt: max(orderDeliveries.sentAt) })
      .from(orderDeliveries)
      .groupBy(orderDeliveries.integrationId),
  ]);
  const stats = new Map(sentRows.map((r) => [r.id, r]));

  return (
    <>
      <PageHeader title={t('ربط الطلبات')} description={t('يرسل المتجر كل طلب تلقائياً إلى جوجل شيت أو COD Services أو أي منصة أخرى.')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {rows.length === 0 ? (
            <EmptyState>{t('لا يوجد أي ربط بعد. اختر أين تريد أن تصل طلباتك.')}</EmptyState>
          ) : (
            <div className="relative overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="border-b border-zinc-100 text-xs text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t('الربط')}</th>
                    <th className="px-4 py-3 text-start font-medium">{t('يُرسل')}</th>
                    <th className="px-4 py-3 text-start font-medium">{t('الحالة')}</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">{t('إجراءات')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((row) => (
                    <tr key={row.id} className={cn('align-top', !row.active && 'text-zinc-400')}>
                      <td className="px-4 py-3">
                        <Link href={`/admin/settings/integrations/${row.id}`} className="group flex flex-col items-start gap-1.5">
                          <KindBadge kind={row.kind} className={cn(!row.active && 'opacity-50')} />
                          {row.name ? <span className="font-semibold group-hover:underline">{row.name}</span> : null}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="block" title={row.countries.map((c) => countryName(c, t.locale)).join(t('، '))}>
                          {row.countries.length === 0
                            ? t('كل الدول')
                            : row.countries.length <= 3
                              ? row.countries.map((c) => `${flag(c)} ${countryName(c, t.locale)}`).join(t('، '))
                              : `${row.countries.slice(0, 6).map(flag).join(' ')}${row.countries.length > 6 ? ` +${row.countries.length - 6}` : ''}`}
                        </span>
                        <span className="mt-1 block text-zinc-500">{t(TRIGGER_LABELS[row.sendOn])}</span>
                      </td>
                      <td className="px-4 py-3">
                        <IntegrationStatus
                          integration={row}
                          sent={stats.get(row.id)?.sent ?? 0}
                          lastSentAt={stats.get(row.id)?.lastSentAt ?? null}
                          failed={failed.get(row.id) ?? 0}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Link href={`/admin/settings/integrations/${row.id}`} className={buttonClass(row.url ? 'ghost' : 'primary', 'sm')}>
                            {row.url ? t('فتح') : t('إكمال الربط')}
                          </Link>
                          {row.url ? (
                            <form action={toggleIntegrationAction}>
                              <input type="hidden" name="id" value={row.id} />
                              <SubmitButton variant={row.active ? 'outline' : 'soft'} size="sm" className="min-w-16">
                                {row.active ? t('إيقاف') : t('تفعيل')}
                              </SubmitButton>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-zinc-500">
            <li>{t('تُرسل الطلبات التي تصل بعد الربط. لإرسال طلب قديم، افتح صفحته واضغط «إرسال».')}</li>
            <li>{t('إذا لم يصل طلب، يعيد المتجر المحاولة وحده خلال يوم، ويظهر العدد بالأحمر في القائمة.')}</li>
            <li>{t('إعادة المحاولة لا تكرر الطلب في ملف جوجل شيت.')}</li>
          </ul>
        </div>

        <Panel title={t('إضافة ربط')} className="lg:self-start" bodyClassName="space-y-3">
          {INTEGRATION_KINDS.map((kind) => (
            <form key={kind} action={createIntegrationAction} className="rounded-xl border border-zinc-200 p-3.5">
              <input type="hidden" name="kind" value={kind} />
              <div className="flex items-center justify-between gap-3">
                <KindBadge kind={kind} />
                <SubmitButton variant="soft" size="sm" aria-label={t('ربط {label}', { label: t(KINDS[kind].label) })}>
                  <Plus className="size-4" />
                  {t('ربط')}
                </SubmitButton>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-600">{t(KINDS[kind].description)}</p>
            </form>
          ))}
        </Panel>
      </div>
    </>
  );
}
