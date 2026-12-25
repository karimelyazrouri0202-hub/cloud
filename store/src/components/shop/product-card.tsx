import Link from 'next/link';
import { Stars } from '@/components/shop/stars';
import { buttonClass } from '@/components/ui';
import type { ContentLocale } from '@/i18n';
import { imageSet } from '@/lib/image-size';
import { formatMoney } from '@/lib/money';

export function discountPercent(price: number, comparePrice: number | null): number {
  return comparePrice && comparePrice > price ? Math.round((1 - price / comparePrice) * 100) : 0;
}

export function ProductCard({
  locale,
  href,
  name,
  image,
  price,
  comparePrice,
  currency,
  cta,
  soldOut,
  rating,
}: {
  /** Language or Arabic dialect of the page (ar, ar-MA, fr…): used to format the price. */
  locale: ContentLocale;
  href: string;
  name: string;
  image?: string;
  price: number;
  comparePrice: number | null;
  currency: string;
  cta: string;
  soldOut?: string | null;
  /** The product's reviews in the page's language: shown as stars when there is at least one. */
  rating?: { average: number; count: number };
}) {
  const discount = discountPercent(price, comparePrice);
  return (
    <Link
      href={href}
      className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-zinc-200/60"
    >
      <div className="relative aspect-square overflow-hidden bg-zinc-100">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            {...imageSet(image, '(min-width: 1024px) 300px, 45vw')}
            src={image}
            alt={name}
            loading="lazy"
            className="size-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : null}
        {discount > 0 ? (
          <span dir="ltr" className="absolute start-3 top-3 rounded-full bg-rose-600 px-2.5 py-1 text-xs font-bold text-white">
            -{discount}%
          </span>
        ) : null}
        {soldOut ? (
          <span className="absolute inset-x-3 bottom-3 rounded-lg bg-zinc-900/80 py-1.5 text-center text-xs font-semibold text-white">
            {soldOut}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 font-semibold text-zinc-900">{name}</h3>
        {rating && rating.count > 0 ? (
          <span className="flex items-center gap-1.5 text-xs text-zinc-500">
            <Stars rating={rating.average} label={`${rating.average.toFixed(1)}/5`} className="text-sm" />
            <span dir="ltr">({rating.count})</span>
          </span>
        ) : null}
        {/* At the bottom, so the prices and buttons of a row of cards line up. */}
        <div className="mt-auto flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-bold text-zinc-900">{formatMoney(price, currency, locale)}</span>
          {comparePrice ? (
            <s className="text-sm text-zinc-400">{formatMoney(comparePrice, currency, locale)}</s>
          ) : null}
        </div>
        <span className={buttonClass('primary', 'md', 'mt-2 w-full')}>{cta}</span>
      </div>
    </Link>
  );
}
