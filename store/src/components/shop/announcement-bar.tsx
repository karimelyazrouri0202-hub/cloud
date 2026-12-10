'use client';

import Link from 'next/link';
import { Fragment, useEffect, useState } from 'react';
import type { AnnouncementMode } from '@/lib/home';
import { cn } from '@/lib/utils';

export type BarMessage = { text: string; href: string };

/** Time each message stays in the 'rotate' mode. */
const ROTATE_MS = 4000;

function Message({ message, hidden }: { message: BarMessage; hidden?: boolean }) {
  const className = 'underline-offset-2 hover:underline';
  if (!message.href) return <span>{message.text}</span>;
  // A page of the store opens without reloading; another site or a part of the page is a plain link.
  return message.href.startsWith('/') ? (
    <Link href={message.href} tabIndex={hidden ? -1 : undefined} className={className}>
      {message.text}
    </Link>
  ) : (
    <a href={message.href} tabIndex={hidden ? -1 : undefined} className={className}>
      {message.text}
    </a>
  );
}

/**
 * Bar above every page: its messages side by side ('static'), one after another ('rotate') or moving ('marquee').
 * It pauses while the pointer is over it, so that a link can be clicked.
 */
export function AnnouncementBar({
  messages,
  mode,
  background,
  color,
}: {
  messages: BarMessage[];
  mode: AnnouncementMode;
  /** #rrggbb, or empty for the store's dark color with white text. */
  background: string;
  color: string;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const rotate = mode === 'rotate' && messages.length > 1;
  useEffect(() => {
    if (!rotate || paused) return;
    const timer = setInterval(() => setIndex((i) => i + 1), ROTATE_MS);
    return () => clearInterval(timer);
  }, [rotate, paused]);
  if (messages.length === 0) return null;

  // Each half of the moving line must be wider than the screen: the animation moves by one half, then starts again.
  const half = mode === 'marquee' ? Array.from({ length: Math.ceil(8 / messages.length) }, () => messages).flat() : [];
  return (
    <div
      id="announcement"
      data-section-id="announcement"
      style={background || color ? { backgroundColor: background || undefined, color: color || undefined } : undefined}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'group/bar overflow-hidden px-4 py-2 text-center text-xs font-medium sm:text-sm',
        !background && 'bg-brand-800',
        !color && 'text-white',
      )}
    >
      {mode === 'marquee' ? (
        <div
          style={{ animationDuration: `${half.length * 5}s` }}
          className="flex w-max animate-marquee whitespace-nowrap group-hover/bar:[animation-play-state:paused] motion-reduce:animate-none rtl:[--marquee-to:50%]"
        >
          {[...half, ...half].map((message, i) => (
            <span key={i} className="pe-12" aria-hidden={i >= messages.length || undefined}>
              <Message message={message} hidden={i >= messages.length} />
            </span>
          ))}
        </div>
      ) : rotate ? (
        <p key={index} className="animate-announcement truncate motion-reduce:animate-none">
          <Message message={messages[index % messages.length]} />
        </p>
      ) : (
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
          {messages.map((message, i) => (
            <Fragment key={i}>
              {i > 0 ? (
                <span aria-hidden className="opacity-60">
                  •
                </span>
              ) : null}
              <Message message={message} />
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
