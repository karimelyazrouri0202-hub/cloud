import type { PublicPixel, TrackEvent } from './tracking';

/**
 * Pixels in the browser. Each platform's loader is the same code as its official snippet, installed the
 * first time one of its pixels is used. Events go to the pixels of the current page only (a pixel can be
 * limited to some products or countries), so every call names its pixel: trackSingle for Meta,
 * ttq.instance(id) for TikTok, send_to for Google.
 */

type Fbq = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
};

type Deferred = unknown[] & Record<string, unknown>;
type TtqInstance = { page: () => void; track: (event: string, params?: object, options?: object) => void };
type Ttq = Deferred & {
  methods: string[];
  setAndDefer: (target: Deferred, method: string) => void;
  instance: (id: string) => TtqInstance;
  load: (id: string, options?: object) => void;
  _i?: Record<string, Deferred>;
  _t?: Record<string, number>;
  _o?: Record<string, object>;
};

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
    ttq?: Ttq;
    TiktokAnalyticsObject?: string;
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

function loadScript(src: string) {
  const script = document.createElement('script');
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

function meta(): Fbq {
  if (!window.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
      else fbq.queue.push(args);
    } as Fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    // Pages change without a reload: PageView is sent for each page below, not on history changes.
    fbq.disablePushState = true;
    window.fbq = fbq;
    window._fbq ??= fbq;
    loadScript('https://connect.facebook.net/en_US/fbevents.js');
  }
  return window.fbq;
}

const TTQ_SRC = 'https://analytics.tiktok.com/i18n/pixel/events.js';
const TTQ_METHODS = [
  'page',
  'track',
  'identify',
  'instances',
  'debug',
  'on',
  'off',
  'once',
  'ready',
  'alias',
  'group',
  'enableCookie',
  'disableCookie',
  'holdConsent',
  'revokeConsent',
  'grantConsent',
];

/** Until TikTok's script loads, calls are queued in the array, like the official snippet does. */
function defer(target: Deferred, method: string) {
  target[method] = (...args: unknown[]) => {
    target.push([method, ...args]);
  };
}

function tiktok(): Ttq {
  if (!window.ttq) {
    window.TiktokAnalyticsObject = 'ttq';
    const ttq = [] as unknown as Ttq;
    ttq.methods = TTQ_METHODS;
    ttq.setAndDefer = defer;
    for (const method of TTQ_METHODS) defer(ttq, method);
    ttq.instance = (id) => {
      const queue = ttq._i?.[id] ?? ([] as unknown as Deferred);
      for (const method of TTQ_METHODS) defer(queue, method);
      return queue as unknown as TtqInstance;
    };
    ttq.load = (id, options) => {
      ttq._i ??= {};
      ttq._i[id] = Object.assign([], { _u: TTQ_SRC }) as unknown as Deferred;
      ttq._t ??= {};
      ttq._t[id] = Date.now();
      ttq._o ??= {};
      ttq._o[id] = options ?? {};
      loadScript(`${TTQ_SRC}?sdkid=${encodeURIComponent(id)}&lib=ttq`);
    };
    window.ttq = ttq;
  }
  return window.ttq;
}

let googleScript = false;

function google(id: string): Gtag {
  if (!window.gtag) {
    window.dataLayer ??= [];
    window.gtag = function gtag() {
      // gtag.js reads the `arguments` object itself: a copied array would be ignored.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag('js', new Date());
  }
  if (!googleScript) {
    googleScript = true;
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`);
  }
  return window.gtag;
}

/**
 * Google Analytics (G-, GT-) counts page changes by itself (enhanced measurement listens to the browser
 * history), so a page_view sent by hand would count twice. Google Ads tags (AW-) do not.
 */
const countsPagesItself = (googleId: string) => !googleId.startsWith('AW-');

const started = new Set<string>();

function start(pixel: PublicPixel) {
  const key = `${pixel.platform}:${pixel.id}`;
  if (started.has(key)) return;
  started.add(key);
  if (pixel.platform === 'meta') meta()('init', pixel.id);
  else if (pixel.platform === 'tiktok') tiktok().load(pixel.id);
  else google(pixel.id)('config', pixel.id, countsPagesItself(pixel.id) ? {} : { send_page_view: false });
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Drops empty values: the platforms would read them as the text "undefined". */
function clean(params: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

const GOOGLE_EVENTS = { ViewContent: 'view_item', InitiateCheckout: 'begin_checkout', Purchase: 'purchase' } as const;

export function sendPageView(pixels: PublicPixel[]): void {
  for (const pixel of pixels) {
    start(pixel);
    if (pixel.platform === 'meta') meta()('trackSingle', pixel.id, 'PageView');
    else if (pixel.platform === 'tiktok') tiktok().instance(pixel.id).page();
    else if (!countsPagesItself(pixel.id)) {
      google(pixel.id)('event', 'page_view', clean({ send_to: pixel.id, page_location: location.href, page_title: document.title }));
    }
  }
}

export function sendEvent(pixels: PublicPixel[], { name, data, eventId }: TrackEvent): void {
  const ids = data.contentIds ?? [];
  const quantity = data.quantity ?? 1;
  const price = data.price !== undefined ? round(data.price) : undefined;
  const money = data.value !== undefined && data.currency ? { value: round(data.value), currency: data.currency } : {};

  for (const pixel of pixels) {
    start(pixel);
    if (pixel.platform === 'meta') {
      const params = clean({ content_ids: ids, content_type: 'product', content_name: data.contentName, num_items: quantity, ...money });
      if (eventId) meta()('trackSingle', pixel.id, name, params, { eventID: eventId });
      else meta()('trackSingle', pixel.id, name, params);
    } else if (pixel.platform === 'tiktok') {
      const contents = ids.map((id) => clean({ content_id: id, content_type: 'product', content_name: data.contentName, quantity, price }));
      tiktok()
        .instance(pixel.id)
        .track(name, { contents, content_type: 'product', ...money }, eventId ? { event_id: eventId } : {});
    } else {
      const gtag = google(pixel.id);
      const items = ids.map((id) =>
        clean({ id, item_id: id, item_name: data.contentName, quantity, price, google_business_vertical: 'retail' }),
      );
      const transaction = name === 'Purchase' ? data.orderId : undefined;
      gtag('event', GOOGLE_EVENTS[name], clean({ send_to: pixel.id, items, transaction_id: transaction, ...money }));
      // Google Ads counts the purchase with its conversion label (AW-…/label).
      if (name === 'Purchase' && pixel.label) {
        gtag('event', 'conversion', clean({ send_to: `${pixel.id}/${pixel.label}`, transaction_id: transaction, ...money }));
      }
    }
  }
}

/* Events from other components (the order form's InitiateCheckout) reach the page's <Pixels> through a DOM event. */

const TRACK_EVENT = 'store:track';

export function trackEvent(event: TrackEvent): void {
  window.dispatchEvent(new CustomEvent<TrackEvent>(TRACK_EVENT, { detail: event }));
}

export function onTrackEvent(handler: (event: TrackEvent) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<TrackEvent>).detail);
  window.addEventListener(TRACK_EVENT, listener);
  return () => window.removeEventListener(TRACK_EVENT, listener);
}

/** True the first time `key` is seen in this browser (a reloaded thank-you page does not count the order again). */
export function firstTime(key: string): boolean {
  try {
    const storageKey = `px:${key}`;
    if (localStorage.getItem(storageKey)) return false;
    localStorage.setItem(storageKey, '1');
  } catch {
    // Storage blocked: the platforms still count the order once thanks to its event id.
  }
  return true;
}
