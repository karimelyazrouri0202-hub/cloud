'use server';

import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { admins } from '@/db/schema';
import { ADMIN_LOCALE_COOKIE, isAdminLocale } from '@/i18n/admin/config';
import { getT } from '@/i18n/admin/server';
import { getCurrentAdmin, isLoginBlocked, login, logout } from '@/lib/auth';
import { getRequestInfo } from '@/lib/request';

export type LoginState = { error?: string } | null;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const t = await getT();
  const { ip } = await getRequestInfo();
  const key = ip ?? 'unknown';
  if (isLoginBlocked(key)) return { error: t('محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجدداً.') };
  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');
  if (!email || !password) return { error: t('أدخل البريد الإلكتروني وكلمة المرور.') };
  const ok = await login(email, password, key);
  if (!ok) return { error: t('البريد الإلكتروني أو كلمة المرور غير صحيحة.') };
  redirect('/admin');
}

export async function logoutAction() {
  await logout();
  redirect('/admin/login');
}

/**
 * Changes the language of the panel: for the signed-in member (saved on their account), and on this browser (also
 * the language of the login page). The page is shown again in the new language.
 */
export async function setAdminLocaleAction(formData: FormData) {
  const locale = formData.get('locale');
  if (!isAdminLocale(locale)) return;
  const admin = await getCurrentAdmin();
  if (admin && admin.locale !== locale) {
    const db = await getDb();
    await db.update(admins).set({ locale }).where(eq(admins.id, admin.id));
  }
  (await cookies()).set(ADMIN_LOCALE_COOKIE, locale, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/admin',
    maxAge: 400 * 86400,
  });
}
