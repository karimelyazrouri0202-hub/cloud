import { cookies } from 'next/headers';
import Link from 'next/link';
import { buttonClass } from '@/components/ui';
import { defaultLocale, isLocale } from '@/i18n';
import { getStoreText } from '@/lib/markets';

export default async function NotFound() {
  const saved = (await cookies()).get('NEXT_LOCALE')?.value;
  const locale = isLocale(saved) ? saved : defaultLocale;
  const t = (await getStoreText(locale)).t.notFound;
  return (
    <div className="container-page flex flex-col items-center py-24 text-center">
      <p className="text-6xl font-bold text-brand-600">404</p>
      <h1 className="mt-4 text-2xl font-bold">{t.title}</h1>
      <p className="mt-2 text-zinc-500">{t.text}</p>
      <Link href={`/${locale}`} className={buttonClass('primary', 'lg', 'mt-8')}>
        {t.back}
      </Link>
    </div>
  );
}
