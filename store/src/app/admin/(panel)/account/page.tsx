import type { Metadata } from 'next';
import { ActionForm } from '@/components/admin/action-form';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { ROLE_LABELS } from '@/lib/roles';
import { changePasswordAction } from '../settings/team/actions';

export const metadata: Metadata = { title: 'حسابي' };

export default async function AccountPage() {
  const admin = await requireAdmin();
  return (
    <>
      <PageHeader title="حسابي" description={`${admin.name} · ${ROLE_LABELS[admin.role]}`} />
      <div className="max-w-md">
        <Panel title="تغيير كلمة المرور">
          <ActionForm action={changePasswordAction} className="space-y-4" resetOnSuccess>
            <p dir="ltr" className="text-sm text-zinc-500 rtl:text-right">
              {admin.email}
            </p>
            <Field label="كلمة المرور الحالية" htmlFor="current">
              <Input id="current" name="current" type="password" required autoComplete="current-password" dir="ltr" />
            </Field>
            <Field label="كلمة المرور الجديدة" htmlFor="next" hint="10 أحرف على الأقل.">
              <Input id="next" name="next" type="password" required minLength={10} autoComplete="new-password" dir="ltr" />
            </Field>
            <Field label="تأكيد كلمة المرور الجديدة" htmlFor="confirm">
              <Input id="confirm" name="confirm" type="password" required minLength={10} autoComplete="new-password" dir="ltr" />
            </Field>
            <SubmitButton pendingText="جاري الحفظ…">تغيير كلمة المرور</SubmitButton>
          </ActionForm>
        </Panel>
      </div>
    </>
  );
}
