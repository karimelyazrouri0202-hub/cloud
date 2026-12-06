'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

export function Gallery({ images, name, label }: { images: string[]; name: string; label: string }) {
  const [active, setActive] = useState(0);
  if (images.length === 0) return <div className="aspect-square rounded-3xl bg-zinc-100" />;
  return (
    <div>
      <div className="aspect-square overflow-hidden rounded-3xl bg-zinc-100 ring-1 ring-zinc-200">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[active]} alt={name} className="size-full object-cover" fetchPriority="high" />
      </div>
      {images.length > 1 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={label}>
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={cn(
                'size-18 shrink-0 overflow-hidden rounded-xl ring-2 transition',
                i === active ? 'ring-brand-600' : 'opacity-70 ring-transparent hover:opacity-100',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Mobile "Order now" bar, hidden while the order form itself is on screen. */
export function StickyOrderBar({ label }: { label: string }) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const form = document.getElementById('order');
    if (!form) return;
    const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), {
      rootMargin: '0px 0px -15% 0px',
    });
    observer.observe(form);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      aria-hidden={hidden}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 p-3 backdrop-blur transition-transform duration-300 lg:hidden',
        hidden ? 'translate-y-full' : 'translate-y-0',
      )}
    >
      <a
        href="#order"
        tabIndex={hidden ? -1 : undefined}
        className="flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 font-bold text-white shadow-lg shadow-brand-600/25"
      >
        {label}
      </a>
    </div>
  );
}
