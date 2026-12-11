import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { defaultLocale, fmt, getMessages, isLocale, plural } from '@/i18n';
import { getProductPageSettings } from '@/lib/settings';

const PAGES = ['shipping', 'returns', 'privacy'] as const;
type Page = (typeof PAGES)[number];
type Props = { params: Promise<{ locale: string; page: string }> };

async function load(params: Props['params']) {
  const { locale: raw, page } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  if (!(PAGES as readonly string[]).includes(page)) return null;
  const t = getMessages(locale);
  const { title, body } = t.policies[page as Page];
  const days = plural(t.page.days, (await getProductPageSettings()).guaranteeDays, locale);
  return { title, body: body.map((paragraph) => fmt(paragraph, { days })) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const policy = await load(params);
  return policy ? { title: policy.title } : {};
}

export default async function PolicyPage({ params }: Props) {
  const policy = await load(params);
  if (!policy) notFound();
  return (
    <article className="container-page max-w-3xl py-12 sm:py-16">
      <h1 className="text-3xl font-bold tracking-tight">{policy.title}</h1>
      <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-zinc-700">
        {policy.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </article>
  );
}
