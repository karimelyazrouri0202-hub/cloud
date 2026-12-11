import { getT } from '@/i18n/admin/server';
import { asc } from 'drizzle-orm';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/admin/action-form';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Badge, Field, Input, Select } from '@/components/ui';
import { getDb } from '@/db';
import { ADMIN_ROLES, admins } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { ROLE_LABELS } from '@/lib/roles';
import { cn, formatDateTime } from '@/lib/utils';
import { createAdminAction, updateAdminAction } from './actions';
import { msg } from '@/i18n/admin/msg';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الفريق') };
}

const ROLE_HELP = {
  owner: msg('كل الصلاحيات، بما فيها إدارة الفريق'),
  manager: msg('الطلبات والمنتجات والأسواق والتقارير'),
  confirmer: msg('الطلبات فقط: الاتصال والتأكيد والشحن'),
} as const;

export default async function TeamPage() {
  const t = await getT();
  const me = await requireAdmin(['owner']);
  const db = await getDb();
  const members = await db
    .select({ id: admins.id, name: admins.name, email: admins.email, role: admins.role, active: admins.active, createdAt: admins.createdAt })
    .from(admins)
    .orderBy(asc(admins.id));

  return (
    <>
      <PageHeader title={t('الفريق')} description={t('أضف موظفي التأكيد والمديرين. كل شخص يدخل بحسابه، ويُسجَّل اسمه على كل تغيير في الطلبات.')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {members.map((member) => (
            <section key={member.id} className={cn('rounded-2xl border border-zinc-200 bg-white p-4', !member.active && 'bg-zinc-50')}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="grid size-9 place-items-center rounded-full bg-zinc-100 text-sm font-semibold text-zinc-700">
                  {member.name.charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-zinc-900">
                    {member.name}
                    {member.id === me.id ? <span className="ms-2 text-xs font-normal text-zinc-500">{t('(أنت)')}</span> : null}
                  </p>
                  <p dir="ltr" className="truncate text-xs text-zinc-500 rtl:text-right">
                    {member.email}
                  </p>
                </div>
                <Badge className="bg-zinc-100 text-zinc-700 ring-zinc-500/20">{t(ROLE_LABELS[member.role])}</Badge>
                {!member.active ? <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{t('موقوف')}</Badge> : null}
              </div>
              {member.id === me.id ? (
                <p className="text-xs text-zinc-500">
                  {t('منذ {createdAt}. غيّر كلمة مرورك من صفحة «حسابي».', { createdAt: formatDateTime(member.createdAt, t.locale) })}
                </p>
              ) : (
                <ActionForm action={updateAdminAction}>
                  <input type="hidden" name="id" value={member.id} />
                  <div className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_auto_auto]">
                    <Field label={t('الدور')} htmlFor={`role-${member.id}`}>
                      <Select id={`role-${member.id}`} name="role" defaultValue={member.role} className="h-10">
                        {ADMIN_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {t(ROLE_LABELS[role])}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={t('كلمة مرور جديدة (اختياري)')} htmlFor={`password-${member.id}`}>
                      <Input
                        id={`password-${member.id}`}
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        minLength={10}
                        dir="ltr"
                        className="h-10"
                      />
                    </Field>
                    <label className="flex h-10 items-center gap-2 text-sm">
                      <input type="checkbox" name="active" defaultChecked={member.active} className="size-4 accent-brand-600" />
                      {t('نشط')}
                    </label>
                    <SubmitButton variant="outline" pendingText="…">
                      {t('حفظ')}
                    </SubmitButton>
                  </div>
                </ActionForm>
              )}
            </section>
          ))}
        </div>

        <div className="space-y-6">
          <Panel title={t('إضافة عضو')}>
            <ActionForm action={createAdminAction} className="space-y-4" resetOnSuccess>
              <Field label={t('الاسم')} htmlFor="new-name">
                <Input id="new-name" name="name" required maxLength={80} />
              </Field>
              <Field label={t('البريد الإلكتروني')} htmlFor="new-email">
                <Input id="new-email" name="email" type="email" required dir="ltr" autoComplete="off" />
              </Field>
              <Field label={t('الدور')} htmlFor="new-role">
                <Select id="new-role" name="role" defaultValue="confirmer">
                  {ADMIN_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {t(ROLE_LABELS[role])}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('كلمة المرور')} htmlFor="new-password" hint={t('10 أحرف على الأقل. أرسلها للعضو بطريقة آمنة، ويمكنه تغييرها من «حسابي».')}>
                <Input id="new-password" name="password" type="password" required minLength={10} dir="ltr" autoComplete="new-password" />
              </Field>
              <SubmitButton className="w-full" pendingText="…">
                {t('إنشاء الحساب')}
              </SubmitButton>
            </ActionForm>
          </Panel>
          <Panel title={t('الأدوار')}>
            <dl className="space-y-3 text-sm">
              {ADMIN_ROLES.map((role) => (
                <div key={role}>
                  <dt className="font-medium text-zinc-900">{t(ROLE_LABELS[role])}</dt>
                  <dd className="text-zinc-500">{t(ROLE_HELP[role])}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
      </div>
    </>
  );
}
