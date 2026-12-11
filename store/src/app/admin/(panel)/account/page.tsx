import type { Metadata } from 'next';
import { ActionForm } from '@/components/admin/action-form';
import { LanguageChoices } from '@/components/admin/language-menu';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input } from '@/components/ui';
import { getT } from '@/i18n/admin/server';
import { requireAdmin } from '@/lib/auth';
import { ROLE_LABELS } from '@/lib/roles';
import { changePasswordAction } from '../settings/team/actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('حسابي') };
}

export default async function AccountPage() {
  const admin = await requireAdmin();
  const t = await getT();
  return (
    <>
      <PageHeader title={t('حسابي')} description={`${admin.name} · ${t(ROLE_LABELS[admin.role])}`} />
      <div className="grid max-w-3xl gap-6 md:grid-cols-2 md:items-start">
        <Panel title={t('لغة لوحة التحكم')}>
          <p className="mb-3 text-sm text-zinc-500">
            {t('تتغير بها كل القوائم والصفحات والأزرار في لوحة التحكم، لك وحدك. لغات المتجر نفسه تبقى كما هي.')}
          </p>
          <LanguageChoices />
        </Panel>
        <Panel title={t('تغيير كلمة المرور')}>
          <ActionForm action={changePasswordAction} className="space-y-4" resetOnSuccess>
            <p dir="ltr" className="text-sm text-zinc-500 rtl:text-right">
              {admin.email}
            </p>
            <Field label={t('كلمة المرور الحالية')} htmlFor="current">
              <Input id="current" name="current" type="password" required autoComplete="current-password" dir="ltr" />
            </Field>
            <Field label={t('كلمة المرور الجديدة')} htmlFor="next" hint={t('10 أحرف على الأقل.')}>
              <Input id="next" name="next" type="password" required minLength={10} autoComplete="new-password" dir="ltr" />
            </Field>
            <Field label={t('تأكيد كلمة المرور الجديدة')} htmlFor="confirm">
              <Input id="confirm" name="confirm" type="password" required minLength={10} autoComplete="new-password" dir="ltr" />
            </Field>
            <SubmitButton pendingText={t('جارٍ الحفظ…')}>{t('تغيير كلمة المرور')}</SubmitButton>
          </ActionForm>
        </Panel>
      </div>
    </>
  );
}
