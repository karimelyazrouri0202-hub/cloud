import type { Metadata } from 'next';
import { defaultLocale, isLocale } from '@/i18n';
import { ThankYouView } from '../thank-you-view';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Older confirmation links (/thank-you/<token>). Pixels are not loaded here: the URL holds the token. */
export default async function ThankYouTokenPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale: raw, token } = await params;
  return <ThankYouView locale={isLocale(raw) ? raw : defaultLocale} token={token} track={false} />;
}
