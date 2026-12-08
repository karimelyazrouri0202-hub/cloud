'use client';

import { useEffect } from 'react';
import type { PublicPixel, TrackEvent } from '@/lib/tracking';
import { firstTime, onTrackEvent, sendEvent, sendPageView } from '@/lib/tracking-browser';

/**
 * Loads the page's pixels and sends PageView, then the page's own events (ViewContent, Purchase…).
 * Events sent later with trackEvent() (InitiateCheckout from the order form) go to the same pixels.
 * `once`: send the page's events only the first time this browser sees the key (an order's Purchase).
 */
export function Pixels({ pixels, events = [], once }: { pixels: PublicPixel[]; events?: TrackEvent[]; once?: string }) {
  const key = JSON.stringify([pixels, events, once ?? null]);

  useEffect(() => {
    const [list, pageEvents, onceKey] = JSON.parse(key) as [PublicPixel[], TrackEvent[], string | null];
    if (list.length === 0) return;
    // Deferred, so React's double mount in development does not send everything twice.
    const timer = window.setTimeout(() => {
      sendPageView(list);
      if (!onceKey || firstTime(onceKey)) for (const event of pageEvents) sendEvent(list, event);
    }, 0);
    const stop = onTrackEvent((event) => sendEvent(list, event));
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [key]);

  return null;
}
