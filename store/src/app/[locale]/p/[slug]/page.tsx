import { Clock } from 'lucide-react';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { Pixels } from '@/components/shop/pixels';
import { ProductCard } from '@/components/shop/product-card';
import { Stars } from '@/components/shop/stars';
import type { LocalizedText } from '@/db/schema';
import { defaultLocale, fmt, getMessages, isLocale, localeDir, plural, shownLocale, tr, trOwn } from '@/i18n';
import { contentLocaleFor, getStoreLocales } from '@/lib/markets';
import { getBumpOffer, getProductPage, getRelatedProducts, reviewStats } from '@/lib/catalog';
import { imageSet, PHOTO_SIZES } from '@/lib/image-size';
import { fromMinor } from '@/lib/money';
import { phonePlaceholder } from '@/lib/phone';
import { pagePixels } from '@/lib/pixels';
import { getCheckoutSettings, getProductPageSettings, getStoreInfo } from '@/lib/settings';
import {
  brandShades,
  fullPage,
  isBullet,
  parseVideo,
  shownReviews,
  splitLines,
  stripBullet,
  type BodySection,
  type PageSection,
  type TopSection,
} from '@/lib/product-page';
import { cn } from '@/lib/utils';
import { Countdown } from './countdown';
import { poppins, POPPINS_LOCALES } from './font';
import { Gallery } from './gallery';
import { BeforeAfter, Videos } from './media';
import { OrderForm, type IncludedItem } from './order-form';
import {
  Benefits,
  CompareTable,
  CtaBand,
  FaqBand,
  Features,
  Fold,
  Guarantee,
  MovingBand,
  Related,
  Reviews,
  SectionTitle,
  SplitSection,
  Steps,
  TextBlocks,
  WideImage,
} from './sections';

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid', 'ttclid'] as const;
/** Without own benefits, this many ✓ lines of the description are shown under the title. */
const AUTO_BENEFITS = 4;
/** Parts below the photos with their own background: the others are spaced evenly between them. */
const BANDS: ReadonlySet<BodySection> = new Set(['reviews', 'faq', 'cta', 'marquee']);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  if (!isLocale(raw)) notFound(); // a file address such as /robots.txt: not a store page
  const locale = raw;
  const data = await getProductPage(slug);
  if (!data) return {};
  const content = contentLocaleFor(locale, data.market);
  const name = tr(data.product.name, content);
  const description = tr(data.product.description, content).split('\n')[0]?.slice(0, 160);
  return {
    title: name,
    description,
    openGraph: { title: name, description, images: data.product.images.slice(0, 1) },
    alternates: { languages: Object.fromEntries((await getStoreLocales()).map((l) => [l, `/${l}/p/${slug}`])) },
  };
}

/** Color of the phone browser's bar, like the top of the page. */
export async function generateViewport({ params }: Props): Promise<Viewport> {
  const data = await getProductPage((await params).slug);
  const shades = brandShades(data?.product.page.color ?? '');
  return shades ? { themeColor: shades[800] } : {};
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { locale: raw, slug } = await params;
  if (!isLocale(raw)) notFound(); // a file address such as /robots.txt: not a store page
  const locale = raw;
  const query = await searchParams;
  const data = await getProductPage(slug);
  if (!data) notFound();

  const { product, pricing, market, cities } = data;
  // Settings of every product page, of the order form and of the store («الإعدادات»).
  const [settings, checkout, store] = await Promise.all([getProductPageSettings(), getCheckoutSettings(), getStoreInfo()]);
  // Texts in the URL language, or in the country's Arabic dialect on /ar (Darija for Morocco…).
  const content = contentLocaleFor(locale, market);
  const t = getMessages(content);
  const name = tr(product.name, content);
  const description = tr(product.description, content);
  const soldOut = product.trackStock && product.stock <= 0;
  const lowStock = product.trackStock && !soldOut && product.stock <= settings.lowStock;
  const tracking: Record<string, string> = {};
  for (const key of TRACKING_PARAMS) {
    const value = query[key];
    if (typeof value === 'string' && value) tracking[key] = value.slice(0, 300);
  }
  const pixels = await pagePixels(market.country, [product.id]);
  // Same product name in every country, for the ad platforms' reports.
  const trackingName = tr(product.name, defaultLocale);

  // The product's own sections, only in the language of its name: a French page never shows an Arabic section.
  // A section without a text in that language falls back to the store's ready text, or is left out.
  const page = fullPage(product.page);
  const ownLocale = shownLocale(product.name, content);
  const own = (text: LocalizedText | undefined) => trOwn(text, ownLocale);
  const ownLines = (text: LocalizedText) => splitLines(own(text));

  const benefits = ownLines(page.benefits);
  if (benefits.length === 0) benefits.push(...splitLines(description).filter(isBullet).slice(0, AUTO_BENEFITS).map(stripBullet));

  const freeDelivery =
    product.freeShipping || (cities.length > 0 ? cities.every((c) => c.shippingFee === 0) : market.shippingFee === 0);
  let included: IncludedItem[] = page.included
    .map((item) => ({ ...item, text: own(item.text), label: t.order.free }))
    .filter((item) => item.text);
  if (included.length === 0) {
    included = [
      { icon: '🚚', text: t.trust.shipping.title, minQty: 1, label: freeDelivery ? t.order.free : '✓' },
      { icon: '💵', text: t.trust.cod.title, minQty: 1, label: '✓' },
      { icon: '🛡️', text: t.trust.quality.title, minQty: 1, label: '✓' },
    ];
  }

  const days = plural(t.page.days, page.guaranteeDays || settings.guaranteeDays, content);
  const guaranteeDays = page.guaranteeDays ?? settings.guaranteeDays;
  const details = page.details
    .map((item) => ({ title: own(item.title), text: own(item.text) }))
    .filter((item) => item.title && item.text);
  const policies = settings.policies
    ? [
        { title: `🚚 ${t.trust.shipping.title}`, body: t.policies.shipping.body },
        { title: `🛡️ ${t.policies.returns.title}`, body: t.policies.returns.body },
      ]
    : [];
  const faq = [
    ...page.faq.map((item) => ({ q: own(item.q), a: own(item.a) })).filter((item) => item.q && item.a),
    ...(settings.storeFaq ? t.faq.map((item) => ({ q: item.q, a: fmt(item.a, { days }) })) : []),
  ];

  const videos = page.videos.map(parseVideo).filter((video) => video !== null);
  const reviews = shownReviews(page.reviews, ownLocale);
  const rating = (reviews.reduce((sum, review) => sum + review.rating, 0) / (reviews.length || 1)).toFixed(1);
  const reviewCount = plural(t.page.reviewCount, reviews.length, content);
  const videosTitle = own(page.videosTitle) || t.page.videos;
  const blocks = page.blocks.map((block) => ({ ...block, title: own(block.title), text: own(block.text) }));
  const compareRows = ownLines(page.compare.rows);
  const ownPhrases = ownLines(page.marquee);
  const phrases = ownPhrases.length > 0 ? ownPhrases : t.announcement.split('•').map((phrase) => `✦ ${phrase.trim()}`);

  const shades = brandShades(page.color);
  const arrows = { previous: t.page.previous, next: t.page.next };
  const shown = (key: PageSection) => !page.layout.hidden.includes(key);
  const features = page.features.items
    .map((item) => ({ icon: item.icon, title: own(item.title), text: own(item.text) }))
    .filter((item) => item.title);
  const related = shown('related') ? await getRelatedProducts(market, product.id, page.related.products) : [];
  const ctaTitle = own(page.cta.title);
  const bump = soldOut ? null : await getBumpOffer(market, product.id, page.bump);

  // Parts beside the photos, in the order chosen in the admin panel.
  const top: Record<TopSection, ReactNode> = {
    benefits: benefits.length > 0 ? <Benefits lines={benefits} /> : null,
    countdown:
      !soldOut && Date.parse(page.countdown.ends) > Date.now() ? (
        <Countdown ends={page.countdown.ends} title={own(page.countdown.title) || t.page.countdown} units={t.page.units} />
      ) : null,
    form: (
      <div className="space-y-4">
        {soldOut ? (
          <p className="font-semibold text-rose-600">{t.product.outOfStock}</p>
        ) : lowStock ? (
          <p className="flex items-center gap-1.5 font-semibold text-amber-700">
            <Clock className="size-4.5" />
            {fmt(t.product.lowStock, { n: product.stock })}
          </p>
        ) : null}
        <OrderForm
          locale={content}
          productId={product.id}
          trackingName={trackingName}
          market={market.country}
          pricing={pricing}
          offerLabel={own(page.offerLabel) || (pricing.offers.length > 1 ? t.order.offerTitle : t.product.orderNow)}
          offerTexts={Object.fromEntries(product.offers.map((o) => [o.qty, { title: own(o.title), note: own(o.note) }]))}
          included={{ title: t.page.included, items: included }}
          bump={
            bump
              ? {
                  productId: bump.product.id,
                  title: own(page.bump.title) || t.order.bump,
                  name: tr(bump.product.name, content),
                  text: own(page.bump.text),
                  image: bump.product.images[0] ?? '',
                  price: bump.price,
                  usualPrice: bump.usualPrice,
                  options: bump.product.options.map((o) => ({ name: tr(o.name, content), values: o.values.map((v) => tr(v, content)) })),
                }
              : null
          }
          options={product.options.map((o) => ({
            name: tr(o.name, content),
            values: o.values.map((v) => tr(v, content)),
            // An image taken off the product is no longer shown.
            images: o.values.map((_, i) => product.images.find((image) => image === o.images?.[i]) ?? ''),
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
          orderNowLabel={t.product.orderNow}
          stickyBar={settings.stickyBar}
          notes={checkout.notes}
        />
      </div>
    ),
    details:
      description || details.length > 0 || policies.length > 0 ? (
      <div className="border-t border-zinc-200">
        {description ? (
          <Fold title={`📋 ${t.product.details}`} open>
            <TextBlocks text={description} />
          </Fold>
        ) : null}
        {details.map((item, i) => (
          <Fold key={i} title={item.title}>
            <TextBlocks text={item.text} />
          </Fold>
        ))}
        {policies.map((item) => (
          <Fold key={item.title} title={item.title}>
            <TextBlocks text={fmt(item.body.join('\n'), { days })} />
          </Fold>
        ))}
      </div>
      ) : null,
  };

  // Parts below the photos. Empty ones (null) are left out.
  const body: Record<BodySection, ReactNode> = {
    videos:
      videos.length > 0 ? (
        <section className="container-page">
          <SectionTitle className="mb-7 text-center">{videosTitle}</SectionTitle>
          <Videos videos={videos} t={{ title: videosTitle, sound: t.page.sound, ...arrows }} />
        </section>
      ) : null,
    reviews:
      reviews.length > 0 ? <Reviews title={t.page.reviews} rating={rating} count={reviewCount} reviews={reviews} arrows={arrows} /> : null,
    faq: faq.length > 0 ? <FaqBand title={t.product.faq} items={faq} /> : null,
    beforeAfter:
      page.beforeAfter.before && page.beforeAfter.after ? (
        <SplitSection title={own(page.beforeAfter.title)} text={own(page.beforeAfter.text)}>
          <BeforeAfter
            before={page.beforeAfter.before}
            after={page.beforeAfter.after}
            rtl={localeDir(locale) === 'rtl'}
            t={{ before: t.page.before, after: t.page.after }}
          />
        </SplitSection>
      ) : null,
    blocks:
      blocks.length > 0
        ? blocks.map((block, i) =>
            block.layout === 'wide' ? (
              <WideImage key={i} title={block.title} text={block.text} image={block.image} />
            ) : (
              <SplitSection key={i} title={block.title} text={block.text} flip={i % 2 === 0}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...imageSet(block.image, PHOTO_SIZES)} src={block.image} alt={block.title} loading="lazy" className="w-full rounded-2xl" />
              </SplitSection>
            ),
          )
        : null,
    features: features.length > 0 ? <Features title={own(page.features.title) || t.page.featuresTitle} items={features} /> : null,
    steps: <Steps title={t.page.stepsTitle} steps={[t.page.stepOrder, ...t.thanks.steps]} />,
    guarantee:
      guaranteeDays > 0 ? (
        <Guarantee
          seal={{ word: t.page.guarantee, number: guaranteeDays, unit: days.replace(String(guaranteeDays), '').trim() }}
          image={page.guarantee.image}
          title={own(page.guarantee.title) || t.page.guaranteeTitle}
          text={own(page.guarantee.text) || fmt(t.page.guaranteeText, { days })}
          cta={soldOut ? null : t.product.orderNow}
        />
      ) : null,
    compare:
      compareRows.length > 0 ? (
        <SplitSection title={own(page.compare.title)} text={own(page.compare.text)}>
          <CompareTable ours={own(page.compare.ours) || tr(store.name, content)} others={t.page.others} rows={compareRows} />
        </SplitSection>
      ) : null,
    cta: (
      <CtaBand
        title={ctaTitle || t.page.ctaTitle}
        text={own(page.cta.text) || (ctaTitle ? '' : t.page.ctaText)}
        cta={soldOut ? null : t.product.orderNow}
      />
    ),
    related:
      related.length > 0 ? (
        <Related title={own(page.related.title) || t.page.related}>
          {related.map((item) => (
            <li key={item.product.id}>
              <ProductCard
                locale={content}
                href={`/${locale}/p/${item.product.slug}`}
                name={tr(item.product.name, content)}
                image={item.product.images[0]}
                price={item.pricing.price}
                comparePrice={item.pricing.comparePrice}
                currency={item.pricing.currency}
                cta={t.product.view}
                soldOut={item.product.trackStock && item.product.stock <= 0 ? t.product.outOfStock : null}
                rating={reviewStats(item.product, content)}
              />
            </li>
          ))}
        </Related>
      ) : null,
    marquee: <MovingBand phrases={phrases} />,
  };

  // Bands stand alone; the parts between two bands share one evenly spaced group.
  const groups: { band: boolean; parts: { key: BodySection; node: ReactNode }[] }[] = [];
  for (const key of page.layout.body) {
    const node = shown(key) ? body[key] : null;
    if (!node) continue;
    const band = BANDS.has(key);
    const last = groups.at(-1);
    if (!band && last && !last.band) last.parts.push({ key, node });
    else groups.push({ band, parts: [{ key, node }] });
  }

  return (
    <div className={cn(poppins.variable, POPPINS_LOCALES.includes(locale) && 'font-latin')}>
      {shades ? (
        <style>{`:root{${Object.entries(shades)
          .map(([shade, color]) => `--color-brand-${shade}:${color}`)
          .join(';')}}`}</style>
      ) : null}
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

      <div className="container-page grid gap-7 py-5 pb-14 lg:grid-cols-2 lg:gap-12 lg:py-10 lg:pb-20">
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <Gallery images={product.images} name={name} t={{ gallery: t.product.gallery, ...arrows }} />
        </div>

        <div className="min-w-0 space-y-6">
          <div className="space-y-4">
            <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance text-zinc-900 rtl:leading-snug rtl:tracking-normal sm:text-4xl">
              {name}
            </h1>
            {reviews.length > 0 && shown('reviews') ? (
              <a href="#reviews" className="flex w-fit items-center gap-2 text-sm text-zinc-600 hover:text-zinc-900">
                <Stars rating={Number(rating)} label={`${rating}/5`} className="text-[17px]" />
                <span className="font-semibold text-zinc-900">{rating}</span>
                <span className="underline decoration-zinc-300 underline-offset-4">{reviewCount}</span>
              </a>
            ) : null}
          </div>
          {page.layout.top.map((key) => (shown(key) && top[key] ? <Fragment key={key}>{top[key]}</Fragment> : null))}
        </div>
      </div>

      {groups.map((group, i) =>
        group.band ? (
          <Fragment key={group.parts[0].key}>{group.parts[0].node}</Fragment>
        ) : (
          // Right under the photos, the group needs no space above it.
          <div key={group.parts[0].key} className={cn('space-y-16 py-16 lg:space-y-24 lg:py-24', i === 0 && 'pt-0 lg:pt-0')}>
            {group.parts.map((part) => (
              <Fragment key={part.key}>{part.node}</Fragment>
            ))}
          </div>
        ),
      )}
    </div>
  );
}
