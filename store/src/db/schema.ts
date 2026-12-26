import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import type { ContentLocale, Dialect, Locale } from '../i18n/config';

/* ───────────────────────── Shared types ───────────────────────── */

export type { ContentLocale, Dialect, Locale };

/**
 * A text stored in several languages, e.g. { ar: 'ساعة', en: 'Watch', fr: 'Montre' }.
 * Arabic dialects can have their own version: { ar: 'اطلب الآن', 'ar-MA': 'طلب دابا' }.
 */
export type LocalizedText = Partial<Record<ContentLocale, string>>;

/**
 * Quantity offer: "2 pieces for X". `price` is the TOTAL for `qty` pieces, in minor units.
 * One piece is always sold at the product's price: its entry only carries the badge and the texts.
 */
export type ProductOffer = {
  qty: number;
  price: number;
  badge?: OfferBadge | null;
  /** Shown instead of "3 pieces", e.g. "Buy 2, get 1 free". */
  title?: LocalizedText;
  /** Small line under the title, e.g. "Ideal for one cat". */
  note?: LocalizedText;
};
export type OfferBadge = 'popular' | 'best';

/** A product option such as Color, with its translated values. */
/** `images`: the product image shown when the customer picks each value, in the order of `values` ('' = none). */
export type ProductOption = { name: LocalizedText; values: LocalizedText[]; images?: string[] };

import type { BodySection, PageSection, TopSection } from '@/lib/product-page';
import type { SheetColumn } from '@/lib/sheet-columns';

/**
 * Own content of a product's page, all optional. An empty part shows the store's ready text (src/i18n)
 * or is not shown. "Lines" = a list written in one text, one item per line.
 */
export type ProductPage = {
  /** Color of the page, e.g. #a37951. Empty = the store's color. */
  color: string;
  /**
   * Order of the parts beside the photos (`top`) and below them (`body`), and the parts the admin hid.
   * A part missing from the order keeps its default place (lib/product-page.ts).
   */
  layout: { top: TopSection[]; body: BodySection[]; hidden: PageSection[] };
  /** Countdown to the real end of the offer (ISO date), above the offers. Empty or past: not shown. */
  countdown: { ends: string; title: LocalizedText };
  /** Short benefits under the title. Lines, each may start with an emoji. */
  benefits: LocalizedText;
  /** Words above the quantity offers, e.g. "Autumn offer". */
  offerLabel: LocalizedText;
  /** "Included with your order". `minQty`: the number of pieces from which the customer gets it. */
  included: { icon: string; text: LocalizedText; minQty: number }[];
  /**
   * "Add to your order": another product the customer adds with one tick in the order form, at `discount` percent
   * below its price in their country. It goes in the same order and parcel. `product` null: nothing is offered.
   * `packSku`: code of the COD Services pack of both products, sent instead of their two codes. Empty: no pack.
   */
  bump: { product: number | null; discount: number; title: LocalizedText; text: LocalizedText; packSku: string };
  /**
   * Offer of the thank-you page: products the customer adds to this order with one tap during the first minutes
   * after ordering (UPSELL_MINUTES), at `discount` percent below their price. Same order and parcel, no new form.
   * No products: no offer.
   */
  upsell: { products: number[]; discount: number; title: LocalizedText };
  /** Texts that open on tap under the order form, e.g. the size guide. */
  details: { title: LocalizedText; text: LocalizedText }[];
  /** Uploaded videos (/media/12), links to MP4 or WebM files, or YouTube links. */
  videos: string[];
  videosTitle: LocalizedText;
  /** Questions about this product, shown before the store's own ones. */
  faq: { q: LocalizedText; a: LocalizedText }[];
  /** Reviews of customers: round photo (optional), name, 1 to 5 stars and a text. Their average is shown under the title. */
  reviews: { name: string; photo: string; rating: number; text: LocalizedText }[];
  beforeAfter: { before: string; after: string; title: LocalizedText; text: LocalizedText };
  /** Images with a title and a text: large under them ("wide") or beside them ("side"). */
  blocks: { image: string; layout: 'wide' | 'side'; title: LocalizedText; text: LocalizedText }[];
  /** Days of guarantee: null = the store's (lib/config.ts), 0 = no guarantee section. */
  guaranteeDays: number | null;
  /**
   * Own look of the guarantee section. `image`: shown in place of the gold seal, e.g. a certificate or a badge
   * of your own. `title` and `text` empty: the store's ready sentences, which name the number of days.
   */
  guarantee: { image: string; title: LocalizedText; text: LocalizedText };
  /** Table "ours ✓ / others ✗". `rows`: lines. `ours`: name of our column, the store's name by default. */
  compare: { title: LocalizedText; text: LocalizedText; rows: LocalizedText; ours: LocalizedText };
  /** Phrases of the moving band. Lines. */
  marquee: LocalizedText;
  /** Cards with an emoji, a title and a short text, e.g. "Why our customers choose it". */
  features: { title: LocalizedText; items: { icon: string; title: LocalizedText; text: LocalizedText }[] };
  /** Other products to suggest: the chosen ids in this order, or (empty) the store's first other products. */
  related: { title: LocalizedText; products: number[] };
  /** Band with a title, a text and the order button. Empty texts = the store's ready ones. */
  cta: { title: LocalizedText; text: LocalizedText };
};

export const ORDER_STATUSES = [
  'new',
  'no_answer',
  'postponed',
  'confirmed',
  'shipped',
  'delivered',
  'returned',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ADMIN_ROLES = ['owner', 'manager', 'confirmer'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROUNDING_MODES = ['exact', 'whole', 'end9', 'end90', 'end99', 'tens', 'hundreds', 'thousands'] as const;
export type Rounding = (typeof ROUNDING_MODES)[number];

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType() {
    return 'bytea';
  },
});

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

/* ───────────────────────── Admin & auth ───────────────────────── */

export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').$type<AdminRole>().notNull().default('confirmer'),
  active: boolean('active').notNull().default(true),
  /** Language of the admin panel for this member: ar, fr, en or es (see src/i18n/admin/config.ts). */
  locale: varchar('locale', { length: 8 }).notNull().default('ar'),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the cookie token: a leaked database row cannot be used as a cookie. */
    id: text('id').primaryKey(),
    adminId: integer('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_admin_idx').on(t.adminId)],
);

/* ───────────────────────── Markets (country + currency) ───────────────────────── */

export const markets = pgTable('markets', {
  id: serial('id').primaryKey(),
  /** ISO 3166-1 alpha-2 country code, e.g. MA, SA, FR. */
  country: varchar('country', { length: 2 }).notNull().unique(),
  /** ISO 4217 currency code, e.g. MAD, SAR, EUR. Any world currency. */
  currency: varchar('currency', { length: 3 }).notNull(),
  /** How many units of this market's currency equal 1 unit of the store base currency. */
  rate: doublePrecision('rate').notNull().default(1),
  /** How converted prices are rounded (e.g. end9 → 189, 199). */
  rounding: text('rounding').$type<Rounding>().notNull().default('exact'),
  /** Update `rate` every day from a public exchange-rate feed. */
  autoRate: boolean('auto_rate').notNull().default(false),
  rateUpdatedAt: timestamp('rate_updated_at', { withTimezone: true }),
  /** Storefront language for visitors of this country (links without a language, e.g. /p/watch?m=MA). */
  language: varchar('language', { length: 8 }).$type<Locale>().notNull().default('ar'),
  /** Arabic dialect of the storefront texts in this country (ar-MA, ar-EG…), null = standard Arabic. */
  dialect: varchar('dialect', { length: 8 }).$type<Dialect>(),
  /**
   * Delivery fee charged to the customer and courier cost, in minor units of the market currency.
   * Used when the market has no city list: the customer then types their city.
   */
  shippingFee: integer('shipping_fee').notNull().default(0),
  shippingCost: integer('shipping_cost').notNull().default(0),
  isDefault: boolean('is_default').notNull().default(false),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
});

export const cities = pgTable(
  'cities',
  {
    id: serial('id').primaryKey(),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'cascade' }),
    name: jsonb('name').$type<LocalizedText>().notNull(),
    /** Delivery fee charged to the customer (minor units of the market currency). */
    shippingFee: integer('shipping_fee').notNull().default(0),
    /** What the courier charges you per parcel (minor units of the market currency). Used for profit. */
    shippingCost: integer('shipping_cost').notNull().default(0),
    active: boolean('active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('cities_market_idx').on(t.marketId)],
);

/* ───────────────────────── Catalog ───────────────────────── */

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  /** Product code in the COD platform or warehouse, sent with each order. Several products may share one. */
  sku: text('sku'),
  name: jsonb('name').$type<LocalizedText>().notNull(),
  description: jsonb('description').$type<LocalizedText>().notNull().default({}),
  /** Selling price for 1 piece, in minor units of the store base currency. */
  price: integer('price').notNull(),
  comparePrice: integer('compare_price'),
  /** Your unit cost (base currency, minor units). Used for profit reports. */
  cost: integer('cost').notNull().default(0),
  stock: integer('stock').notNull().default(0),
  trackStock: boolean('track_stock').notNull().default(true),
  images: jsonb('images').$type<string[]>().notNull().default([]),
  offers: jsonb('offers').$type<ProductOffer[]>().notNull().default([]),
  options: jsonb('options').$type<ProductOption[]>().notNull().default([]),
  page: jsonb('page').$type<Partial<ProductPage>>().notNull().default({}),
  freeShipping: boolean('free_shipping').notNull().default(false),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Optional fixed price of a product in one market (otherwise it is converted from the base price). */
export const productPrices = pgTable(
  'product_prices',
  {
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'cascade' }),
    price: integer('price').notNull(),
    comparePrice: integer('compare_price'),
  },
  (t) => [primaryKey({ columns: [t.productId, t.marketId] })],
);

/**
 * Optional cost of one piece of a product in one market, in that market's currency (minor units), when it differs
 * from the product's cost (e.g. imported at a higher price). Each order saves it for the profit reports.
 * Admin only: never read by the storefront.
 */
export const productCosts = pgTable(
  'product_costs',
  {
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'cascade' }),
    cost: integer('cost').notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.marketId] })],
);

/**
 * What a product does in one market. A product with no row for a market behaves as before: shown there.
 * `hidden`: customers of that country never see the product, on the home page or at its own address.
 */
export const productMarkets = pgTable(
  'product_markets',
  {
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'cascade' }),
    hidden: boolean('hidden').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.productId, t.marketId] })],
);

export const media = pgTable('media', {
  id: serial('id').primaryKey(),
  mime: text('mime').notNull(),
  size: integer('size').notNull(),
  data: bytea('data').notNull(),
  createdAt: createdAt(),
});

/* ───────────────────────── Customers & orders ───────────────────────── */

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  /** E.164 phone number, e.g. +212612345678. One customer per phone. */
  phone: text('phone').notNull().unique(),
  name: text('name').notNull(),
  createdAt: createdAt(),
});

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    /** Random public id used in the thank-you URL, so order pages cannot be guessed. */
    token: text('token').notNull().unique(),
    status: text('status').$type<OrderStatus>().notNull().default('new'),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id),
    cityId: integer('city_id').references(() => cities.id, { onDelete: 'set null' }),

    // Snapshot of what the customer entered (kept even if the city or product changes later).
    customerName: text('customer_name').notNull(),
    phone: text('phone').notNull(),
    country: varchar('country', { length: 2 }).notNull(),
    cityName: text('city_name').notNull(),
    address: text('address').notNull(),
    notes: text('notes'),
    /** Language (or Arabic dialect, e.g. ar-MA) the customer ordered in. */
    locale: varchar('locale', { length: 16 }).notNull(),

    // Money, in minor units of `currency`.
    currency: varchar('currency', { length: 3 }).notNull(),
    subtotal: integer('subtotal').notNull(),
    shippingFee: integer('shipping_fee').notNull().default(0),
    total: integer('total').notNull(),
    shippingCost: integer('shipping_cost').notNull().default(0),
    /** Market rate at order time (units of `currency` per 1 base currency unit), for reports. */
    fxRate: doublePrecision('fx_rate').notNull().default(1),

    // Operations
    callAttempts: integer('call_attempts').notNull().default(0),
    stockReserved: boolean('stock_reserved').notNull().default(false),
    courier: text('courier'),
    trackingNumber: text('tracking_number'),
    assignedTo: integer('assigned_to').references(() => admins.id, { onDelete: 'set null' }),

    // Attribution & anti-fraud
    ip: text('ip'),
    userAgent: text('user_agent'),
    utmSource: text('utm_source'),
    utmMedium: text('utm_medium'),
    utmCampaign: text('utm_campaign'),
    utmContent: text('utm_content'),
    fbp: text('fbp'),
    fbc: text('fbc'),
    /**
     * Where the customer came from, copied from their visit that day (facebook, tiktok, google, direct…), with
     * their device and the first page they saw (/p/smart-watch). Empty for orders made before December 2026.
     */
    trafficSource: varchar('traffic_source', { length: 40 }),
    device: varchar('device', { length: 8 }).$type<Device>(),
    landingPage: varchar('landing_page', { length: 200 }),
    /**
     * The visitor of that visit (`visits.visitor`, a key that changes every day), empty when no visit was counted (a
     * team member signed in to the panel, a browser that blocks scripts). Counts the visitors who ordered: the
     * conversion rate.
     */
    visitor: varchar('visitor', { length: 32 }),

    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  },
  (t) => [
    index('orders_status_idx').on(t.status),
    index('orders_created_idx').on(t.createdAt),
    index('orders_phone_idx').on(t.phone),
    index('orders_ip_idx').on(t.ip, t.createdAt),
    index('orders_customer_idx').on(t.customerId),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    variant: text('variant'),
    quantity: integer('quantity').notNull(),
    /** Total for this line in the order currency (offers make the unit price uneven). */
    lineTotal: integer('line_total').notNull(),
    /** Unit cost in the base currency at order time. */
    unitCost: integer('unit_cost').notNull().default(0),
    /**
     * Where the customer chose it: the product of the page ("page"), «أضف إلى طلبك» in the order form ("bump"),
     * or the offer of the thank-you page after ordering ("upsell").
     */
    source: text('source').$type<OrderItemSource>().notNull().default('page'),
  },
  (t) => [index('order_items_order_idx').on(t.orderId), index('order_items_product_idx').on(t.productId)],
);

export type OrderItemSource = 'page' | 'bump' | 'upsell';

/** Timeline of an order: creation, status changes, edits, notes. */
export const orderEvents = pgTable(
  'order_events',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    adminId: integer('admin_id').references(() => admins.id, { onDelete: 'set null' }),
    type: text('type').$type<'created' | 'status' | 'edit' | 'note' | 'duplicate'>().notNull(),
    fromStatus: text('from_status').$type<OrderStatus>(),
    toStatus: text('to_status').$type<OrderStatus>(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId)],
);

export const blacklist = pgTable('blacklist', {
  id: serial('id').primaryKey(),
  phone: text('phone').unique(),
  ip: text('ip').unique(),
  reason: text('reason'),
  createdBy: integer('created_by').references(() => admins.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/* ───────────────────────── Ad pixels ───────────────────────── */

export const PIXEL_PLATFORMS = ['meta', 'tiktok', 'google'] as const;
export type PixelPlatform = (typeof PIXEL_PLATFORMS)[number];

/**
 * Pixels of the ad platforms. Each one can be limited to some countries and products (empty = all).
 * The browser sends PageView, ViewContent, InitiateCheckout and Purchase. With an access token, Meta and
 * TikTok also receive each order from the server (Conversions API / Events API), deduplicated by event id.
 */
export const pixels = pgTable(
  'pixels',
  {
    id: serial('id').primaryKey(),
    platform: text('platform').$type<PixelPlatform>().notNull(),
    /** Meta pixel (dataset) ID, TikTok pixel code or Google tag ID (AW-…, G-…). Public. */
    pixelId: text('pixel_id').notNull(),
    /** Admin label, e.g. "Morocco ad account". */
    name: text('name'),
    /** Google Ads: label of the purchase conversion (the part after "/" in send_to). */
    conversionLabel: text('conversion_label'),
    /** Meta / TikTok server events. Secret: never sent to the browser nor shown again. */
    accessToken: text('access_token'),
    /** Code of the platform's "Test events" tool, only while testing. */
    testEventCode: text('test_event_code'),
    /** Countries (ISO codes) where the pixel works. Empty = every country. */
    countries: jsonb('countries').$type<string[]>().notNull().default([]),
    /** Products the pixel works for. Empty = every product. */
    productIds: jsonb('product_ids').$type<number[]>().notNull().default([]),
    active: boolean('active').notNull().default(true),
    /** Last server event: when it was sent and the platform's error, if any. */
    serverSentAt: timestamp('server_sent_at', { withTimezone: true }),
    serverError: text('server_error'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('pixels_platform_id_idx').on(t.platform, t.pixelId)],
);

/* ───────────────────────── Order integrations ───────────────────────── */

export const INTEGRATION_KINDS = ['sheet', 'codservices', 'webhook'] as const;
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number];

/** When an order is sent: as soon as it arrives, or once the team has confirmed it by phone. */
export const SEND_TRIGGERS = ['new', 'confirmed'] as const;
export type SendTrigger = (typeof SEND_TRIGGERS)[number];

/**
 * Places that receive the store's orders: a Google Sheet (through a small script inside the sheet),
 * a Google Sheet in the format COD Services imports, or any other platform (webhook).
 */
export const integrations = pgTable('integrations', {
  id: serial('id').primaryKey(),
  kind: text('kind').$type<IntegrationKind>().notNull(),
  /** Admin label, e.g. "Lebanon orders". */
  name: text('name'),
  /** Web app address of the sheet's script, or the webhook address. Null until the setup is finished. */
  url: text('url'),
  /** Shared secret: written in the sheet's script, or the key that signs webhooks. */
  secret: text('secret').notNull(),
  /** Address of the Google Sheet itself, reported by its script. */
  sheetUrl: text('sheet_url'),
  sendOn: text('send_on').$type<SendTrigger>().notNull().default('new'),
  /** Countries (ISO codes) whose orders are sent. Empty = every country. */
  countries: jsonb('countries').$type<string[]>().notNull().default([]),
  /**
   * Google Sheets: the columns set by the admin, to match a platform's own sheet (lib/sheet-columns.ts).
   * Null = the kind's columns, which the store writes itself in an empty file.
   */
  columns: jsonb('columns').$type<SheetColumn[]>(),
  /**
   * Where the store asks what the delivery company did with its orders, e.g. the Codclear address that answers
   * `{ orders: [{ ref, status, date }] }`. Empty: the store never asks, and its statuses stay as the admin sets them.
   */
  statusUrl: text('status_url'),
  /** How far the last answer reached: the next question starts there, so each change is read once. */
  statusSince: timestamp('status_since', { withTimezone: true }),
  /** Result of the last question, for the settings card: when, how many changed, and what went wrong. */
  statusLast: jsonb('status_last').$type<StatusPullResult>(),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
});

/** One line about the last status question, shown on the integration's card. */
export type StatusPullResult = { at: string; read: number; changed: number; unknown: number; error?: string };

/** One order sent to one integration: sent (`sentAt`), failed (`error`) or still waiting (neither). */
export const orderDeliveries = pgTable(
  'order_deliveries',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    integrationId: integer('integration_id')
      .notNull()
      .references(() => integrations.id, { onDelete: 'cascade' }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    /** Next automatic try. Null when the order arrived, or after the last try. */
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    /** Set while the order is being sent, so that it is never sent twice at the same time. */
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('order_deliveries_order_integration_idx').on(t.orderId, t.integrationId),
    index('order_deliveries_integration_idx').on(t.integrationId),
    index('order_deliveries_next_idx').on(t.nextAttemptAt),
  ],
);

/* ───────────────────────── Store settings ───────────────────────── */

/**
 * Settings edited in the admin panel, one JSON value per key: 'home' (the home page and the bar above every page,
 * lib/home.ts) and 'home:draft' (its unpublished version, shown only in the editor's preview).
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<unknown>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────────────────── Visitors ───────────────────────── */

export const DEVICES = ['mobile', 'tablet', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];

/**
 * Visitors of the store, one row per visitor and day. No cookie and no IP address are kept: `visitor` is a hash of
 * the IP address and the browser with a key that changes every day, so a visitor cannot be followed from day to day.
 */
export const visits = pgTable(
  'visits',
  {
    /** The store's local day, e.g. 2026-12-10. */
    day: date('day', { mode: 'string' }).notNull(),
    visitor: varchar('visitor', { length: 32 }).notNull(),
    /** Country of the store the visitor saw (its market). */
    country: varchar('country', { length: 2 }),
    /** Where the first page of the day came from: facebook, tiktok, google, direct… */
    source: varchar('source', { length: 40 }).notNull(),
    device: varchar('device', { length: 8 }).$type<Device>().notNull(),
    /** Pages seen that day. */
    pages: integer('pages').notNull().default(1),
    /** First page of the day, without its language: /p/smart-watch, / … */
    landing: varchar('landing', { length: 200 }),
    firstSeen: timestamp('first_seen', { withTimezone: true }).notNull().defaultNow(),
    /** Last page seen: the visitors of the last minutes are the visitors «now» of the live view. */
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.day, t.visitor] })],
);

/**
 * Visitors of each product page, one row per visitor, product and day, for the visitors and the conversion of a
 * product. `visitor` is the same hash as in `visits` that day, so the source, device and country come from there.
 */
export const productViews = pgTable(
  'product_views',
  {
    day: date('day', { mode: 'string' }).notNull(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    visitor: varchar('visitor', { length: 32 }).notNull(),
    /** Times the page was seen that day. */
    views: integer('views').notNull().default(1),
    firstSeen: timestamp('first_seen', { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.day, t.productId, t.visitor] })],
);

export type Market = typeof markets.$inferSelect;
export type Pixel = typeof pixels.$inferSelect;
export type City = typeof cities.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type Admin = typeof admins.$inferSelect;
export type Integration = typeof integrations.$inferSelect;
export type OrderDelivery = typeof orderDeliveries.$inferSelect;
