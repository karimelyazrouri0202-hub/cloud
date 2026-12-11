import { getT } from '@/i18n/admin/server';
import { asc, desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/admin/action-form';
import { ConfirmSubmit } from '@/components/admin/buttons';
import { EmptyState, PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input, Select } from '@/components/ui';
import { getDb } from '@/db';
import { admins, blacklist, markets } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName } from '@/lib/countries';
import { formatPhone } from '@/lib/phone';
import { MANAGERS } from '@/lib/roles';
import { getCheckoutSettings } from '@/lib/settings';
import { RETURNS_MAX } from '@/lib/store-settings';
import { formatDateTime } from '@/lib/utils';
import { addBlacklistAction, removeBlacklistAction, saveAutoBlacklistAction } from './actions';
import { storedText } from '@/i18n/admin/stored';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('القائمة السوداء') };
}

export default async function BlacklistPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [rows, marketRows, { afterReturns }] = await Promise.all([
    db
      .select({
        id: blacklist.id,
        phone: blacklist.phone,
        ip: blacklist.ip,
        reason: blacklist.reason,
        createdAt: blacklist.createdAt,
        by: admins.name,
      })
      .from(blacklist)
      .leftJoin(admins, eq(admins.id, blacklist.createdBy))
      .orderBy(desc(blacklist.id))
      .limit(1000),
    db.select({ country: markets.country }).from(markets).orderBy(desc(markets.isDefault), asc(markets.sortOrder)),
    getCheckoutSettings(),
  ]);

  return (
    <>
      <PageHeader
        title={t('القائمة السوداء')}
        description={
          afterReturns > 0
            ? t('الطلبات من هذه الأرقام أو العناوين تُرفض تلقائياً. يُضاف الرقم آلياً بعد {afterReturns} طلبات مرتجعة.', { afterReturns })
            : t('الطلبات من هذه الأرقام أو العناوين تُرفض تلقائياً.')
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {rows.length === 0 ? (
            <EmptyState>{t('القائمة فارغة.')}</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-zinc-100 text-xs text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t('الهاتف أو IP')}</th>
                    <th className="px-4 py-3 text-start font-medium">{t('السبب')}</th>
                    <th className="px-4 py-3 text-start font-medium">{t('أضيف')}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3">
                        {row.phone ? (
                          <Link
                            href={`/admin/orders?q=${encodeURIComponent(row.phone)}`}
                            dir="ltr"
                            className="font-medium hover:underline"
                            title={t('طلبات هذا الرقم')}
                          >
                            {formatPhone(row.phone)}
                          </Link>
                        ) : (
                          <span dir="ltr" className="font-mono text-xs">
                            IP {row.ip}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-zinc-600">{row.reason ? storedText(t, row.reason) : '—'}</td>
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {formatDateTime(row.createdAt, t.locale)}
                        <span className="block">{row.by ?? t('تلقائياً')}</span>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <form action={removeBlacklistAction}>
                          <input type="hidden" name="id" value={row.id} />
                          <ConfirmSubmit message={t('إزالة من القائمة السوداء؟')} variant="ghost" className="text-zinc-500 hover:text-rose-600">
                            {t('إزالة')}
                          </ConfirmSubmit>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="space-y-6 lg:self-start">
          <Panel title={t('إضافة إلى القائمة')}>
            <ActionForm action={addBlacklistAction} className="space-y-4" resetOnSuccess>
              <Field label={t('رقم الهاتف')} htmlFor="bl-phone">
                <Input id="bl-phone" name="phone" dir="ltr" inputMode="tel" placeholder={t('0612345678 أو +33612345678')} />
              </Field>
              {marketRows.length > 1 ? (
                <Field label={t('دولة الرقم (للأرقام المحلية)')} htmlFor="bl-country">
                  <Select id="bl-country" name="country">
                    {marketRows.map((m) => (
                      <option key={m.country} value={m.country}>
                        {countryName(m.country, t.locale)}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <input type="hidden" name="country" value={marketRows[0]?.country ?? storeConfig.defaultCountry} />
              )}
              <Field label={t('عنوان IP (اختياري)')} htmlFor="bl-ip">
                <Input id="bl-ip" name="ip" dir="ltr" placeholder="41.250.10.20" />
              </Field>
              <Field label={t('السبب')} htmlFor="bl-reason">
                <Input id="bl-reason" name="reason" placeholder={t('مثلاً: طلبات وهمية متكررة')} maxLength={200} />
              </Field>
              <SubmitButton className="w-full" pendingText="…">
                {t('إضافة')}
              </SubmitButton>
            </ActionForm>
          </Panel>
          <Panel title={t('الحظر التلقائي')}>
            <ActionForm action={saveAutoBlacklistAction} className="space-y-4">
              <Field
                label={t('بعد كم طلباً مرتجعاً يُحظر الرقم؟')}
                htmlFor="afterReturns"
                hint={t('عندما يرفض الزبون الطرد ويصبح طلبه «مرتجع» هذا العدد من المرات، يُضاف رقمه هنا وحده. 0 = لا حظر تلقائي.')}
              >
                <Input
                  id="afterReturns"
                  name="afterReturns"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={RETURNS_MAX}
                  required
                  defaultValue={afterReturns}
                />
              </Field>
              <SubmitButton className="w-full" variant="outline" pendingText={t('جاري الحفظ…')}>
                {t('حفظ')}
              </SubmitButton>
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
