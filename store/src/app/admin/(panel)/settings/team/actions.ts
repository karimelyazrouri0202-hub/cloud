'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import { ADMIN_ROLES, admins, type AdminRole } from '@/db/schema';
import { requireAdmin, revokeSessions } from '@/lib/auth';
import { hashPassword, verifyPassword } from '@/lib/password';
import { getT } from '@/i18n/admin/server';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();
// A 'use server' file may only export async functions: keep this constant private.
const MIN_PASSWORD = 10;

export async function createAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(['owner']);
  const name = text(formData, 'name').slice(0, 80);
  const email = text(formData, 'email').toLowerCase();
  const role = text(formData, 'role') as AdminRole;
  const password = String(formData.get('password') ?? '');
  if (!name) return { error: t('اكتب الاسم') };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: t('البريد الإلكتروني غير صحيح') };
  if (!ADMIN_ROLES.includes(role)) return { error: t('اختر الدور') };
  if (password.length < MIN_PASSWORD) return { error: t('كلمة المرور يجب أن تكون {MIN_PASSWORD} أحرف على الأقل', { MIN_PASSWORD }) };

  const db = await getDb();
  const [exists] = await db.select({ id: admins.id }).from(admins).where(eq(admins.email, email)).limit(1);
  if (exists) return { error: t('هذا البريد مستعمل لحساب آخر') };
  await db.insert(admins).values({ name, email, role, passwordHash: await hashPassword(password) });
  revalidatePath('/admin/settings/team');
  return { success: t('تم إنشاء حساب {name}. أرسل له البريد وكلمة المرور بطريقة آمنة.', { name }) };
}

export async function updateAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const owner = await requireAdmin(['owner']);
  const id = Number(text(formData, 'id'));
  if (id === owner.id) return { error: t('لا يمكنك تعديل دورك أو إيقاف حسابك بنفسك') };
  const role = text(formData, 'role') as AdminRole;
  if (!ADMIN_ROLES.includes(role)) return { error: t('اختر الدور') };
  const active = formData.get('active') === 'on';
  const password = String(formData.get('password') ?? '');
  if (password && password.length < MIN_PASSWORD) return { error: t('كلمة المرور يجب أن تكون {MIN_PASSWORD} أحرف على الأقل', { MIN_PASSWORD }) };

  const db = await getDb();
  const [member] = await db.select({ id: admins.id, active: admins.active, role: admins.role }).from(admins).where(eq(admins.id, id)).limit(1);
  if (!member) return { error: t('الحساب غير موجود') };
  await db
    .update(admins)
    .set({ role, active, ...(password ? { passwordHash: await hashPassword(password) } : {}) })
    .where(eq(admins.id, id));
  // A new password, a deactivation or fewer rights take effect immediately: sign the member out.
  if (password || !active || role !== member.role) await revokeSessions(id);
  revalidatePath('/admin/settings/team');
  return { success: password ? t('تم الحفظ وتغيير كلمة المرور') : t('تم الحفظ') };
}

/** Any team member can change their own password (from "My account"). */
export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const admin = await requireAdmin();
  const current = String(formData.get('current') ?? '');
  const next = String(formData.get('next') ?? '');
  if (next.length < MIN_PASSWORD) return { error: t('كلمة المرور الجديدة يجب أن تكون {MIN_PASSWORD} أحرف على الأقل', { MIN_PASSWORD }) };
  if (next !== String(formData.get('confirm') ?? '')) return { error: t('تأكيد كلمة المرور غير مطابق') };

  const db = await getDb();
  const [row] = await db.select({ hash: admins.passwordHash }).from(admins).where(eq(admins.id, admin.id)).limit(1);
  if (!row || !(await verifyPassword(current, row.hash))) return { error: t('كلمة المرور الحالية غير صحيحة') };
  await db.update(admins).set({ passwordHash: await hashPassword(next) }).where(eq(admins.id, admin.id));
  await revokeSessions(admin.id, { keepCurrent: true });
  return { success: t('تم تغيير كلمة المرور، وتم تسجيل الخروج من الأجهزة الأخرى') };
}
