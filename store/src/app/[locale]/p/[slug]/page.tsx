import { CircleCheck, Clock, PackageCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Pixels } from '@/components/shop/pixels';
import { discountPercent } from '@/components/shop/product-card';
import { TrustBadges } from '@/components/shop/trust-badges';
import { defaultLocale, fmt, getMessages, isLocale, locales, tr } from '@/i18n';
import { contentLocaleFor } from '@/lib/markets';
import { getProductPage } from '@/lib/catalog';
import { storeConfig } from '@/lib/config';
import { formatMoney, fromMinor } from '@/lib/money';
import { phonePlaceholder } from '@/lib/phone';
import { pagePixels } from '@/lib/pixels';
import { Gallery, StickyOrderBar } from './gallery';
import { OrderForm } from './order-form';

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid', 'ttclid'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  const data = await getProductPage(slug);
  if (!data) return {};
  const content = contentLocaleFor(locale, data.market);
  const name = tr(data.product.name, content);
  const description = tr(data.product.description, content).split('\n')[0]?.slice(0, 160);
  return {
    title: name,
    description,
    openGraph: { title: name, description, images: data.product.images.slice(0, 1) },
    alternates: { languages: Object.fromEntries(locales.map((l) => [l, `/${l}/p/${slug}`])) },
  };
}

/** Lines starting with ✓ - • * become a checklist, other lines are paragraphs. */
function Description({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const isBullet = (l: string) => /^[✓✔•\-*]\s*/.test(l);
  const blocks: { type: 'p' | 'ul'; lines: string[] }[] = [];
  for (const line of lines) {
    const type = isBullet(line) ? 'ul' : 'p';
    const last = blocks.at(-1);
    if (type === 'ul' && last?.type === 'ul') last.lines.push(line);
    else blocks.push({ type, lines: [line] });
  }
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-zinc-700">
      {blocks.map((block, i) =>
        block.type === 'p' ? (
          <p key={i}>{block.lines[0]}</p>
        ) : (
          <ul key={i} className="space-y-2.5">
            {block.lines.map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-brand-600" />
                <span>{line.replace(/^[✓✔•\-*]\s*/, '')}</span>
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { locale: raw, slug } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  const query = await searchParams;
  const data = await getProductPage(slug);
  if (!data) notFound();

  const { product, pricing, market, cities } = data;
  // Texts in the URL language, or in the country's Arabic dialect on /ar (Darija for Morocco…).
  const content = contentLocaleFor(locale, market);
  const t = getMessages(content);
  const name = tr(product.name, content);
  const soldOut = product.trackStock && product.stock <= 0;
  const lowStock = product.trackStock && !soldOut && product.stock <= storeConfig.lowStockThreshold;
  const discount = discountPercent(pricing.price, pricing.comparePrice);
  const tracking: Record<string, string> = {};
  for (const key of TRACKING_PARAMS) {
    const value = query[key];
    if (typeof value === 'string' && value) tracking[key] = value.slice(0, 300);
  }
  const pixels = await pagePixels(market.country, [product.id]);
  // Same product name in every country, for the ad platforms' reports.
  const trackingName = tr(product.name, defaultLocale);

  return (
    <>
      {pixels.length > 0 ? (
        <Pixels
          pixels={pixels}
          events={[
            {
              name: 'ViewContent',
              data: {
                value: fromMinor(pricing.price, pricing.currency),
                currency: pricing.currency,
                price: fromMinor(pricing.price, pricing.currency),
                contentIds: [String(product.id)],
                contentName: trackingName,
                quantity: 1,
              },
            },
          ]}
        />
      ) : null}
      <div className="container-page grid gap-8 py-6 pb-28 lg:grid-cols-2 lg:gap-12 lg:py-10">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <Gallery images={product.images} name={name} label={t.product.gallery} />
        </div>

        <div className="space-y-6">
          <div>
            <h1 className="text-2xl leading-snug font-bold tracking-tight text-zinc-900 sm:text-3xl">{name}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-3xl font-bold text-brand-700">{formatMoney(pricing.price, pricing.currency, content)}</span>
              {pricing.comparePrice ? (
                <s className="text-lg text-zinc-400">{formatMoney(pricing.comparePrice, pricing.currency, content)}</s>
              ) : null}
              {discount > 0 && pricing.comparePrice ? (
                <span className="rounded-full bg-rose-50 px-2.5 py-1 text-sm font-bold text-rose-600 ring-1 ring-rose-200">
                  {fmt(t.product.save, {
                    amount: formatMoney(pricing.comparePrice - pricing.price, pricing.currency, content),
                  })}
                </span>
              ) : null}
            </div>
            <p className="mt-3 flex items-center gap-2 text-sm font-medium">
              {soldOut ? (
                <span className="text-rose-600">{t.product.outOfStock}</span>
              ) : lowStock ? (
                <span className="flex items-center gap-1.5 text-amber-700">
                  <Clock className="size-4" />
                  {fmt(t.product.lowStock, { n: product.stock })}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-emerald-700">
                  <PackageCheck className="size-4" />
                  {t.product.inStock}
                </span>
              )}
              {product.freeShipping ? <span className="text-zinc-500">· {t.product.freeShipping}</span> : null}
            </p>
          </div>

          <OrderForm
            locale={content}
            productId={product.id}
            trackingName={trackingName}
            market={market.country}
            pricing={pricing}
            options={product.options.map((o) => ({
              name: tr(o.name, content),
              values: o.values.map((v) => tr(v, content)),
            }))}
            cities={cities.map((c) => ({ id: c.id, name: tr(c.name, content), fee: c.shippingFee }))}
            flatShippingFee={market.shippingFee}
            freeShipping={product.freeShipping}
            phonePlaceholder={phonePlaceholder(market.country)}
            soldOut={soldOut}
            tracking={tracking}
            t={t.order}
            saveLabel={t.product.save}
            soldOutLabel={t.product.outOfStock}
          />

          <TrustBadges t={t.trust} compact />
        </div>
      </div>

      <div className="container-page grid max-w-4xl gap-12 pb-10">
        <section>
          <h2 className="mb-5 text-xl font-bold text-zinc-900">{t.product.details}</h2>
          <Description text={tr(product.description, content)} />
        </section>
        <section>
          <h2 className="mb-5 text-xl font-bold text-zinc-900">{t.product.faq}</h2>
          <div className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200">
            {t.faq.map((item) => (
              <details key={item.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-zinc-900">
                  {item.q}
                  <span className="text-xl leading-none text-zinc-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-[15px] leading-relaxed text-zinc-600">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>

      {soldOut ? null : (
        <StickyOrderBar label={`${t.product.orderNow} · ${formatMoney(pricing.price, pricing.currency, content)}`} />
      )}
    </>
  );
}
