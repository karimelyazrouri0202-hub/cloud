'use client';

import { ArrowLeftRight, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Video } from '@/lib/product-page';
import { cn } from '@/lib/utils';
import { Carousel } from './gallery';

/* ───────────────────────── Videos ───────────────────────── */

type VideoLabels = { title: string; previous: string; next: string; sound: string };

/** Silent video that plays in a loop while it is on screen. Visitors who save data start it themselves. */
function FileVideo({ src, label, muted, onToggleSound }: { src: string; label: string; muted: boolean; onToggleSound: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [controls, setControls] = useState(false);
  // A video weighs more than the rest of the page: it is only downloaded when the visitor comes near it.
  const [near, setNear] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || near) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '600px 0px' });
    observer.observe(video);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !near) return;
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (connection?.saveData || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setControls(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        // A browser may refuse to start a video by itself (battery saver): then show the play button.
        if (entry.isIntersecting) video.play().catch(() => video.paused && setControls(true));
        else video.pause();
      },
      { threshold: 0.4 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [near]);

  return (
    <>
      {/* #t=0.1 makes iPhones show a first picture before the video plays. */}
      <video
        ref={ref}
        src={near ? `${src}#t=0.1` : undefined}
        muted={muted}
        controls={controls}
        loop
        playsInline
        preload="metadata"
        className="size-full object-cover"
      />
      {controls ? null : (
        <button
          type="button"
          aria-label={label}
          aria-pressed={!muted}
          onClick={onToggleSound}
          className="absolute end-3 bottom-3 grid size-9 place-items-center rounded-full bg-zinc-900/60 text-white"
        >
          {muted ? <VolumeX className="size-4.5" /> : <Volume2 className="size-4.5" />}
        </button>
      )}
    </>
  );
}

/** YouTube picture. The player, with its cookies and scripts, is only loaded on tap. */
function YouTubeVideo({ id, label }: { id: string; label: string }) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&loop=1&playlist=${id}`}
        title={label}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        className="size-full border-0"
      />
    );
  }
  return (
    <button type="button" aria-label={label} onClick={() => setPlaying(true)} className="group relative size-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" className="size-full object-cover" />
      <span className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-white text-brand-700 shadow-lg transition group-hover:scale-105">
        <Play className="size-6 fill-current" />
      </span>
    </button>
  );
}

/** Row of vertical videos (swipe on phones, arrows on computers), or `wide` 16:9 videos in a grid. */
export function Videos({ videos, t, wide = false }: { videos: Video[]; t: VideoLabels; wide?: boolean }) {
  // Only one video at a time has sound.
  const [loud, setLoud] = useState<number | null>(null);
  const player = (video: Video, i: number) =>
    video.kind === 'file' ? (
      <FileVideo src={video.src} label={t.sound} muted={loud !== i} onToggleSound={() => setLoud(loud === i ? null : i)} />
    ) : (
      <YouTubeVideo id={video.id} label={`${t.title} ${i + 1}`} />
    );

  if (wide) {
    return (
      <ul className={cn('mx-auto grid gap-4', videos.length === 1 ? 'max-w-4xl' : 'sm:grid-cols-2')}>
        {videos.map((video, i) => (
          <li key={i} className="relative aspect-video overflow-hidden rounded-2xl bg-zinc-200">
            {player(video, i)}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Carousel t={t} className={cn('gap-3 sm:gap-4', videos.length < 4 && 'sm:justify-center')}>
      {videos.map((video, i) => (
        <li
          key={i}
          className="relative aspect-9/16 w-[62%] shrink-0 snap-start overflow-hidden rounded-2xl bg-zinc-200 sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)]"
        >
          {player(video, i)}
        </li>
      ))}
    </Carousel>
  );
}

/* ───────────────────────── Before / after ───────────────────────── */

/** Two images on top of each other with a handle to drag: "before" on the side where the language starts. */
export function BeforeAfter({
  before,
  after,
  rtl,
  t,
}: {
  before: string;
  after: string;
  rtl: boolean;
  t: { before: string; after: string };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(50);

  function drag(event: PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointermove' && event.buttons === 0) return;
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const fromStart = rtl ? rect.right - event.clientX : event.clientX - rect.left;
    setPosition(Math.min(100, Math.max(0, (fromStart / rect.width) * 100)));
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 5, ArrowLeft: -5, Home: -100, End: 100 }[event.key];
    if (!step) return;
    event.preventDefault();
    const arrow = event.key.startsWith('Arrow');
    setPosition((p) => Math.min(100, Math.max(0, p + (arrow && rtl ? -step : step))));
  }

  const hidden = `${100 - position}%`;
  const label = 'absolute top-3 rounded-md bg-brand-600 px-2.5 py-1 text-sm font-bold text-white';
  return (
    <div
      ref={box}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={drag}
      className="relative aspect-4/5 cursor-ew-resize touch-pan-y overflow-hidden rounded-2xl bg-zinc-100 select-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt={t.after} loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={before}
        alt={t.before}
        loading="lazy"
        draggable={false}
        style={{ clipPath: rtl ? `inset(0 0 0 ${hidden})` : `inset(0 ${hidden} 0 0)` }}
        className="absolute inset-0 size-full object-cover"
      />
      <span className={cn(label, 'start-3')}>{t.before}</span>
      <span className={cn(label, 'end-3')}>{t.after}</span>
      <div style={{ insetInlineStart: `${position}%` }} className="absolute inset-y-0 w-0">
        <span className="absolute inset-y-0 start-0 -ms-px w-0.5 bg-white" />
        <span
          role="slider"
          tabIndex={0}
          aria-label={`${t.before} / ${t.after}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(position)}
          onKeyDown={onKeyDown}
          className="absolute start-0 top-1/2 -ms-5.5 -mt-5.5 grid size-11 place-items-center rounded-full bg-white text-brand-700 shadow-lg focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          <ArrowLeftRight className="size-5" />
        </span>
      </div>
    </div>
  );
}
