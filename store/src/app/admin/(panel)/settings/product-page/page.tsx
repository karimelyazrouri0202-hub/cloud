import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/admin/action-form';
import { ToggleCard } from '@/components/admin/toggle-card';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { buttonClass, Field, Input } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import { getProductPageSettings } from '@/lib/settings';
import { GUARANTEE_MAX_DAYS, LOW_STOCK_MAX } from '@/lib/store-settings';
import { saveProductPageAction } from './actions';
import { getT } from '@/i18n/admin/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('صفحة المنتج') };
}

export default async function ProductPageSettingsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const settings = await getProductPageSettings();
  return (
    <>
      <PageHeader
        title={t('صفحة المنتج')}
        description={t('إعدادات تُطبَّق على صفحات كل المنتجات. محتوى كل صفحة (الصور والعروض والآراء وترتيب الأقسام…) يُعدَّل في صفحة المنتج نفسه.')}
        actions={
          <Link href="/admin/products" className={buttonClass('outline', 'sm')}>
            {t('المنتجات')}
          </Link>
        }
      />
      <ActionForm action={saveProductPageAction} className="max-w-3xl space-y-6">
        <Panel title={t('الضمان والمخزون')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={t('مدة الضمان بالأيام')}
              htmlFor="guaranteeDays"
              hint={t('يُستبدل المنتج مجاناً إذا وصل تالفاً خلال هذه المدة. تُكتب في قسم الضمان وسياسة الاستبدال والأسئلة الجاهزة. لكل منتج أن تكون له مدته في صفحة تعديله.')}
            >
              <Input
                id="guaranteeDays"
                name="guaranteeDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={GUARANTEE_MAX_DAYS}
                required
                defaultValue={settings.guaranteeDays}
              />
            </Field>
            <Field
              label={t('تنبيه «بقيت قطع قليلة» ابتداءً من')}
              htmlFor="lowStock"
              hint={t('يظهر فوق الاستمارة عندما يبلغ المخزون هذا العدد أو أقل، في المنتجات التي تتبع مخزونها. 0 = لا يظهر أبداً.')}
            >
              <Input
                id="lowStock"
                name="lowStock"
                type="number"
                inputMode="numeric"
                min={0}
                max={LOW_STOCK_MAX}
                required
                defaultValue={settings.lowStock}
              />
            </Field>
          </div>
        </Panel>

        <Panel title={t('أجزاء تظهر في كل الصفحات')}>
          <div className="space-y-2">
            <ToggleCard
              name="stickyBar"
              defaultChecked={settings.stickyBar}
              title={t('زر «اطلب الآن» الثابت أسفل شاشة الهاتف')}
              about={t('يبقى ظاهراً عندما ينزل الزبون في الصفحة، ويعيده إلى الاستمارة بلمسة.')}
            />
            <ToggleCard
              name="storeFaq"
              defaultChecked={settings.storeFaq}
              title={t('الأسئلة الجاهزة للمتجر')}
              about={t('أسئلة التوصيل والدفع عند الاستلام والاستبدال، مترجمة، تحت أسئلة المنتج. بدونها يظهر قسم الأسئلة فقط في المنتجات التي لها أسئلتها.')}
            />
            <ToggleCard
              name="policies"
              defaultChecked={settings.policies}
              title={t('معلومات التوصيل والاستبدال')}
              about={t('خانتان تُفتحان تحت وصف المنتج، فيهما شروط التوصيل والاستبدال.')}
            />
          </div>
        </Panel>

        <div className="flex justify-end">
          <SubmitButton pendingText={t('جاري الحفظ…')}>{t('حفظ')}</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
