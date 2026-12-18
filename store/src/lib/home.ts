import type { LocalizedText } from '@/db/schema';
import { isLocale } from '@/i18n/config';
import { trOwn } from '@/i18n/format';

/**
 * The home page and the bar above every page of the store, edited in the admin panel («الصفحة الرئيسية») and saved
 * as one JSON value (table `settings`, key 'home'). Texts exist in several languages: a text left empty shows the
 * store's ready one (src/i18n) where there is one, else nothing. Used by the storefront and the editor.
 */

/* ───────────────────────── Announcement bar ───────────────────────── */

export const ANNOUNCEMENT_MODES = ['static', 'rotate', 'marquee'] as const;
export type AnnouncementMode = (typeof ANNOUNCEMENT_MODES)[number];

export type Announcement = {
  enabled: boolean;
  /** Messages, each with an optional link. None = the store's ready text. */
  messages: { text: LocalizedText; link: string }[];
  /** 'static': side by side; 'rotate': one after another; 'marquee': a line that keeps moving. */
  mode: AnnouncementMode;
  /** Colors as #rrggbb. Empty = the store's dark color and white text. */
  background: string;
  color: string;
};

/* ───────────────────────── Sections ───────────────────────── */

export const SECTION_TYPES = [
  'hero',
  'slideshow',
  'trust',
  'products',
  'imageText',
  'banners',
  'features',
  'reviews',
  'faq',
  'video',
  'marquee',
  'text',
  'countdown',
  'steps',
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export const SLIDE_SIZES = ['small', 'medium', 'large'] as const;
export const TEXT_ALIGNS = ['start', 'center', 'end'] as const;
/** Darkness of the layer over the slides, in percent, so that white texts stay readable. */
export const OVERLAYS = [0, 20, 40, 60] as const;
/** Seconds between two slides; 0 = they change only by swiping or with the arrows. */
export const AUTOPLAY_SECONDS = [0, 3, 5, 7, 10] as const;
/** Most products shown by a products section; 0 = all of them. */
export const PRODUCT_COUNTS = [0, 2, 3, 4, 6, 8, 12] as const;

export type IconItem = { icon: string; title: LocalizedText; text: LocalizedText };
export type Slide = {
  image: string;
  /** Image for phones, usually taller. Empty = the same image. */
  mobileImage: string;
  title: LocalizedText;
  text: LocalizedText;
  /** Words of the button. Empty with a link: the whole image is the link. */
  button: LocalizedText;
  link: string;
};
export type Banner = { image: string; title: LocalizedText; link: string };
export type Review = { name: string; photo: string; rating: number; text: LocalizedText };
export type Question = { q: LocalizedText; a: LocalizedText };

type Base = {
  /** Fixed id of the section: React key in the editor and anchor on the page (#s-…). */
  id: string;
  hidden: boolean;
};

/** Big title, text and button beside a product of the store or an image. */
export type HeroSection = Base & {
  type: 'hero';
  badge: LocalizedText;
  showBadge: boolean;
  title: LocalizedText;
  text: LocalizedText;
  button: LocalizedText;
  link: string;
  stars: boolean;
  /** Own image. Empty = a product of the store: `product`, or the first one when it is null or not sold any more. */
  image: string;
  /** Own image shown on phones instead of `image`, which is usually too wide for them. Empty = the same one. */
  mobileImage: string;
  /** The image spans the whole width under the text, instead of standing beside it. Phones included. */
  wide: boolean;
  product: number | null;
};
export type SlideshowSection = Base & {
  type: 'slideshow';
  slides: Slide[];
  size: (typeof SLIDE_SIZES)[number];
  align: (typeof TEXT_ALIGNS)[number];
  overlay: number;
  autoplay: number;
};
/** Small cards under the banner. No item = the store's ready four (cash on delivery, delivery, quality, support). */
export type TrustSection = Base & { type: 'trust'; items: IconItem[] };
export type ProductsSection = Base & {
  type: 'products';
  title: LocalizedText;
  text: LocalizedText;
  /** Chosen products in this order. None = every product of the store. */
  products: number[];
  limit: number;
  layout: 'grid' | 'carousel';
  /** Cards side by side on computers (always 2 on phones). */
  columns: 2 | 3 | 4;
};
export type ImageTextSection = Base & {
  type: 'imageText';
  image: string;
  title: LocalizedText;
  text: LocalizedText;
  button: LocalizedText;
  link: string;
  /** Side of the image on computers: where the reading starts, or the other one. */
  side: 'start' | 'end';
};
export type BannersSection = Base & { type: 'banners'; title: LocalizedText; items: Banner[] };
export type FeaturesSection = Base & { type: 'features'; title: LocalizedText; items: IconItem[] };
export type ReviewsSection = Base & { type: 'reviews'; title: LocalizedText; items: Review[] };
/** No question = the store's ready questions about payment and delivery. */
export type FaqSection = Base & { type: 'faq'; title: LocalizedText; items: Question[] };
export type VideoSection = Base & {
  type: 'video';
  title: LocalizedText;
  videos: string[];
  /** 'tall': phone videos side by side (9:16, like TikTok); 'wide': 16:9 videos, like YouTube. */
  shape: 'tall' | 'wide';
};
/** Phrases, one per line. Empty = the phrases of the store's ready announcement. */
export type MarqueeSection = Base & { type: 'marquee'; text: LocalizedText };
export type TextSection = Base & {
  type: 'text';
  title: LocalizedText;
  text: LocalizedText;
  button: LocalizedText;
  link: string;
  /** 'band': white text on the store's color; 'plain': on white. */
  style: 'band' | 'plain';
};
export type CountdownSection = Base & { type: 'countdown'; title: LocalizedText; ends: string };
export type StepsSection = Base & { type: 'steps'; title: LocalizedText };

export type HomeSection =
  | HeroSection
  | SlideshowSection
  | TrustSection
  | ProductsSection
  | ImageTextSection
  | BannersSection
  | FeaturesSection
  | ReviewsSection
  | FaqSection
  | VideoSection
  | MarqueeSection
  | TextSection
  | CountdownSection
  | StepsSection;

export type HomeSettings = { announcement: Announcement; sections: HomeSection[] };

/** Most items of each list in the editor. */
export const HOME_LIMITS = {
  sections: 30,
  messages: 6,
  slides: 8,
  trust: 6,
  products: 24,
  banners: 4,
  features: 8,
  reviews: 20,
  faq: 12,
  videos: 8,
} as const;

/* ───────────────────────── Defaults ───────────────────────── */

export const DEFAULT_ANNOUNCEMENT: Announcement = { enabled: true, messages: [], mode: 'static', background: '', color: '' };

export const emptySlide = (): Slide => ({ image: '', mobileImage: '', title: {}, text: {}, button: {}, link: '#products' });

/** A new section of this type, with its ready content. */
export function newSection(type: SectionType, id: string): HomeSection {
  const base = { id, hidden: false };
  switch (type) {
    case 'hero':
      return { ...base, type, badge: {}, showBadge: true, title: {}, text: {}, button: {}, link: '#products', stars: true, image: '', mobileImage: '', wide: false, product: null };
    case 'slideshow':
      return { ...base, type, slides: [emptySlide()], size: 'medium', align: 'center', overlay: 20, autoplay: 5 };
    case 'trust':
      return { ...base, type, items: [] };
    case 'products':
      return { ...base, type, title: {}, text: {}, products: [], limit: 0, layout: 'grid', columns: 3 };
    case 'imageText':
      return { ...base, type, image: '', title: {}, text: {}, button: {}, link: '#products', side: 'start' };
    case 'banners':
      return { ...base, type, title: {}, items: [{ image: '', title: {}, link: '' }] };
    case 'features':
      return { ...base, type, title: {}, items: [] };
    case 'reviews':
      return { ...base, type, title: {}, items: [] };
    case 'faq':
      return { ...base, type, title: {}, items: [] };
    case 'video':
      return { ...base, type, title: {}, videos: [], shape: 'tall' };
    case 'marquee':
      return { ...base, type, text: {} };
    case 'text':
      return { ...base, type, title: {}, text: {}, button: {}, link: '#products', style: 'band' };
    case 'countdown':
      return { ...base, type, title: {}, ends: '' };
    case 'steps':
      return { ...base, type, title: {} };
  }
}

/** What the store shows before the home page is edited: the banner, the four trust cards and every product. */
export const DEFAULT_HOME: HomeSettings = {
  announcement: DEFAULT_ANNOUNCEMENT,
  sections: [newSection('hero', 'hero'), newSection('trust', 'trust'), newSection('products', 'products')],
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isSectionType = (value: unknown): value is SectionType => (SECTION_TYPES as readonly unknown[]).includes(value);

/**
 * The saved settings with every missing field at its default value, so that settings saved before a field
 * existed keep working. Nothing saved yet = the default home page.
 */
export function fullHome(value: unknown): HomeSettings {
  if (!isObject(value)) return DEFAULT_HOME;
  const announcement = { ...DEFAULT_ANNOUNCEMENT, ...(isObject(value.announcement) ? value.announcement : {}) } as Announcement;
  const sections = Array.isArray(value.sections)
    ? value.sections.flatMap((section) =>
        isObject(section) && isSectionType(section.type) && typeof section.id === 'string'
          ? [{ ...newSection(section.type, section.id), ...section } as HomeSection]
          : [],
      )
    : DEFAULT_HOME.sections;
  return { announcement, sections };
}

/* ───────────────────────── Links ───────────────────────── */

/**
 * Where a button or an image leads: a part of the home page (#products), a page of the store (/p/watch),
 * another site (https://…) or a phone number (tel:+212…).
 */
export const LINK_PATTERN = /^(#[\w-]{1,60}|\/(?!\/)[^\s"'<>]{0,500}|https:\/\/[^\s"'<>]{1,1000}|tel:\+?[\d\s-]{6,20})$/;

/** A link typed in the editor → its address on a page in `locale`: the store's own pages keep the visitor's language. */
export function storeHref(link: string, locale: string): string {
  if (!link.startsWith('/')) return link;
  return isLocale(link.split(/[/?#]/)[1]) ? link : `/${locale}${link === '/' ? '' : link}`;
}

/** Anchor of a section on the home page. */
export const sectionAnchor = (id: string) => `s-${id}`;

/**
 * Messages of the announcement bar for a visitor: those written in their language (`content`), else the store's
 * ready text (`ready`, its phrases separated by •), translated into every language.
 */
export function announcementMessages(announcement: Announcement, content: string, locale: string, ready: string): { text: string; href: string }[] {
  const own = announcement.messages
    .map((message) => ({ text: trOwn(message.text, content), href: message.link ? storeHref(message.link, locale) : '' }))
    .filter((message) => message.text);
  if (own.length > 0) return own;
  return ready
    .split('•')
    .map((text) => ({ text: text.trim(), href: '' }))
    .filter((message) => message.text);
}
