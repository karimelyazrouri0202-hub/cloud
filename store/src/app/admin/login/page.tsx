import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentAdmin } from '@/lib/auth';
import { tr } from '@/i18n/format';
import { getStoreInfo } from '@/lib/settings';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'تسجيل الدخول' };

export default async function LoginPage() {
  if (await getCurrentAdmin()) redirect('/admin');
  const name = tr((await getStoreInfo()).name, 'ar');
  return (
    <div className="flex min-h-dvh items-center justify-center bg-linear-to-b from-brand-50 to-zinc-50 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-lg shadow-brand-600/30">
            {name.charAt(0)}
          </span>
          <h1 className="mt-4 text-xl font-bold">{name}</h1>
          <p className="text-sm text-zinc-500">تسجيل الدخول إلى لوحة التحكم</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
