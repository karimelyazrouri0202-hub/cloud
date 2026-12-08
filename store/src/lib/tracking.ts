import type { PixelPlatform } from '@/db/schema';

/**
 * Shared by the server and the browser: what the storefront knows about pixels and events.
 * The browser side is in tracking-browser.ts, the server side (page pixels, order events) in pixels.ts.
 */

/** A pixel as the storefront sees it: no access token, no filters. `label` = Google Ads purchase conversion. */
export type PublicPixel = { platform: PixelPlatform; id: string; label?: string };

export type TrackName = 'ViewContent' | 'InitiateCheckout' | 'Purchase';

/** Details of an event. Money in major units (199.5) of `currency`. */
export type TrackData = {
  value?: number;
  currency?: string;
  /** Price of one piece. */
  price?: number;
  /** Product ids. */
  contentIds?: string[];
  /** Product name in the admin language, the same in every country, for the platforms' reports. */
  contentName?: string;
  /** Number of pieces. */
  quantity?: number;
  /** Order number (1034), the transaction id for Google. */
  orderId?: string;
};

/** An event for the page's pixels. With the same `eventId`, a platform counts browser and server events once. */
export type TrackEvent = { name: TrackName; data: TrackData; eventId?: string };

/** Event id of an order's Purchase, sent by the thank-you page and by the server. */
export function purchaseEventId(orderId: number): string {
  return `order-${orderId}`;
}
