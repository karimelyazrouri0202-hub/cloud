import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/admin/action-form';
import { ToggleCard } from '@/components/admin/toggle-card';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import { getCheckoutSettings } from '@/lib/settings';
import { DUPLICATE_MAX_HOURS } from '@/lib/store-settings';
import { saveCheckoutAction } from './actions';
import { getT } from '@/i18n/admin/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('استمارة الطلب') };
}

export default async function CheckoutSettingsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const settings = await getCheckoutSettings();
  return (
    <>
      <PageHeader
        title={t('استمارة الطلب')}
        description={t('الاستمارة في صفحة كل منتج: الاسم والهاتف والمدينة والعنوان، يدفع بعدها الزبون عند الاستلام.')}
      />
      <ActionForm action={saveCheckoutAction} className="max-w-3xl space-y-6">
        <Panel title={t('المدينة')}>
          <fieldset className="space-y-2">
            <legend className="sr-only">{t('كيف يكتب الزبون مدينته')}</legend>
            <ToggleCard
              type="radio"
              name="cityInput"
              value="typed"
              defaultChecked={settings.cityInput === 'typed'}
              title={t('يكتبها الزبون')}
              about={t('خانة يكتب فيها الزبون مدينته، بدون قائمة. رسوم التوصيل واحدة لكل دولة، تكتبها في صفحة الدولة.')}
            />
            <ToggleCard
              type="radio"
              name="cityInput"
              value="list"
              defaultChecked={settings.cityInput === 'list'}
              title={t('يختارها من قائمة المدن')}
              about={t('قائمة مدن كل دولة، برسوم توصيل لكل مدينة. في دولة ليس لها قائمة يكتب الزبون مدينته.')}
            />
          </fieldset>
          <p className="mt-3 text-xs text-zinc-500">
            {t('المدن ورسوم التوصيل في')}{' '}
            <Link href="/admin/settings/markets" className="font-medium text-brand-700 hover:underline">
              {t('الأسواق والشحن')}
            </Link>
            .
          </p>
        </Panel>

        <Panel title={t('خانات الاستمارة')}>
          <p className="mb-3 text-sm text-zinc-500">{t('الاسم والهاتف والمدينة والعنوان مطلوبة دائماً، ليصل الطلب إلى الزبون.')}</p>
          <ToggleCard
            name="notes"
            defaultChecked={settings.notes}
            title={t('خانة الملاحظات')}
            about={t('خانة اختيارية يكتب فيها الزبون ملاحظة للتأكيد أو التوصيل، مثل وقت مناسب للاتصال.')}
          />
        </Panel>

        <Panel title={t('الطلبات المكررة')}>
          <Field
            label={t('نفس الرقم ونفس المنتج خلال (ساعات)')}
            htmlFor="duplicateHours"
            hint={t('إذا أرسل الزبون نفس الطلب مرة أخرى خلال هذه المدة، يبقى طلبه الأول فقط وتُسجَّل الإعادة في سجله. 0 = يُقبل كل طلب.')}
            className="sm:max-w-xs"
          >
            <Input
              id="duplicateHours"
              name="duplicateHours"
              type="number"
              inputMode="numeric"
              min={0}
              max={DUPLICATE_MAX_HOURS}
              required
              defaultValue={settings.duplicateHours}
            />
          </Field>
          <p className="mt-3 text-xs text-zinc-500">
            {t('الحظر التلقائي للأرقام التي ترفض الطرود في')}{' '}
            <Link href="/admin/settings/blacklist" className="font-medium text-brand-700 hover:underline">
              {t('القائمة السوداء')}
            </Link>
            .
          </p>
        </Panel>

        <div className="flex justify-end">
          <SubmitButton pendingText={t('جاري الحفظ…')}>{t('حفظ')}</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
