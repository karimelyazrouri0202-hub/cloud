import { Banknote, Star } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { SECTION_LABELS } from '@/app/admin/(panel)/online-store/labels';
import { Countdown } from '@/app/[locale]/p/[slug]/countdown';
import { Carousel } from '@/app/[locale]/p/[slug]/gallery';
import { Videos } from '@/app/[locale]/p/[slug]/media';
import { FaqBand, Features, MovingBand, Reviews, SectionTitle, Steps } from '@/app/[locale]/p/[slug]/sections';
import { buttonClass } from '@/components/ui';
import type { ContentLocale, LocalizedText } from '@/db/schema';
import { fmt, plural, tr, trOwn, type Locale, type Messages } from '@/i18n';
import { reviewStats, type getStorefrontProducts } from '@/lib/catalog';
import { sectionAnchor, storeHref, type HomeSection, type HomeSettings, type SectionType } from '@/lib/home';
import { formatMoney } from '@/lib/money';
import { parseVideo, shownReviews, splitLines } from '@/lib/product-page';
import { cn } from '@/lib/utils';
import { ProductCard } from './product-card';
import { Slideshow } from './slideshow';
import { TrustBadges } from './trust-badges';

type Item = Awaited<ReturnType<typeof getStorefrontProducts>>[number];

/** Cards side by side on computers in a products section, and their width when the row scrolls. */
const GRID_COLUMNS = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' } as const;
const CAROUSEL_WIDTH = { 2: 'lg:w-[calc((100%-1.5rem)/2)]', 3: 'lg:w-[calc((100%-3rem)/3)]', 4: 'lg:w-[calc((100%-4.5rem)/4)]' } as const;
const BANNER_COLUMNS: Record<number, string> = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' };

/** Sections on a band of their own (color, image or full width): the others share evenly spaced groups. */
const isBand = (section: HomeSection) =>
  ['hero', 'slideshow', 'reviews', 'faq', 'marquee'].includes(section.type) || (section.type === 'text' && section.style === 'band');

/** In the editor's preview only: a note for the admin, such as in place of a section that customers do not see. */
function Placeholder({ children }: { children: ReactNode }) {
  return (
    <div lang="ar" dir="rtl" className="container-page">
      <p className="rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 px-6 py-8 text-center text-sm text-zinc-500">{children}</p>
    </div>
  );
}

const missing = (type: SectionType) => `قسم «${SECTION_LABELS[type].name}» لا يظهر للزبائن في هذه الصفحة: أكمل محتواه من لوحة التحكم.`;

/**
 * The sections of the home page, in the order chosen in the admin panel. Texts are shown in the visitor's language
 * (`content`); a text not written in it shows the store's ready one where there is one. Hidden sections, and those
 * with nothing to show, are left out (in the editor's preview, `preview`, a note takes their place).
 */
export function HomeSections({
  home,
  locale,
  content,
  t,
  items,
  preview,
  storeName,
  guaranteeDays,
}: {
  home: HomeSettings;
  locale: Locale;
  content: ContentLocale;
  t: Messages;
  /** The store's products with their prices in the visitor's country. */
  items: Item[];
  preview: boolean;
  /** Name of the store in the visitor's language, the page's hidden title when no banner has one. */
  storeName: string;
  /** The store's guarantee, written in the ready questions. */
  guaranteeDays: number;
}) {
  const own = (text: LocalizedText) => trOwn(text, content);
  const href = (link: string) => (link ? storeHref(link, locale) : '');
  const arrows = { previous: t.page.previous, next: t.page.next };
  // The first banner holds the page's main title (h1), the first products section the #products anchor of the buttons.
  let hasHeading = false;
  let hasProductsAnchor = false;

  const card = ({ product, pricing }: Item) => (
    <ProductCard
      locale={content}
      href={`/${locale}/p/${product.slug}`}
      name={tr(product.name, content)}
      image={product.images[0]}
      price={pricing.price}
      comparePrice={pricing.comparePrice}
      currency={pricing.currency}
      cta={t.product.orderNow}
      soldOut={product.trackStock && product.stock <= 0 ? t.product.outOfStock : null}
      rating={reviewStats(product, content)}
    />
  );

  function render(section: HomeSection): ReactNode {
    switch (section.type) {
      case 'hero': {
        const ownTitle = own(section.title);
        const title = ownTitle || t.hero.title;
        const text = own(section.text) || (ownTitle ? '' : t.hero.subtitle);
        const featured = section.image ? null : (items.find((item) => item.product.id === section.product) ?? items[0]);
        const picture = Boolean(section.image || featured);
        // A wide banner puts its own image across the whole width, under the text, on every screen.
        const wide = section.wide && Boolean(section.image);
        const Heading = hasHeading ? 'h2' : 'h1';
        hasHeading = true;
        return (
          <section className="relative overflow-hidden bg-linear-to-b from-brand-50 via-white to-white">
            <div className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-brand-100/60 blur-3xl" />
            <div className={cn('container-page relative grid items-center gap-10 py-12 lg:py-20', wide ? 'text-center' : picture ? 'lg:grid-cols-2' : 'max-w-3xl text-center')}>
              <div>
                {section.showBadge ? (
                  <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-semibold text-brand-700 shadow-sm ring-1 ring-brand-200">
                    <Banknote className="size-4" />
                    {own(section.badge) || t.hero.badge}
                  </span>
                ) : null}
                <Heading className="text-4xl leading-tight font-bold tracking-tight text-balance text-zinc-900 sm:text-5xl">{title}</Heading>
                {text ? <p className={cn('mt-4 max-w-xl text-lg leading-relaxed whitespace-pre-line text-zinc-600', (!picture || wide) && 'mx-auto')}>{text}</p> : null}
                {section.link || section.stars ? (
                  <div className={cn('mt-8 flex flex-wrap items-center gap-4', (!picture || wide) && 'justify-center')}>
                    {section.link ? (
                      <a href={href(section.link)} className={buttonClass('primary', 'lg', 'px-8')}>
                        {own(section.button) || t.hero.cta}
                      </a>
                    ) : null}
                    {section.stars ? (
                      <span className="flex items-center gap-1 text-sm text-zinc-500">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <Star key={i} className="size-4 fill-amber-400 text-amber-400" />
                        ))}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {section.image ? (
                <a href={href(section.link) || undefined} className={cn('relative mx-auto block w-full', wide ? 'max-w-5xl' : 'max-w-md')}>
                  <span
                    className={cn(
                      'block overflow-hidden rounded-[2rem] bg-white shadow-2xl ring-1 shadow-brand-900/10 ring-zinc-200',
                      wide ? 'aspect-4/3 sm:aspect-16/9' : 'aspect-square',
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={section.image}
                      alt={title}
                      className={cn('size-full object-cover', section.mobileImage && 'max-sm:hidden')}
                    />
                    {section.mobileImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={section.mobileImage} alt={title} className="size-full object-cover sm:hidden" />
                    ) : null}
                  </span>
                </a>
              ) : featured ? (
                <Link href={`/${locale}/p/${featured.product.slug}`} className="group relative mx-auto w-full max-w-md">
                  <div className="aspect-square overflow-hidden rounded-[2rem] bg-white shadow-2xl ring-1 shadow-brand-900/10 ring-zinc-200">
                    {featured.product.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={featured.product.images[0]}
                        alt={tr(featured.product.name, content)}
                        className="size-full object-cover transition duration-700 group-hover:scale-105"
                      />
                    ) : null}
                  </div>
                  <div className="absolute -bottom-5 start-6 rounded-2xl bg-white px-4 py-3 shadow-xl ring-1 ring-zinc-200">
                    <p className="text-sm font-semibold text-zinc-900">{tr(featured.product.name, content)}</p>
                    <p className="text-lg font-bold text-brand-700">{formatMoney(featured.pricing.price, featured.pricing.currency, content)}</p>
                  </div>
                </Link>
              ) : null}
            </div>
          </section>
        );
      }

      case 'slideshow': {
        const slides = section.slides
          .filter((slide) => slide.image)
          .map((slide) => ({
            image: slide.image,
            mobileImage: slide.mobileImage,
            title: own(slide.title),
            text: own(slide.text),
            button: own(slide.button),
            href: href(slide.link),
          }));
        if (slides.length === 0) return null;
        return <Slideshow slides={slides} size={section.size} align={section.align} overlay={section.overlay} autoplay={section.autoplay} labels={arrows} />;
      }

      case 'trust': {
        const cards = section.items.map((item) => ({ icon: item.icon, title: own(item.title), text: own(item.text) })).filter((item) => item.title);
        return (
          <section className="container-page">
            <TrustBadges t={t.trust} items={cards} />
          </section>
        );
      }

      case 'products': {
        const chosen = section.products.length > 0 ? section.products.flatMap((id) => items.filter((item) => item.product.id === id)) : items;
        const list = section.limit ? chosen.slice(0, section.limit) : chosen;
        // Chosen products that are no longer sold: the section disappears. No product at all: the store says so.
        if (list.length === 0 && items.length > 0) return null;
        const ownTitle = own(section.title);
        const subtitle = own(section.text) || (ownTitle ? '' : t.home.productsSubtitle);
        const anchor = !hasProductsAnchor;
        hasProductsAnchor = true;
        return (
          <section id={anchor ? 'products' : undefined} className="container-page scroll-mt-20">
            <div className="mb-8">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{ownTitle || t.home.products}</h2>
              {subtitle ? <p className="mt-1 text-zinc-500">{subtitle}</p> : null}
            </div>
            {list.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-zinc-500">{t.home.empty}</p>
            ) : section.layout === 'carousel' ? (
              <Carousel t={arrows} className="-mx-4 scroll-px-4 gap-3 px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:gap-6 sm:px-0">
                {list.map((item) => (
                  <li key={item.product.id} className={cn('grid w-[46%] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/2)]', CAROUSEL_WIDTH[section.columns])}>
                    {card(item)}
                  </li>
                ))}
              </Carousel>
            ) : (
              <div className={cn('grid grid-cols-2 gap-3 sm:gap-6', GRID_COLUMNS[section.columns])}>
                {list.map((item) => (
                  <Fragment key={item.product.id}>{card(item)}</Fragment>
                ))}
              </div>
            )}
          </section>
        );
      }

      case 'imageText': {
        if (!section.image) return null;
        const title = own(section.title);
        const text = own(section.text);
        const button = section.link ? own(section.button) : '';
        const hasText = Boolean(title || text || button);
        return (
          <section className={cn('container-page grid items-center gap-8 lg:gap-14', hasText && 'lg:grid-cols-2')}>
            <div className={cn('overflow-hidden rounded-3xl bg-zinc-100', section.side === 'end' && 'lg:order-last')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={section.image} alt={title} loading="lazy" className="h-auto w-full object-cover" />
            </div>
            {hasText ? (
              <div>
                {title ? <SectionTitle>{title}</SectionTitle> : null}
                {text ? <p className={cn('text-lg leading-relaxed whitespace-pre-line text-zinc-600', title && 'mt-4')}>{text}</p> : null}
                {button ? (
                  <a href={href(section.link)} className={buttonClass('primary', 'lg', 'mt-7 px-8')}>
                    {button}
                  </a>
                ) : null}
              </div>
            ) : null}
          </section>
        );
      }

      case 'banners': {
        const banners = section.items.filter((banner) => banner.image);
        if (banners.length === 0) return null;
        const title = own(section.title);
        return (
          <section className="container-page">
            {title ? <SectionTitle className="mb-8 text-center">{title}</SectionTitle> : null}
            <div className={cn('grid gap-3 sm:gap-5', BANNER_COLUMNS[banners.length])}>
              {banners.map((banner, i) => {
                const caption = own(banner.title);
                const body = (
                  <>
                    <span className="block overflow-hidden rounded-2xl bg-zinc-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={banner.image} alt={caption} loading="lazy" className="w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                    </span>
                    {caption ? <span className="mt-3 block text-center font-semibold text-zinc-900">{caption}</span> : null}
                  </>
                );
                return banner.link ? (
                  <a key={i} href={href(banner.link)} className="group block">
                    {body}
                  </a>
                ) : (
                  <div key={i}>{body}</div>
                );
              })}
            </div>
          </section>
        );
      }

      case 'features': {
        const features = section.items.map((item) => ({ icon: item.icon, title: own(item.title), text: own(item.text) })).filter((item) => item.title);
        return features.length > 0 ? <Features title={own(section.title) || t.page.featuresTitle} items={features} /> : null;
      }

      case 'reviews': {
        const reviews = shownReviews(section.items, content).map(({ name, photo, rating, text }) => ({ name, photo, rating, text }));
        if (reviews.length === 0) return null;
        const rating = (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1);
        return (
          <Reviews
            title={own(section.title) || t.page.reviews}
            rating={rating}
            count={plural(t.page.reviewCount, reviews.length, content)}
            reviews={reviews}
            arrows={arrows}
          />
        );
      }

      case 'faq': {
        const questions = section.items.map((item) => ({ q: own(item.q), a: own(item.a) })).filter((item) => item.q && item.a);
        const days = plural(t.page.days, guaranteeDays, content);
        const ready = t.faq.map((item) => ({ q: item.q, a: fmt(item.a, { days }) }));
        return <FaqBand title={own(section.title) || t.product.faq} items={questions.length > 0 ? questions : ready} />;
      }

      case 'video': {
        const videos = section.videos.map(parseVideo).filter((video) => video !== null);
        if (videos.length === 0) return null;
        const title = own(section.title) || t.page.videos;
        return (
          <section className="container-page">
            <SectionTitle className="mb-7 text-center">{title}</SectionTitle>
            <Videos videos={videos} wide={section.shape === 'wide'} t={{ title, sound: t.page.sound, ...arrows }} />
          </section>
        );
      }

      case 'marquee': {
        const phrases = splitLines(own(section.text));
        return <MovingBand phrases={phrases.length > 0 ? phrases : t.announcement.split('•').map((phrase) => `✦ ${phrase.trim()}`)} />;
      }

      case 'text': {
        const ownTitle = own(section.title);
        const title = ownTitle || t.page.ctaTitle;
        const text = own(section.text) || (ownTitle ? '' : t.page.ctaText);
        const button = section.link ? own(section.button) || t.hero.cta : '';
        if (section.style === 'band') {
          return (
            <section className="bg-linear-to-br from-brand-600 to-brand-800 py-14 text-center text-white sm:py-16">
              <div className="container-page max-w-2xl">
                <SectionTitle>{title}</SectionTitle>
                {text ? <p className="mt-3 text-lg leading-relaxed whitespace-pre-line text-white/85">{text}</p> : null}
                {button ? (
                  <a
                    href={href(section.link)}
                    className="mt-7 inline-flex h-14 items-center justify-center rounded-xl bg-white px-10 text-lg font-bold text-brand-700 shadow-lg shadow-black/10 transition hover:bg-brand-50"
                  >
                    {button}
                  </a>
                ) : null}
              </div>
            </section>
          );
        }
        return (
          <section className="container-page max-w-2xl text-center">
            <SectionTitle>{title}</SectionTitle>
            {text ? <p className="mt-3 text-lg leading-relaxed whitespace-pre-line text-zinc-600">{text}</p> : null}
            {button ? (
              <a href={href(section.link)} className={buttonClass('primary', 'lg', 'mt-7 px-10')}>
                {button}
              </a>
            ) : null}
          </section>
        );
      }

      case 'countdown':
        return section.ends && Date.parse(section.ends) > Date.now() ? (
          <section className="container-page max-w-3xl">
            <Countdown ends={section.ends} title={own(section.title) || t.page.countdown} units={t.page.units} />
          </section>
        ) : null;

      case 'steps':
        return <Steps title={own(section.title) || t.page.stepsTitle} steps={[t.page.stepOrder, ...t.thanks.steps]} />;
    }
  }

  // Bands stand alone; the sections between two bands share one evenly spaced group.
  const groups: { band: boolean; afterHero: boolean; parts: ReactNode[] }[] = [];
  let previous: HomeSection | null = null;
  for (const section of home.sections) {
    if (section.hidden) continue;
    const node = render(section);
    if (!node && !preview) continue;
    const band = Boolean(node) && isBand(section);
    const part = (
      <div key={section.id} id={sectionAnchor(section.id)} data-section-id={preview ? section.id : undefined} className="scroll-mt-20">
        {node ?? <Placeholder>{missing(section.type)}</Placeholder>}
      </div>
    );
    const last = groups.at(-1);
    if (!band && last && !last.band) last.parts.push(part);
    else groups.push({ band, afterHero: previous?.type === 'hero', parts: [part] });
    previous = band ? section : null;
  }

  return (
    <>
      {hasHeading ? null : <h1 className="sr-only">{storeName}</h1>}
      {groups.map((group, i) =>
        group.band ? (
          <Fragment key={i}>{group.parts}</Fragment>
        ) : (
          <div key={i} className={cn('space-y-14 pb-14 lg:space-y-20 lg:pb-20', group.afterHero ? 'pt-6 lg:pt-8' : 'pt-14 lg:pt-20')}>
            {group.parts}
          </div>
        ),
      )}
      {preview && groups.length === 0 ? <Placeholder>الصفحة فارغة: أضف قسماً من لوحة التحكم.</Placeholder> : null}
    </>
  );
}
