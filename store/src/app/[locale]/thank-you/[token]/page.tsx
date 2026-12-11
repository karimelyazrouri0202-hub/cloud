import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isLocale } from '@/i18n';
import { ThankYouView } from '../thank-you-view';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Older confirmation links (/thank-you/<token>). Pixels are not loaded here: the URL holds the token. */
export default async function ThankYouTokenPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale: raw, token } = await params;
  if (!isLocale(raw)) notFound();
  return <ThankYouView locale={raw} token={token} track={false} />;
}
