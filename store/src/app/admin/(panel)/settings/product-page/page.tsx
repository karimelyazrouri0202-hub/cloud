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

export const metadata: Metadata = { title: 'صفحة المنتج' };

export default async function ProductPageSettingsPage() {
  await requireAdmin(MANAGERS);
  const settings = await getProductPageSettings();
  return (
    <>
      <PageHeader
        title="صفحة المنتج"
        description="إعدادات تُطبَّق على صفحات كل المنتجات. محتوى كل صفحة (الصور والعروض والآراء وترتيب الأقسام…) يُعدَّل في صفحة المنتج نفسه."
        actions={
          <Link href="/admin/products" className={buttonClass('outline', 'sm')}>
            المنتجات
          </Link>
        }
      />
      <ActionForm action={saveProductPageAction} className="max-w-3xl space-y-6">
        <Panel title="الضمان والمخزون">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="مدة الضمان بالأيام"
              htmlFor="guaranteeDays"
              hint="يُستبدل المنتج مجاناً إذا وصل تالفاً خلال هذه المدة. تُكتب في قسم الضمان وسياسة الاستبدال والأسئلة الجاهزة. لكل منتج أن تكون له مدته في صفحة تعديله."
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
              label="تنبيه «بقيت قطع قليلة» ابتداءً من"
              htmlFor="lowStock"
              hint="يظهر فوق الاستمارة عندما يبلغ المخزون هذا العدد أو أقل، في المنتجات التي تتبع مخزونها. 0 = لا يظهر أبداً."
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

        <Panel title="أجزاء تظهر في كل الصفحات">
          <div className="space-y-2">
            <ToggleCard
              name="stickyBar"
              defaultChecked={settings.stickyBar}
              title="زر «اطلب الآن» الثابت أسفل شاشة الهاتف"
              about="يبقى ظاهراً عندما ينزل الزبون في الصفحة، ويعيده إلى الاستمارة بلمسة."
            />
            <ToggleCard
              name="storeFaq"
              defaultChecked={settings.storeFaq}
              title="الأسئلة الجاهزة للمتجر"
              about="أسئلة التوصيل والدفع عند الاستلام والاستبدال، مترجمة، تحت أسئلة المنتج. بدونها يظهر قسم الأسئلة فقط في المنتجات التي لها أسئلتها."
            />
            <ToggleCard
              name="policies"
              defaultChecked={settings.policies}
              title="معلومات التوصيل والاستبدال"
              about="خانتان تُفتحان تحت وصف المنتج، فيهما شروط التوصيل والاستبدال."
            />
          </div>
        </Panel>

        <div className="flex justify-end">
          <SubmitButton pendingText="جاري الحفظ…">حفظ</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
