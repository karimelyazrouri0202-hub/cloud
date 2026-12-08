import { Banknote, Star } from 'lucide-react';
import Link from 'next/link';
import { Pixels } from '@/components/shop/pixels';
import { ProductCard } from '@/components/shop/product-card';
import { TrustBadges } from '@/components/shop/trust-badges';
import { buttonClass } from '@/components/ui';
import { defaultLocale, isLocale, tr } from '@/i18n';
import { getStorefrontProducts } from '@/lib/catalog';
import { getStoreText } from '@/lib/markets';
import { formatMoney } from '@/lib/money';
import { pagePixels } from '@/lib/pixels';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  // `content` is the text variant: the URL language, or the country's Arabic dialect on /ar.
  const { market, content, t } = await getStoreText(locale);
  const [items, pixels] = await Promise.all([getStorefrontProducts(market), pagePixels(market.country)]);
  const featured = items[0];

  return (
    <>
      {pixels.length > 0 ? <Pixels pixels={pixels} /> : null}
      <section className="relative overflow-hidden bg-linear-to-b from-brand-50 via-white to-white">
        <div className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-brand-100/60 blur-3xl" />
        <div className="container-page relative grid items-center gap-10 py-12 lg:grid-cols-2 lg:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-semibold text-brand-700 shadow-sm ring-1 ring-brand-200">
              <Banknote className="size-4" />
              {t.hero.badge}
            </span>
            <h1 className="mt-5 text-4xl leading-tight font-bold tracking-tight text-balance text-zinc-900 sm:text-5xl">
              {t.hero.title}
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-zinc-600">{t.hero.subtitle}</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a href="#products" className={buttonClass('primary', 'lg', 'px-8')}>
                {t.hero.cta}
              </a>
              <span className="flex items-center gap-1 text-sm text-zinc-500">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star key={i} className="size-4 fill-amber-400 text-amber-400" />
                ))}
              </span>
            </div>
          </div>
          {featured ? (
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
                <p className="text-lg font-bold text-brand-700">
                  {formatMoney(featured.pricing.price, featured.pricing.currency, content)}
                </p>
              </div>
            </Link>
          ) : null}
        </div>
      </section>

      <section className="container-page pt-6 pb-4">
        <TrustBadges t={t.trust} />
      </section>

      <section id="products" className="container-page scroll-mt-24 py-14">
        <div className="mb-8">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t.home.products}</h2>
          <p className="mt-1 text-zinc-500">{t.home.productsSubtitle}</p>
        </div>
        {items.length ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
            {items.map(({ product, pricing }) => (
              <ProductCard
                key={product.id}
                locale={content}
                href={`/${locale}/p/${product.slug}`}
                name={tr(product.name, content)}
                image={product.images[0]}
                price={pricing.price}
                comparePrice={pricing.comparePrice}
                currency={pricing.currency}
                cta={t.product.orderNow}
                soldOut={product.trackStock && product.stock <= 0 ? t.product.outOfStock : null}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-zinc-500">{t.home.empty}</p>
        )}
      </section>
    </>
  );
}
