'use server';

import { redirect } from 'next/navigation';
import { isLoginBlocked, login, logout } from '@/lib/auth';
import { getRequestInfo } from '@/lib/request';

export type LoginState = { error?: string } | null;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { ip } = await getRequestInfo();
  const key = ip ?? 'unknown';
  if (isLoginBlocked(key)) return { error: 'محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجدداً.' };
  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');
  if (!email || !password) return { error: 'أدخل البريد الإلكتروني وكلمة المرور.' };
  const ok = await login(email, password, key);
  if (!ok) return { error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' };
  redirect('/admin');
}

export async function logoutAction() {
  await logout();
  redirect('/admin/login');
}
