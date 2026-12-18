import { PackageSearch } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { getMessages, isLocale } from '@/i18n';
import { getStoreText } from '@/lib/markets';
import { examplePhone } from '@/lib/phone';
import { getCurrentMarket } from '@/lib/markets';
import { TrackForm } from './track-form';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getMessages((await getStoreText(locale)).content);
  return { title: t.track.title, robots: { index: false, follow: false } };
}

/** Where a customer who lost the confirmation link finds their order again. */
export default async function TrackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getMessages((await getStoreText(locale)).content);
  const market = await getCurrentMarket();

  return (
    <div className="container-page max-w-md py-10 sm:py-16">
      <div className="text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-brand-50 text-brand-700">
          <PackageSearch className="size-7" />
        </div>
        <h1 className="mt-4 text-2xl font-bold sm:text-3xl">{t.track.title}</h1>
        <p className="mt-3 text-zinc-600">{t.track.intro}</p>
      </div>
      <Card className="mt-6 p-5 sm:p-6">
        <TrackForm
          locale={locale}
          texts={{
            number: t.thanks.number,
            phone: t.order.phone,
            submit: t.track.submit,
            searching: t.track.searching,
            notFound: t.track.notFound,
            placeholder: examplePhone(market.country),
          }}
        />
      </Card>
    </div>
  );
}
