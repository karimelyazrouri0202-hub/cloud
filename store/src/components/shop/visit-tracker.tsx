'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/** Last page sent, so that a page shown twice by React in development is counted once. */
let lastSent = '';

/**
 * Tells the store that a page was seen, for the visitor count of the dashboard (and of each product, from the path
 * of its page). No cookie: the server counts each visitor once a day. Programs that do not run JavaScript (most
 * robots) are not counted.
 */
export function VisitTracker({ country }: { country: string }) {
  const pathname = usePathname();
  useEffect(() => {
    const page = `${pathname}|${country}`;
    if (page === lastSent) return;
    lastSent = page;
    const body = JSON.stringify({ country, path: pathname, search: window.location.search, referrer: document.referrer });
    if (!navigator.sendBeacon?.('/api/visit', body)) {
      void fetch('/api/visit', { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  }, [pathname, country]);
  return null;
}
