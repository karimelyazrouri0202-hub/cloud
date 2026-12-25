import { Banknote, Check, CircleCheck, MousePointerClick, PhoneCall, Plus, Quote, Star, Truck, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Stars } from '@/components/shop/stars';
import { imageAt, imageSet } from '@/lib/image-size';
import { isBullet, splitIcon, splitLines, stripBullet } from '@/lib/product-page';
import { cn } from '@/lib/utils';
import { Carousel } from './gallery';

/** Parts of the product page that need no JavaScript. Their texts arrive in the visitor's language. */

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn('text-3xl leading-tight font-bold tracking-tight text-balance rtl:leading-snug rtl:tracking-normal sm:text-4xl', className)}>
      {children}
    </h2>
  );
}

/**
 * Text typed in the admin panel. Lines starting with ✓ - • * become a checklist, two or more lines
 * with | a table (the first one is its header), other lines are paragraphs.
 */
export function TextBlocks({ text }: { text: string }) {
  const blocks: { type: 'p' | 'ul' | 'table'; lines: string[] }[] = [];
  for (const line of splitLines(text)) {
    const type = isBullet(line) ? 'ul' : line.includes('|') ? 'table' : 'p';
    const last = blocks.at(-1);
    if (type !== 'p' && last?.type === type) last.lines.push(line);
    else blocks.push({ type, lines: [line] });
  }
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-zinc-700">
      {blocks.map((block, i) => {
        if (block.type === 'ul') {
          return (
            <ul key={i} className="space-y-2">
              {block.lines.map((line, j) => (
                <li key={j} className="flex items-start gap-2.5">
                  <CircleCheck className="mt-0.5 size-5 shrink-0 text-brand-600" />
                  {stripBullet(line)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'p' || block.lines.length < 2) return <p key={i}>{block.lines[0]}</p>;
        const [head, ...rows] = block.lines.map((line) => line.split('|').map((cell) => cell.trim()));
        return (
          <div key={i} className="overflow-x-auto rounded-xl border border-brand-200">
            <table className="w-full text-center text-sm">
              <thead className="bg-brand-100 text-zinc-900">
                <tr>
                  {head.map((cell, j) => (
                    <th key={j} className="px-3 py-2.5 font-semibold">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {rows.map((row, j) => (
                  <tr key={j}>
                    {head.map((_, k) => (
                      <td key={k} className="px-3 py-2.5">
                        {row[k]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/** Short benefits under the title: "🐾 …". Lines without an emoji get a check mark. */
export function Benefits({ lines }: { lines: string[] }) {
  return (
    <ul className="space-y-2.5">
      {lines.map((line, i) => {
        const { icon, text } = splitIcon(line);
        return (
          <li key={i} className="flex items-start gap-2.5 leading-relaxed text-zinc-800">
            <span className="grid h-[1.625em] w-6 shrink-0 place-items-center" aria-hidden>
              {icon || <CircleCheck className="size-5 text-brand-600" />}
            </span>
            {text}
          </li>
        );
      })}
    </ul>
  );
}

/** A title that opens its text on tap. */
export function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group border-b border-zinc-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4.5 font-semibold text-zinc-900">
        {title}
        <Plus className="size-5 shrink-0 transition-transform group-open:rotate-45" />
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

/** Questions and answers on a band in the page's color. */
export function FaqBand({ title, items }: { title: string; items: { q: string; a: string }[] }) {
  return (
    <section className="bg-brand-700 py-14 text-white sm:py-16">
      <div className="container-page max-w-3xl">
        <SectionTitle className="mb-8 text-center">{title}</SectionTitle>
        <div className="border-t border-white/30">
          {items.map((item, i) => (
            <details key={i} className="group border-b border-white/30">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4.5 font-semibold">
                {item.q}
                <Plus className="size-5 shrink-0 transition-transform group-open:rotate-45" />
              </summary>
              <p className="pb-5 text-[15px] leading-relaxed whitespace-pre-line text-white/90">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Title and text beside something: an image, the before/after slider, the comparison table. */
export function SplitSection({
  title,
  text,
  flip,
  children,
}: {
  title: string;
  text: string;
  /** Puts the text after the image on computers. Phones always show the text first. */
  flip?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="container-page grid items-center gap-7 lg:grid-cols-2 lg:gap-14">
      {title || text ? (
        <div className={cn(flip && 'lg:order-last')}>
          {title ? <SectionTitle>{title}</SectionTitle> : null}
          {text ? <p className="mt-3 leading-relaxed whitespace-pre-line text-zinc-600">{text}</p> : null}
        </div>
      ) : null}
      <div className={cn(!title && !text && 'mx-auto w-full max-w-xl lg:col-span-2')}>{children}</div>
    </section>
  );
}

/** Centered title and text above one large image. */
export function WideImage({ title, text, image }: { title: string; text: string; image: string }) {
  return (
    <section className="container-page text-center">
      {title ? <SectionTitle>{title}</SectionTitle> : null}
      {text ? <p className="mx-auto mt-3 max-w-2xl leading-relaxed whitespace-pre-line text-zinc-600">{text}</p> : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...imageSet(image, '(min-width: 1024px) 1200px, 75vw')} src={image} alt={title} loading="lazy" className={cn('mx-auto w-full rounded-2xl', (title || text) && 'mt-7')} />
    </section>
  );
}

type Review = { name: string; photo: string; rating: number; text: string };

/** Customer's photo in a round frame, or the first letter of their name. */
function ReviewPhoto({ name, photo }: { name: string; photo: string }) {
  const inner = 'size-20 rounded-full ring-4 ring-white';
  return (
    <span className="absolute -top-11 left-1/2 -translate-x-1/2 rounded-full bg-linear-to-b from-brand-300 to-brand-700 p-[3px] shadow-lg shadow-brand-900/20">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageAt(photo, 160)} alt="" loading="lazy" className={cn(inner, 'bg-white object-cover')} />
      ) : (
        <span aria-hidden className={cn(inner, 'grid place-items-center bg-brand-600 text-3xl font-bold text-white')}>
          {[...name.trim()][0]?.toUpperCase()}
        </span>
      )}
    </span>
  );
}

/** Average rating and the customers' reviews, one card each. */
export function Reviews({
  title,
  rating,
  count,
  reviews,
  arrows,
}: {
  title: string;
  /** Average, e.g. "4.8". */
  rating: string;
  /** Number of reviews in words, e.g. "12 reviews". */
  count: string;
  reviews: Review[];
  arrows: { previous: string; next: string };
}) {
  return (
    <section id="reviews" className="scroll-mt-20 bg-brand-50 pt-14 pb-6 sm:pt-16 sm:pb-8">
      <div className="container-page">
        <div className="flex flex-col items-center text-center">
          <SectionTitle>{title}</SectionTitle>
          <div className="mt-4 flex items-center gap-3">
            <span className="text-5xl leading-none font-bold text-zinc-900">{rating}</span>
            <span className="flex flex-col items-start gap-1">
              <Stars rating={Number(rating)} label={`${rating}/5`} className="text-xl" />
              <span className="text-sm text-zinc-600">{count}</span>
            </span>
          </div>
        </div>
        {/* On phones the row reaches the edges of the screen; the padding leaves room for the shadows. */}
        <Carousel
          t={arrows}
          inset
          className={cn(
            '-mx-4 scroll-px-4 gap-5 px-4 pb-12 sm:mx-0',
            reviews.length === 1 && 'justify-center',
            reviews.length === 2 && 'sm:justify-center',
            reviews.length === 3 && 'lg:justify-center',
          )}
        >
          {reviews.map((review, i) => (
            <li key={i} className="w-[84%] shrink-0 snap-start pt-16 sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)]">
              <figure className="relative flex h-full flex-col items-center rounded-3xl border border-zinc-200/70 bg-white px-6 pt-14 pb-7 text-center shadow-[0_18px_40px_-24px_rgba(16,24,40,0.4)]">
                <ReviewPhoto name={review.name} photo={review.photo} />
                <Quote aria-hidden className="absolute end-5 top-5 size-9 fill-brand-100 text-brand-100 rtl:-scale-x-100" />
                {/* dir="auto": an Arabic name on an English page (or the reverse) keeps its own direction. */}
                <figcaption dir="auto" className="font-bold text-zinc-900">
                  {review.name}
                </figcaption>
                <Stars rating={review.rating} label={`${review.rating}/5`} className="mt-1.5 text-lg" />
                <blockquote dir="auto" className="mt-4 text-[15px] leading-relaxed whitespace-pre-line text-zinc-600">
                  {review.text}
                </blockquote>
              </figure>
            </li>
          ))}
        </Carousel>
      </div>
    </section>
  );
}

/** Cards with an emoji, a title and a short text. A last row that is not full stays in the middle. */
export function Features({ title, items }: { title: string; items: { icon: string; title: string; text: string }[] }) {
  const four = items.length === 4 || items.length >= 7;
  return (
    <section className="container-page">
      <SectionTitle className="mb-8 text-center">{title}</SectionTitle>
      <ul className="flex flex-wrap justify-center gap-3 sm:gap-5">
        {items.map((item, i) => (
          <li
            key={i}
            className={cn(
              'flex w-[calc((100%-0.75rem)/2)] flex-col items-center rounded-2xl bg-brand-50 px-3 py-6 text-center sm:w-[calc((100%-1.25rem)/2)] sm:px-6 sm:py-8',
              four ? 'lg:w-[calc((100%-3.75rem)/4)]' : 'lg:w-[calc((100%-2.5rem)/3)]',
            )}
          >
            <span className="grid size-14 place-items-center overflow-hidden rounded-full bg-white text-2xl shadow-sm ring-1 ring-brand-100" aria-hidden>
              {/* An icon the owner uploaded is an address; anything else is the emoji they picked. */}
              {item.icon.startsWith('/') || item.icon.startsWith('http') ? (
                <img src={item.icon} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                item.icon || <CircleCheck className="size-7 text-brand-600" />
              )}
            </span>
            <h3 className="mt-4 font-bold text-zinc-900 sm:text-lg">{item.title}</h3>
            {item.text ? <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-zinc-600 sm:text-[15px]">{item.text}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

const STEP_ICONS = [MousePointerClick, PhoneCall, Truck, Banknote];

/** How ordering works, from the order form to paying at the door. */
export function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <section className="container-page">
      <SectionTitle className="mb-10 text-center">{title}</SectionTitle>
      <ol className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
        {steps.map((step, i) => {
          const Icon = STEP_ICONS[i] ?? CircleCheck;
          return (
            <li key={i} className="relative flex flex-col items-center rounded-2xl border border-zinc-200 bg-white px-3 pt-8 pb-5 text-center sm:px-5">
              <span className="absolute -top-4 left-1/2 grid size-8 -translate-x-1/2 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white ring-4 ring-white">
                {i + 1}
              </span>
              <span className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                <Icon className="size-7" />
              </span>
              <p className="mt-3 text-sm leading-relaxed font-semibold text-zinc-800 sm:text-[15px]">{step}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Band in the page's color with the order button. */
export function CtaBand({ title, text, cta }: { title: string; text: string; cta: string | null }) {
  return (
    <section className="bg-linear-to-br from-brand-600 to-brand-800 py-14 text-center text-white sm:py-16">
      <div className="container-page max-w-2xl">
        <SectionTitle>{title}</SectionTitle>
        {text ? <p className="mt-3 text-lg leading-relaxed whitespace-pre-line text-white/85">{text}</p> : null}
        {cta ? (
          <a
            href="#order"
            className="mt-7 inline-flex h-14 items-center justify-center rounded-xl bg-white px-10 text-lg font-bold text-brand-700 uppercase shadow-lg shadow-black/10 transition hover:bg-brand-50"
          >
            {cta}
          </a>
        ) : null}
      </div>
    </section>
  );
}

/** Other products of the store, as cards (<li>). A last row that is not full stays in the middle. */
export function Related({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="container-page">
      <SectionTitle className="mb-8 text-center">{title}</SectionTitle>
      <ul className="flex flex-wrap justify-center gap-3 sm:gap-6 [&>li]:grid [&>li]:w-[calc((100%-0.75rem)/2)] sm:[&>li]:w-[calc((100%-1.5rem)/2)] lg:[&>li]:w-[calc((100%-4.5rem)/4)]">
        {children}
      </ul>
    </section>
  );
}

/** Point on a circle around the middle of the gold seal, drawn in a 200 × 200 box. */
const sealPoint = (radius: number, degrees: number) =>
  [Math.cos, Math.sin].map((f) => Number((100 + radius * f((degrees * Math.PI) / 180)).toFixed(1)));
/** Outline of the seal: 36 small teeth. */
const SEAL = Array.from({ length: 72 }, (_, i) => sealPoint(i % 2 ? 91 : 99, i * 5).join(',')).join(' ');
/** Three stars on each side of the seal. */
const SEAL_STARS = [-16, 0, 16, 164, 180, 196].map((degrees) => sealPoint(74, degrees));

/** Gold seal with the number of days, a promise and an order button. */
export function Guarantee({
  seal,
  image,
  title,
  text,
  cta,
}: {
  seal: { word: string; number: number; unit: string };
  /** Own picture of the guarantee, shown in place of the gold seal. */
  image: string;
  title: string;
  text: string;
  cta: string | null;
}) {
  return (
    <section className="container-page flex max-w-3xl flex-col items-center text-center">
      {image ? (
        <img src={image} alt={title} loading="lazy" className="w-full max-w-sm rounded-2xl" />
      ) : (
      <div className="relative grid size-52 place-items-center" aria-hidden>
        <svg viewBox="0 0 200 200" className="absolute inset-0 drop-shadow-lg">
          <defs>
            <linearGradient id="seal-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fbe7a1" />
              <stop offset="0.45" stopColor="#e2ac3a" />
              <stop offset="0.6" stopColor="#f9dd83" />
              <stop offset="1" stopColor="#b77c15" />
            </linearGradient>
          </defs>
          <polygon points={SEAL} fill="url(#seal-gold)" />
          <circle cx="100" cy="100" r="85" fill="url(#seal-gold)" stroke="#101828" strokeWidth="3" />
          <circle cx="100" cy="100" r="64" fill="#101828" />
          {SEAL_STARS.map(([x, y], i) => (
            <Star key={i} x={x - 5} y={y - 5} size={10} fill="#101828" stroke="none" />
          ))}
        </svg>
        <div className="relative flex flex-col items-center leading-none font-bold text-amber-300">
          <span
            className={cn(
              'bg-linear-to-b from-amber-100 to-amber-400 bg-clip-text text-transparent',
              seal.number > 99 ? 'text-4xl' : 'text-6xl',
            )}
          >
            {seal.number}
          </span>
          <span className="mt-1 mb-3 text-lg">{seal.unit}</span>
        </div>
        <span className="absolute bottom-0 rounded-lg border-2 border-amber-400 bg-[#101828] px-4 py-1.5 text-sm font-bold text-amber-300 uppercase">
          {seal.word}
        </span>
      </div>
      )}
      <SectionTitle className="mt-6">{title}</SectionTitle>
      <p className="mt-3 leading-relaxed text-zinc-600">{text}</p>
      {cta ? (
        <a
          href="#order"
          className="mt-6 inline-flex h-14 items-center justify-center rounded-xl bg-brand-600 px-10 text-lg font-bold text-white uppercase shadow-lg shadow-brand-600/25 transition hover:bg-brand-700"
        >
          {cta}
        </a>
      ) : null}
    </section>
  );
}

/** "Ours ✓, others ✗", one row per benefit. */
export function CompareTable({ ours, others, rows }: { ours: string; others: string; rows: string[] }) {
  return (
    <table className="w-full border-separate border-spacing-0 text-center">
      <thead>
        <tr className="text-sm font-bold text-zinc-900">
          <td className="w-[56%]" />
          <th scope="col" className="px-1 pb-3">
            {ours}
          </th>
          <th scope="col" className="px-1 pb-3">
            {others}
          </th>
        </tr>
      </thead>
      <tbody className="rounded-2xl shadow-lg shadow-zinc-900/10">
        {rows.map((row, i) => {
          const line = i > 0 && 'border-t';
          return (
            <tr key={i}>
              <th
                scope="row"
                className={cn(
                  'border-white/40 bg-brand-700 px-3 py-4 text-sm font-semibold text-white sm:px-5 sm:text-[15px]',
                  line,
                  i === 0 && 'rounded-ss-2xl',
                  i === rows.length - 1 && 'rounded-es-2xl',
                )}
              >
                {row}
              </th>
              <td className={cn('border-brand-100 bg-white', line)}>
                <Check className="mx-auto size-6 text-emerald-600" strokeWidth={3} aria-label="✓" />
              </td>
              <td className={cn('border-brand-100 bg-white', line, i === 0 && 'rounded-se-2xl', i === rows.length - 1 && 'rounded-ee-2xl')}>
                <X className="mx-auto size-6 text-zinc-900" strokeWidth={2.5} aria-label="✗" />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * Wavy shape for a band. Each edge is one wave: [middle, swing], in % of the band's height.
 * It cuts a colored box because Chrome sometimes left out the same shape drawn as an SVG after scrolling.
 */
function wave(top: [number, number], bottom: [number, number]): string {
  const edge = ([middle, swing]: [number, number]) =>
    Array.from({ length: 41 }, (_, i) => `${i * 2.5}% ${(middle + swing * Math.cos((i / 40 - 0.26) * 2 * Math.PI)).toFixed(1)}%`);
  return `polygon(${[...edge(top), ...edge(bottom).reverse()].join(',')})`;
}
const LIGHT_WAVE = wave([15, 15], [89, -11]);
const MAIN_WAVE = wave([21, 11], [81.5, -12]);

/** Wavy band with phrases that keep moving in the reading direction. */
export function MovingBand({ phrases }: { phrases: string[] }) {
  // Each half must be wider than the screen: the animation moves by one half, then starts again.
  const half = Array.from({ length: Math.ceil(12 / phrases.length) }, () => phrases).flat();
  return (
    <section className="relative h-44 overflow-hidden" aria-label={phrases.join(' · ')}>
      <div aria-hidden style={{ clipPath: LIGHT_WAVE }} className="absolute inset-0 bg-brand-200" />
      <div aria-hidden style={{ clipPath: MAIN_WAVE }} className="absolute inset-0 bg-brand-600" />
      <div
        aria-hidden
        style={{ animationDuration: `${half.length * 4}s` }}
        className="absolute inset-y-0 start-0 flex w-max animate-marquee items-center font-bold whitespace-nowrap text-white uppercase motion-reduce:animate-none rtl:[--marquee-to:50%]"
      >
        {[...half, ...half].map((phrase, i) => (
          <span key={i} className="pe-11">
            {phrase}
          </span>
        ))}
      </div>
    </section>
  );
}
