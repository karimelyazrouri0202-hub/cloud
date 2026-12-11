import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LanguageMenu } from '@/components/admin/language-menu';
import { tr } from '@/i18n/format';
import { getT } from '@/i18n/admin/server';
import { getCurrentAdmin } from '@/lib/auth';
import { getStoreInfo } from '@/lib/settings';
import { LoginForm } from './login-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('تسجيل الدخول') };
}

export default async function LoginPage() {
  if (await getCurrentAdmin()) redirect('/admin');
  const t = await getT();
  const name = tr((await getStoreInfo()).name, t.locale);
  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-linear-to-b from-brand-50 to-zinc-50 p-4">
      <div className="absolute end-4 top-4">
        <LanguageMenu tone="light" />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-lg shadow-brand-600/30">
            {name.charAt(0)}
          </span>
          <h1 className="mt-4 text-xl font-bold">{name}</h1>
          <p className="text-sm text-zinc-500">{t('تسجيل الدخول إلى لوحة التحكم')}</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
