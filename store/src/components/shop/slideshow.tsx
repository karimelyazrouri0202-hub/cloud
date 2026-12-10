'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowButton } from '@/app/[locale]/p/[slug]/gallery';
import { cn } from '@/lib/utils';

/** A slide with its texts in the visitor's language. `href`: where its button, or the whole slide, leads. */
export type SlideView = { image: string; mobileImage: string; title: string; text: string; button: string; href: string };
type Size = 'small' | 'medium' | 'large';

/** Shape of the slides on computers: 1920×640, 1920×800 and 1920×1080 images fill them. */
const DESKTOP_ASPECT: Record<Size, string> = { small: 'sm:aspect-[3/1]', medium: 'sm:aspect-[12/5]', large: 'sm:aspect-video' };
/** Shape on phones when no slide has a phone image: the computer image, cut less. */
const PHONE_ASPECT: Record<Size, string> = { small: 'aspect-video', medium: 'aspect-[4/3]', large: 'aspect-square' };
const OVERLAY: Record<number, string> = { 0: '', 20: 'bg-black/20', 40: 'bg-black/40', 60: 'bg-black/60' };
const ALIGN = { start: 'items-start text-start', center: 'items-center text-center', end: 'items-end text-end' } as const;

/**
 * Wide images that change by themselves every `autoplay` seconds (0 = only by swiping, the arrows or the dots).
 * The change stops while the pointer is over them, while the tab is hidden, and for visitors who reduce motion.
 */
export function Slideshow({
  slides,
  size,
  align,
  overlay,
  autoplay,
  labels,
}: {
  slides: SlideView[];
  size: Size;
  align: keyof typeof ALIGN;
  overlay: number;
  autoplay: number;
  labels: { previous: string; next: string };
}) {
  const track = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  // Phone images are taller (1080×1350): when there are some, every slide takes their shape on phones.
  const phoneImages = slides.some((slide) => slide.mobileImage);

  // The slide in view follows the scroll position, swipes included. scrollLeft is negative in right-to-left pages.
  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const update = () => setCurrent(Math.round(Math.abs(box.scrollLeft) / Math.max(1, box.clientWidth)));
    box.addEventListener('scroll', update, { passive: true });
    return () => box.removeEventListener('scroll', update);
  }, []);

  function go(index: number) {
    const box = track.current;
    if (!box) return;
    const sign = getComputedStyle(box).direction === 'rtl' ? -1 : 1;
    box.scrollTo({ left: sign * ((index + count) % count) * box.clientWidth, behavior: 'smooth' });
  }

  // Restarted after every change, so that a slide chosen by hand stays the full time.
  useEffect(() => {
    if (!autoplay || count < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => {
      if (!document.hidden) go(current + 1);
    }, autoplay * 1000);
    return () => clearTimeout(timer);
  });

  return (
    <section
      aria-roledescription="carousel"
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <ul ref={track} className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden">
        {slides.map((slide, i) => {
          const hasText = slide.title || slide.text || (slide.button && slide.href);
          const picture = (
            <picture>
              {slide.mobileImage ? <source media="(max-width: 639px)" srcSet={slide.mobileImage} /> : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={slide.image}
                alt={slide.title}
                loading={i === 0 ? 'eager' : 'lazy'}
                fetchPriority={i === 0 ? 'high' : undefined}
                className="absolute inset-0 size-full object-cover"
              />
            </picture>
          );
          return (
            <li
              key={i}
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}`}
              className={cn(
                'relative max-h-[85vh] w-full shrink-0 snap-start overflow-hidden bg-zinc-100',
                phoneImages ? 'aspect-[4/5]' : PHONE_ASPECT[size],
                DESKTOP_ASPECT[size],
              )}
            >
              {/* Without a button, the whole slide is the link. */}
              {slide.href && !slide.button ? (
                <a href={slide.href} aria-label={slide.title || undefined} className="absolute inset-0">
                  {picture}
                </a>
              ) : (
                picture
              )}
              {hasText ? (
                <div className={cn('pointer-events-none absolute inset-0 flex', OVERLAY[overlay])}>
                  <div className={cn('container-page flex flex-col justify-center pt-8 pb-12 text-white', ALIGN[align])}>
                    {slide.title ? (
                      <h2 className="max-w-2xl text-3xl leading-tight font-bold text-balance drop-shadow-sm sm:text-5xl rtl:leading-snug">
                        {slide.title}
                      </h2>
                    ) : null}
                    {slide.text ? (
                      <p className="mt-3 max-w-xl text-base leading-relaxed whitespace-pre-line text-white/90 drop-shadow-sm sm:text-lg">{slide.text}</p>
                    ) : null}
                    {slide.button && slide.href ? (
                      <a
                        href={slide.href}
                        className="pointer-events-auto mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-white px-8 font-bold text-zinc-900 shadow-lg transition hover:bg-zinc-100"
                      >
                        {slide.button}
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {count > 1 ? (
        <>
          <ArrowButton side="previous" label={labels.previous} onClick={() => go(current - 1)} className="hidden sm:grid" />
          <ArrowButton side="next" label={labels.next} onClick={() => go(current + 1)} className="hidden sm:grid" />
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${i + 1} / ${count}`}
                aria-current={i === current || undefined}
                onClick={() => go(i)}
                className={cn('h-2 rounded-full shadow transition-all', i === current ? 'w-6 bg-white' : 'w-2 bg-white/60 hover:bg-white/90')}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
