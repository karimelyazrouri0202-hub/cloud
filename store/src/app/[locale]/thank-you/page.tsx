import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { defaultLocale, isLocale } from '@/i18n';
import { LAST_ORDER_COOKIE } from '@/lib/orders';
import { ThankYouView } from './thank-you-view';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** After an order: the order comes from a cookie, so the URL sent to the ad platforms by the pixels holds no token. */
export default async function ThankYouPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  const token = (await cookies()).get(LAST_ORDER_COOKIE)?.value;
  if (!token) redirect(`/${locale}`);
  return <ThankYouView locale={locale} token={token} track />;
}
