import type { LocalizedText, ProductPage } from '@/db/schema';
import { tr, trOwn } from '@/i18n/format';

/** Helpers of the product page's own content, used by the storefront and the admin form. */

/* ───────────────────────── Parts of the page and their order ───────────────────────── */

/** Parts beside the photos, in their default order. `form` (offers and order form) is always shown. */
export const TOP_SECTIONS = ['benefits', 'countdown', 'form', 'details'] as const;
/** Parts below the photos, in their default order. */
export const BODY_SECTIONS = [
  'videos',
  'reviews',
  'faq',
  'beforeAfter',
  'blocks',
  'features',
  'steps',
  'guarantee',
  'compare',
  'cta',
  'related',
  'marquee',
] as const;
export type TopSection = (typeof TOP_SECTIONS)[number];
export type BodySection = (typeof BODY_SECTIONS)[number];
export type PageSection = TopSection | BodySection;

/**
 * The saved order with the parts it lacks (added to the store after it was saved) put back at their
 * default place: after the part that comes before them by default.
 */
function withDefaults<K extends string>(saved: readonly string[], defaults: readonly K[]): K[] {
  const order = [...new Set(saved)].filter((key): key is K => (defaults as readonly string[]).includes(key));
  defaults.forEach((key, i) => {
    if (order.includes(key)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (order.includes(defaults[j])) {
        at = order.indexOf(defaults[j]) + 1;
        break;
      }
    }
    order.splice(at, 0, key);
  });
  return order;
}

export const EMPTY_PAGE: ProductPage = {
  color: '',
  // The order band shows the store's ready text: hidden until the admin shows it, so it does not appear on every product.
  layout: { top: [...TOP_SECTIONS], body: [...BODY_SECTIONS], hidden: ['cta'] },
  countdown: { ends: '', title: {} },
  benefits: {},
  offerLabel: {},
  included: [],
  bump: { product: null, discount: 0, title: {}, text: {}, packSku: '' },
  upsell: { products: [], discount: 0, title: {} },
  details: [],
  videos: [],
  videosTitle: {},
  faq: [],
  reviews: [],
  beforeAfter: { before: '', after: '', title: {}, text: {} },
  blocks: [],
  guaranteeDays: null,
  guarantee: { image: '', title: {}, text: {} },
  compare: { title: {}, text: {}, rows: {}, ours: {} },
  marquee: {},
  features: { title: {}, items: [] },
  related: { title: {}, products: [] },
  cta: { title: {}, text: {} },
};

/** The stored content with every missing part empty, and a complete order of the parts. */
export function fullPage(page: Partial<ProductPage>): ProductPage {
  const full = { ...EMPTY_PAGE, ...page };
  const { top = [], body = [], hidden = [] } = full.layout;
  return {
    ...full,
    // Pages saved before the pack's code existed do not have it.
    bump: { ...EMPTY_PAGE.bump, ...full.bump },
    layout: {
      top: withDefaults(top, TOP_SECTIONS),
      body: withDefaults(body, BODY_SECTIONS),
      hidden: hidden.filter((key) => key !== 'form'),
    },
  };
}

/** Most items of each list in the admin form. */
export const PAGE_LIMITS = { included: 6, details: 6, videos: 12, faq: 12, reviews: 20, blocks: 8, features: 8, related: 8, upsell: 3 } as const;
/** Highest discount, in percent, of the "add to your order" product and of the thank-you page offer. */
export const BUMP_MAX_DISCOUNT = 90;
/**
 * Minutes after ordering during which the thank-you page offers products to add to the order. Until then the
 * order waits before going to Google Sheets, COD Services and webhooks, so they receive it with what was added.
 */
export const UPSELL_MINUTES = 5;

/* ───────────────────────── Texts ───────────────────────── */

/** A text with one item per line → its items. */
export const splitLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const BULLET = /^[✓✔•\-*]\s*/;
export const isBullet = (line: string) => BULLET.test(line);
export const stripBullet = (line: string) => line.replace(BULLET, '');

// A flag, a keycap (1️⃣) or an emoji with its skin tone and joined parts (👩‍⚕️).
const ICON =
  /^(?:\p{Regional_Indicator}{2}|[#*\d]\ufe0f?\u20e3|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\ufe0f|\u200d\p{Extended_Pictographic})*)\s*/u;

/** "🐾 راحة أكثر" → { icon: '🐾', text: 'راحة أكثر' }. */
export function splitIcon(line: string): { icon: string; text: string } {
  const found = ICON.exec(line)?.[0] ?? '';
  return { icon: found.trim(), text: line.slice(found.length) };
}

/**
 * Reviews of a page whose texts are in `locale`: those written in that language. When none is, every review is
 * shown in the language it was written in, so reviews written in Arabic only still show on the French page.
 */
export function shownReviews<T extends { text: LocalizedText }>(
  reviews: T[],
  locale: string,
): (Omit<T, 'text'> & { text: string })[] {
  const own = reviews.map((review) => ({ ...review, text: trOwn(review.text, locale) })).filter((review) => review.text);
  if (own.length > 0) return own;
  return reviews.map((review) => ({ ...review, text: tr(review.text, locale) })).filter((review) => review.text);
}

/* ───────────────────────── Color ───────────────────────── */

export const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

type Rgb = number[];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const mix = (color: Rgb, other: Rgb, part: number): Rgb => color.map((c, i) => c * part + other[i] * (1 - part));
const toHex = (color: Rgb) => `#${color.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** WCAG contrast of white text on this color. */
function whiteContrast(color: Rgb): number {
  const [r, g, b] = color.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/**
 * The store's brand shades (globals.css) made from one color. A light color is darkened until white
 * text is readable on it. Returns null for anything that is not a #rrggbb color.
 */
export function brandShades(color: string): Record<string, string> | null {
  if (!COLOR_PATTERN.test(color)) return null;
  let main: Rgb = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  while (whiteContrast(main) < 3.5) main = mix(main, BLACK, 0.96);
  return {
    50: toHex(mix(main, WHITE, 0.07)),
    100: toHex(mix(main, WHITE, 0.17)),
    200: toHex(mix(main, WHITE, 0.29)),
    300: toHex(mix(main, WHITE, 0.5)),
    500: toHex(mix(main, WHITE, 0.88)),
    600: toHex(main),
    700: toHex(mix(main, BLACK, 0.87)),
    800: toHex(mix(main, BLACK, 0.7)),
    900: toHex(mix(main, BLACK, 0.5)),
  };
}

/* ───────────────────────── Videos ───────────────────────── */

export type Video = { kind: 'file'; src: string } | { kind: 'youtube'; id: string };

/** Reads a video link: an uploaded file, an MP4/WebM file on another site, or YouTube. Null for other links. */
export function parseVideo(url: string): Video | null {
  if (/^\/media\/\d+$/.test(url)) return { kind: 'file', src: url };
  let link: URL;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  if (link.protocol !== 'https:') return null;
  const host = link.hostname.replace(/^(www|m)\./, '');
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id =
      host === 'youtu.be'
        ? link.pathname.slice(1)
        : (link.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(link.pathname)?.[1] ?? '');
    return /^[\w-]{11}$/.test(id) ? { kind: 'youtube', id } : null;
  }
  return /\.(mp4|m4v|mov|webm)$/i.test(link.pathname) ? { kind: 'file', src: link.href } : null;
}
