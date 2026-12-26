'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { imageAt, imageSet, PHOTO_SIZES } from '@/lib/image-size';
import { cn } from '@/lib/utils';

/** Round arrow on the side of a gallery or carousel. It follows the reading direction of the page. */
export function ArrowButton({
  side,
  label,
  onClick,
  disabled,
  className,
}: {
  side: 'previous' | 'next';
  label: string;
  onClick: () => void;
  /** Hidden: there is nothing more on that side. */
  disabled?: boolean;
  className?: string;
}) {
  const Icon = side === 'previous' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'absolute top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white text-zinc-900 shadow-md transition hover:scale-105 disabled:opacity-0',
        side === 'previous' ? 'start-3' : 'end-3',
        className,
      )}
    >
      <Icon className="size-5 rtl:rotate-180" />
    </button>
  );
}

/**
 * Row of cards (<li>) that scrolls sideways: swipe on phones, arrows on computers when the cards do not all fit.
 * `inset` keeps the arrows beside the cards instead of over their edges, for cards with text.
 */
export function Carousel({
  children,
  t,
  inset,
  className,
}: {
  children: ReactNode;
  t: { previous: string; next: string };
  inset?: boolean;
  className?: string;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [view, setView] = useState({ overflows: false, atStart: true, atEnd: false });
  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const update = () => {
      const max = box.scrollWidth - box.clientWidth;
      // scrollLeft is 0 at the start, and negative in right-to-left pages.
      const position = Math.abs(box.scrollLeft);
      const next = { overflows: max > 1, atStart: position < 2, atEnd: position > max - 2 };
      setView((prev) => (prev.overflows === next.overflows && prev.atStart === next.atStart && prev.atEnd === next.atEnd ? prev : next));
    };
    // Also runs once right away, when the observation starts.
    const observer = new ResizeObserver(update);
    observer.observe(box);
    box.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll', update);
    };
  }, []);
  function move(step: 1 | -1) {
    const box = track.current;
    if (!box) return;
    const sign = getComputedStyle(box).direction === 'rtl' ? -1 : 1;
    box.scrollBy({ left: step * sign * box.clientWidth * 0.75, behavior: 'smooth' });
  }
  return (
    <div className={cn('relative', inset && 'sm:px-10')}>
      <ul
        ref={track}
        className={cn('flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden', className)}
      >
        {children}
      </ul>
      {view.overflows ? (
        <>
          <ArrowButton
            side="previous"
            label={t.previous}
            onClick={() => move(-1)}
            disabled={view.atStart}
            className={cn('hidden sm:grid', inset && 'sm:start-0')}
          />
          <ArrowButton side="next" label={t.next} onClick={() => move(1)} disabled={view.atEnd} className={cn('hidden sm:grid', inset && 'sm:end-0')} />
        </>
      ) : null}
    </div>
  );
}

const SHOW_IMAGE = 'store:show-image';

/** Brings this image into the product's gallery, for example when the customer picks its color in the order form. */
export function showInGallery(src: string) {
  window.dispatchEvent(new CustomEvent<string>(SHOW_IMAGE, { detail: src }));
}

/** Product images: swipe or arrows, "2 / 10" counter and small images to jump to one. */
export function Gallery({
  images,
  name,
  t,
}: {
  images: string[];
  name: string;
  t: { gallery: string; previous: string; next: string };
}) {
  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const onShow = (event: Event) => {
      const index = images.indexOf((event as CustomEvent<string>).detail);
      const box = track.current;
      const slide = box?.children[index] as HTMLElement | undefined;
      // At once: a smooth scroll would load and pass every image in between.
      if (box && slide) box.scrollTo({ left: slide.offsetLeft, behavior: 'instant' });
    };
    window.addEventListener(SHOW_IMAGE, onShow);
    return () => window.removeEventListener(SHOW_IMAGE, onShow);
  }, [images]);
  if (images.length === 0) return <div className="aspect-square rounded-2xl bg-zinc-100" />;
  const many = images.length > 1;

  function show(index: number) {
    const slide = track.current?.children[(index + images.length) % images.length] as HTMLElement | undefined;
    // offsetLeft is negative in right-to-left pages, like the scroll position.
    if (slide) track.current?.scrollTo({ left: slide.offsetLeft, behavior: 'smooth' });
  }

  function onScroll() {
    const box = track.current;
    if (!box) return;
    const index = Math.round(Math.abs(box.scrollLeft) / box.clientWidth);
    if (index === active) return;
    setActive(index);
    const row = thumbs.current;
    const thumb = row?.children[index] as HTMLElement | undefined;
    if (row && thumb) row.scrollTo({ left: thumb.offsetLeft - (row.clientWidth - thumb.clientWidth) / 2, behavior: 'smooth' });
  }

  return (
    <div role="group" aria-label={t.gallery}>
      <div className="relative overflow-hidden rounded-2xl bg-zinc-100">
        <div
          ref={track}
          onScroll={onScroll}
          className="relative flex aspect-square snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden"
        >
          {images.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${src}-${i}`}
              {...imageSet(src, PHOTO_SIZES)}
              src={src}
              alt={i === 0 ? name : ''}
              fetchPriority={i === 0 ? 'high' : undefined}
              loading={i === 0 ? undefined : 'lazy'}
              className="size-full shrink-0 snap-center object-cover"
            />
          ))}
        </div>
        {many ? (
          <>
            <ArrowButton side="previous" label={t.previous} onClick={() => show(active - 1)} />
            <ArrowButton side="next" label={t.next} onClick={() => show(active + 1)} />
            <span dir="ltr" className="absolute end-3 bottom-3 rounded-full bg-zinc-900/60 px-2.5 py-1 text-xs font-bold text-white">
              {active + 1} / {images.length}
            </span>
          </>
        ) : null}
      </div>
      {many ? (
        <div ref={thumbs} className="relative mt-3 flex gap-2 [scrollbar-width:none] overflow-x-auto p-0.5 [&::-webkit-scrollbar]:hidden">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              aria-label={`${i + 1} / ${images.length}`}
              aria-current={i === active}
              onClick={() => show(i)}
              className={cn(
                'size-16 shrink-0 overflow-hidden rounded-xl ring-2 transition sm:size-18',
                i === active ? 'ring-brand-600' : 'opacity-60 ring-transparent hover:opacity-100',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageAt(src, 160)} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
