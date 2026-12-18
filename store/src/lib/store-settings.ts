import type { LocalizedText } from '@/db/schema';
import { storeConfig } from './config';

/**
 * Settings edited in the admin panel («الإعدادات»), each saved as one JSON value in the table `settings`. Until the
 * admin saves them, the values of config.ts apply. Pure helpers, used by the storefront and the admin forms.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const string = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const boolean = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
/** A whole number in [min, max], else the fallback. */
const integer = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
const translated = (value: unknown): LocalizedText =>
  isRecord(value)
    ? (Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === 'string' && text.trim())) as LocalizedText)
    : {};

/* ───────────────────────── Store details («معلومات المتجر») ───────────────────────── */

export const STORE_KEY = 'store';

export const SOCIAL_NETWORKS = ['facebook', 'instagram', 'tiktok', 'youtube'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

export type StoreInfo = {
  /** Name in each language. A language without its own shows the name of another one. */
  name: LocalizedText;
  /** Image in the header and the footer. Empty = the name's first letter on the store's color. */
  logo: string;
  /** The logo already shows the name: it is not written beside it. */
  logoOnly: boolean;
  /** On phones the logo sits in the middle of the header instead of at its start. */
  logoCentered: boolean;
  /** Main color of the store as #rrggbb: buttons, prices, bands. Empty = the default green. A product page can have its own. */
  color: string;
  /** A few words about the store in the footer. Empty = the store's ready text. */
  about: LocalizedText;
  /** Contact details in international format (+212…). Empty = not shown to customers. */
  whatsapp: string;
  phone: string;
  email: string;
  /** Links of the store's pages, shown as icons in the footer. Empty = not shown. */
  social: Record<SocialNetwork, string>;
};

export const DEFAULT_STORE: StoreInfo = {
  name: storeConfig.name,
  logo: '',
  logoOnly: false,
  logoCentered: false,
  color: '',
  about: {},
  whatsapp: storeConfig.contact.whatsapp,
  phone: storeConfig.contact.phone,
  email: storeConfig.contact.email,
  social: { facebook: '', instagram: '', tiktok: '', youtube: '' },
};

/** The saved store details with the missing ones at their default. */
export function fullStore(value: unknown): StoreInfo {
  if (!isRecord(value)) return DEFAULT_STORE;
  const name = translated(value.name);
  const social = isRecord(value.social) ? value.social : {};
  return {
    name: Object.keys(name).length > 0 ? name : DEFAULT_STORE.name,
    logo: string(value.logo, ''),
    logoOnly: boolean(value.logoOnly, false),
    logoCentered: boolean(value.logoCentered, false),
    color: string(value.color, ''),
    about: translated(value.about),
    whatsapp: string(value.whatsapp, DEFAULT_STORE.whatsapp),
    phone: string(value.phone, DEFAULT_STORE.phone),
    email: string(value.email, DEFAULT_STORE.email),
    social: {
      facebook: string(social.facebook, ''),
      instagram: string(social.instagram, ''),
      tiktok: string(social.tiktok, ''),
      youtube: string(social.youtube, ''),
    },
  };
}

/* ───────────────────────── Product pages («صفحة المنتج») ───────────────────────── */

export const PRODUCT_PAGE_KEY = 'product-page';

/** Settings of every product page. Each product's own content is edited in its page of the admin panel. */
export type ProductPageSettings = {
  /** Days in which a damaged product is exchanged for free, for the products without their own number. */
  guaranteeDays: number;
  /** "Only N left" under this stock, for products that track their stock. 0 = never. */
  lowStock: number;
  /** The "order now" bar fixed at the bottom of phones' screens. */
  stickyBar: boolean;
  /** The store's ready questions (delivery, payment, exchange) after the product's own. */
  storeFaq: boolean;
  /** Delivery and exchange information under the product's description. */
  policies: boolean;
};

export const GUARANTEE_MAX_DAYS = 365;
export const LOW_STOCK_MAX = 1000;

export const DEFAULT_PRODUCT_PAGE: ProductPageSettings = {
  guaranteeDays: storeConfig.guaranteeDays,
  lowStock: storeConfig.lowStockThreshold,
  stickyBar: true,
  storeFaq: true,
  policies: true,
};

export function fullProductPage(value: unknown): ProductPageSettings {
  if (!isRecord(value)) return DEFAULT_PRODUCT_PAGE;
  const d = DEFAULT_PRODUCT_PAGE;
  return {
    guaranteeDays: integer(value.guaranteeDays, d.guaranteeDays, 1, GUARANTEE_MAX_DAYS),
    lowStock: integer(value.lowStock, d.lowStock, 0, LOW_STOCK_MAX),
    stickyBar: boolean(value.stickyBar, d.stickyBar),
    storeFaq: boolean(value.storeFaq, d.storeFaq),
    policies: boolean(value.policies, d.policies),
  };
}

/* ───────────────────────── Currency of the numbers («عملة التقارير») ───────────────────────── */

export const REPORTS_KEY = 'reports';

export type ReportSettings = {
  /**
   * Currency of the amounts of the home page and the analytics, e.g. USD. '' = automatic: the currency of the
   * orders (of the chosen country), and the base currency when they are in several.
   */
  currency: string;
};

export const DEFAULT_REPORTS: ReportSettings = { currency: '' };

export function fullReports(value: unknown): ReportSettings {
  if (!isRecord(value)) return DEFAULT_REPORTS;
  return { currency: typeof value.currency === 'string' && /^[A-Z]{3}$/.test(value.currency) ? value.currency : '' };
}

/* ───────────────────────── Order form («استمارة الطلب») ───────────────────────── */

export const CHECKOUT_KEY = 'checkout';

/**
 * How the customer gives the city in the order form. 'typed': they type it, and the country's delivery fee applies
 * (one fee per country). 'list': they choose one of the country's cities (a fee per city); countries without a city
 * list still let them type it.
 */
export type CityInput = 'typed' | 'list';

export type CheckoutSettings = {
  cityInput: CityInput;
  /** The optional "notes" field of the order form. */
  notes: boolean;
  /** Same phone and same product within this many hours: the order is kept once. 0 = never. */
  duplicateHours: number;
  /** A phone number is blacklisted automatically after this many returned (refused) parcels. 0 = never. */
  afterReturns: number;
};

export const DUPLICATE_MAX_HOURS = 168;
export const RETURNS_MAX = 20;

export const DEFAULT_CHECKOUT: CheckoutSettings = {
  cityInput: 'typed',
  notes: true,
  duplicateHours: storeConfig.duplicateWindowHours,
  afterReturns: storeConfig.autoBlacklistAfterReturns,
};

export function fullCheckout(value: unknown): CheckoutSettings {
  if (!isRecord(value)) return DEFAULT_CHECKOUT;
  const d = DEFAULT_CHECKOUT;
  return {
    cityInput: value.cityInput === 'list' ? 'list' : 'typed',
    notes: boolean(value.notes, d.notes),
    duplicateHours: integer(value.duplicateHours, d.duplicateHours, 0, DUPLICATE_MAX_HOURS),
    afterReturns: integer(value.afterReturns, d.afterReturns, 0, RETURNS_MAX),
  };
}
