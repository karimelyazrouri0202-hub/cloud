import crypto from 'node:crypto';
import { and, count, countDistinct, desc, eq, gt, gte, lt, lte, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { productViews, products, settings, visits, type Device } from '@/db/schema';
import { addDays, dayKey, localHour } from './time';

/* ───────────────────────── Counting a visit ───────────────────────── */

/** Programs that read pages (search engines, link previews, monitors): not visitors. */
const BOT = /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|meta-externalagent|headless|lighthouse|pagespeed|pingdom|uptime|preview|python|curl|wget|httpclient|axios|node-fetch|go-http|okhttp|java\//i;

/** Websites the visitors come from, by the host of the page that linked to the store. */
const REFERRERS: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|fb\.watch|messenger\.com)$/, 'facebook'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)snapchat\.com$/, 'snapchat'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, 'x'],
  [/(^|\.)(whatsapp\.com|whatsapp\.net|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, 'pinterest'],
];

/** Usual spellings of `utm_source` in ad links. */
const UTM_ALIASES: Record<string, string> = {
  fb: 'facebook',
  meta: 'facebook',
  ig: 'instagram',
  tt: 'tiktok',
  'tik tok': 'tiktok',
  snap: 'snapchat',
  sc: 'snapchat',
  yt: 'youtube',
  wa: 'whatsapp',
  adwords: 'google',
  gads: 'google',
  twitter: 'x',
};

/**
 * Where the visitor came from: the `utm_source` of the link, the click id an ad platform adds to it, or the
 * website of the previous page. 'direct' when nothing tells (typed address, saved link, some apps).
 */
export function sourceOf(search: string, referrer: string, storeHost: string): string {
  const params = new URLSearchParams(search);
  const utm = params.get('utm_source')?.trim().toLowerCase();
  if (utm) {
    const name = UTM_ALIASES[utm] ?? utm.replace(/[^\p{L}\p{N}._ -]/gu, '').trim();
    if (name) return name.slice(0, 40);
  }
  if (params.has('fbclid')) return 'facebook';
  if (params.has('ttclid')) return 'tiktok';
  if (params.has('gclid') || params.has('gbraid') || params.has('wbraid')) return 'google';
  if (params.has('ScCid') || params.has('sccid')) return 'snapchat';
  let host = '';
  try {
    host = new URL(referrer).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'direct';
  }
  if (!host || host === storeHost.replace(/:\d+$/, '').replace(/^www\./, '').toLowerCase()) return 'direct';
  return REFERRERS.find(([pattern]) => pattern.test(host))?.[1] ?? host.slice(0, 40);
}

export function deviceOf(userAgent: string): Device {
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(userAgent)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android|IEMobile|Opera Mini/i.test(userAgent)) return 'mobile';
  return 'desktop';
}

const SALT_KEY = 'visits:salt';
let saltCache: { day: string; salt: string } | null = null;

/**
 * Key of the visitor hash, new every day and kept only for that day, so that the hashes of two days cannot be linked
 * and an IP address cannot be found back from a hash once the day is over.
 */
async function dailySalt(day: string): Promise<string> {
  if (saltCache?.day === day) return saltCache.salt;
  const db = await getDb();
  const fresh = { day, salt: crypto.randomBytes(16).toString('hex') };
  // Another request (or server) may have made today's key first: keep that one.
  await db
    .insert(settings)
    .values({ key: SALT_KEY, value: fresh })
    .onConflictDoUpdate({ target: settings.key, set: { value: fresh, updatedAt: new Date() }, setWhere: sql`${settings.value}->>'day' <> ${day}` });
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, SALT_KEY)).limit(1);
  const saved = row?.value as { day?: unknown; salt?: unknown } | undefined;
  const salt = saved?.day === day && typeof saved.salt === 'string' ? saved.salt : fresh.salt;
  saltCache = { day, salt };
  return salt;
}

/** Visits are kept about 13 months. */
const KEEP_DAYS = 400;

/** The page of a path without its language, for the landing pages: /ar/p/smart-watch → /p/smart-watch, /fr → /. */
export function pageOfPath(path: string): string {
  const page = path.replace(/^\/[a-z]{2}(?=\/|$)/, '').replace(/\/+$/, '');
  return (page || '/').slice(0, 200);
}

/** The visitor of a request today: the same hash as the visit counter, so an order finds the visit it came from. */
async function visitorOf(ip: string | null, userAgent: string, day: string): Promise<string> {
  const salt = await dailySalt(day);
  return crypto.createHash('sha256').update(`${salt}|${ip ?? ''}|${userAgent}`).digest('hex').slice(0, 32);
}

/** The product of a product page (/ar/p/smart-watch), or null for other pages. */
async function productOfPath(path: string): Promise<number | null> {
  const match = /^\/[a-z]{2}\/p\/([^/?#]+)\/?$/.exec(path);
  if (!match) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  const db = await getDb();
  const [row] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.slug, slug), eq(products.active, true)))
    .limit(1);
  return row?.id ?? null;
}

/**
 * Counts a page seen in the store: a new visitor of the day, or one more page of a visitor already counted. A
 * product page is also counted for its product.
 */
export async function recordVisit(input: {
  ip: string | null;
  userAgent: string | null;
  storeHost: string;
  country: string | null;
  /** Path of the page, e.g. /ar/p/smart-watch. */
  path: string;
  search: string;
  referrer: string;
}): Promise<void> {
  const userAgent = input.userAgent ?? '';
  if (!userAgent || BOT.test(userAgent)) return;
  const now = new Date();
  const day = dayKey(now);
  const visitor = await visitorOf(input.ip, userAgent, day);
  const db = await getDb();
  await db
    .insert(visits)
    .values({
      day,
      visitor,
      country: input.country,
      source: sourceOf(input.search, input.referrer, input.storeHost),
      device: deviceOf(userAgent),
      landing: pageOfPath(input.path),
      firstSeen: now,
      lastSeen: now,
    })
    .onConflictDoUpdate({ target: [visits.day, visits.visitor], set: { pages: sql`${visits.pages} + 1`, lastSeen: now } });
  const productId = await productOfPath(input.path);
  if (productId !== null) {
    await db
      .insert(productViews)
      .values({ day, productId, visitor, firstSeen: now, lastSeen: now })
      .onConflictDoUpdate({
        target: [productViews.day, productViews.productId, productViews.visitor],
        set: { views: sql`${productViews.views} + 1`, lastSeen: now },
      });
  }
  // Now and then, forget the oldest visits.
  if (Math.random() < 0.002) {
    const oldest = addDays(day, -KEEP_DAYS);
    await db.delete(productViews).where(lt(productViews.day, oldest));
    await db.delete(visits).where(lt(visits.day, oldest));
  }
}

/**
 * Where an order comes from: the source, device and first page of the customer's visit today, and the visitor of
 * that visit. Without a visit (a team member signed in to the panel, a browser that blocks scripts), the source of
 * the ad link and the device of the browser, and no visitor: the order is not counted in the conversion rate.
 */
export async function visitAttribution(input: {
  ip: string | null;
  userAgent: string | null;
  utmSource: string;
  fbclid: boolean;
}): Promise<{ source: string; device: Device; landing: string | null; visitor: string | null }> {
  const userAgent = input.userAgent ?? '';
  const fallback = {
    source: sourceOf(`?${new URLSearchParams({ utm_source: input.utmSource, ...(input.fbclid ? { fbclid: '1' } : {}) })}`, '', ''),
    device: deviceOf(userAgent),
    landing: null,
    visitor: null,
  };
  if (!userAgent) return fallback;
  const day = dayKey(new Date());
  const db = await getDb();
  const visitor = await visitorOf(input.ip, userAgent, day);
  const [visit] = await db
    .select({ source: visits.source, device: visits.device, landing: visits.landing })
    .from(visits)
    .where(and(eq(visits.day, day), eq(visits.visitor, visitor)))
    .limit(1);
  return visit ? { source: visit.source, device: visit.device, landing: visit.landing, visitor } : fallback;
}

/* ───────────────────────── Reports ───────────────────────── */

/** Visitors of one country (the store they saw) and/or of one product page. null: all. */
export type VisitFilter = { country: string | null; productId: number | null };

/** The visitors of a period that match the filter: of the country, and who saw the page of the product that day. */
function visitorsOf(from: string, to: string, filter: VisitFilter) {
  return and(
    gte(visits.day, from),
    lte(visits.day, to),
    filter.country ? eq(visits.country, filter.country) : undefined,
    filter.productId === null
      ? undefined
      : sql`exists (select 1 from ${productViews} where ${productViews.day} = ${visits.day} and ${productViews.visitor} = ${visits.visitor} and ${productViews.productId} = ${filter.productId})`,
  );
}

export type VisitRow = { day: string; hour: number; visitors: number };

/**
 * Visitors of each day from `from` to `to` (local days). `byHour` (one-day reports): one row per visitor, with the
 * local hour of their first page.
 */
export async function visitsBetween(from: string, to: string, byHour: boolean, filter: VisitFilter): Promise<VisitRow[]> {
  const db = await getDb();
  const where = visitorsOf(from, to, filter);
  if (byHour) {
    const rows = await db.select({ day: visits.day, firstSeen: visits.firstSeen }).from(visits).where(where);
    return rows.map((r) => ({ day: r.day, hour: localHour(r.firstSeen), visitors: 1 }));
  }
  const rows = await db.select({ day: visits.day, visitors: count() }).from(visits).where(where).groupBy(visits.day);
  return rows.map((r) => ({ ...r, hour: 0 }));
}

/**
 * Totals of a period: visitors, pages seen (with a product: times its page was seen), and visitors by source,
 * device and country.
 */
export async function visitBreakdown(from: string, to: string, filter: VisitFilter) {
  const db = await getDb();
  const where = visitorsOf(from, to, filter);
  const [[totals], sources, devices, countries, landings, [viewers], [views]] = await Promise.all([
    db.select({ visitors: count(), pages: sql<number>`coalesce(sum(${visits.pages}), 0)`.mapWith(Number) }).from(visits).where(where),
    db.select({ source: visits.source, visitors: count() }).from(visits).where(where).groupBy(visits.source).orderBy(sql`count(*) desc`),
    db.select({ device: visits.device, visitors: count() }).from(visits).where(where).groupBy(visits.device),
    db.select({ country: visits.country, visitors: count() }).from(visits).where(where).groupBy(visits.country),
    db
      .select({ page: visits.landing, visitors: count() })
      .from(visits)
      .where(and(where, sql`${visits.landing} is not null`))
      .groupBy(visits.landing)
      .orderBy(desc(count()))
      .limit(50),
    // Visitors who opened at least one product page.
    db
      .select({ n: countDistinct(visits.visitor) })
      .from(visits)
      .where(
        and(
          where,
          sql`exists (select 1 from ${productViews} where ${productViews.day} = ${visits.day} and ${productViews.visitor} = ${visits.visitor})`,
        ),
      ),
    filter.productId === null
      ? Promise.resolve([undefined])
      : db
          .select({ views: sql<number>`coalesce(sum(${productViews.views}), 0)`.mapWith(Number) })
          .from(productViews)
          .innerJoin(visits, and(eq(visits.day, productViews.day), eq(visits.visitor, productViews.visitor)))
          .where(and(eq(productViews.productId, filter.productId), where)),
  ]);
  return {
    visitors: totals?.visitors ?? 0,
    pages: views ? views.views : (totals?.pages ?? 0),
    /** Visitors who opened a product page (a visitor counted once a day). */
    productViewers: viewers?.n ?? 0,
    sources,
    devices,
    byCountry: new Map(countries.filter((c) => c.country).map((c) => [c.country as string, c.visitors])),
    landings: landings.map((row) => ({ page: row.page as string, visitors: row.visitors })),
  };
}

/** Visitors of each product page in a period (of one country, or of all). */
export async function productVisitors(from: string, to: string, country: string | null): Promise<Map<number, number>> {
  const db = await getDb();
  const rows = await db
    .select({ productId: productViews.productId, visitors: count() })
    .from(productViews)
    .innerJoin(visits, and(eq(visits.day, productViews.day), eq(visits.visitor, productViews.visitor)))
    .where(and(gte(productViews.day, from), lte(productViews.day, to), country ? eq(visits.country, country) : undefined))
    .groupBy(productViews.productId);
  return new Map(rows.map((r) => [r.productId, r.visitors]));
}

/* ───────────────────────── Live view ───────────────────────── */

/** A visitor is «on the store now» when they opened a page in the last minutes. */
export const LIVE_MINUTES = 5;

/** Visitors on the store now: their number, where they are, where they came from, their devices and products. */
export async function liveVisitors(now = new Date()) {
  const db = await getDb();
  const day = dayKey(now);
  const since = new Date(now.getTime() - LIVE_MINUTES * 60_000);
  const active = and(eq(visits.day, day), gt(visits.lastSeen, since));
  const [[total], [onProducts], countries, sources, devices, viewing] = await Promise.all([
    db.select({ n: count() }).from(visits).where(active),
    db
      .select({ n: countDistinct(productViews.visitor) })
      .from(productViews)
      .where(and(eq(productViews.day, day), gt(productViews.lastSeen, since))),
    db.select({ country: visits.country, visitors: count() }).from(visits).where(active).groupBy(visits.country).orderBy(desc(count())),
    db.select({ source: visits.source, visitors: count() }).from(visits).where(active).groupBy(visits.source).orderBy(desc(count())),
    db.select({ device: visits.device, visitors: count() }).from(visits).where(active).groupBy(visits.device).orderBy(desc(count())),
    db
      .select({ productId: productViews.productId, visitors: countDistinct(productViews.visitor) })
      .from(productViews)
      .where(and(eq(productViews.day, day), gt(productViews.lastSeen, since)))
      .groupBy(productViews.productId)
      .orderBy(desc(countDistinct(productViews.visitor))),
  ]);
  return {
    visitors: total?.n ?? 0,
    countries: countries.map((row) => ({ country: row.country ?? '', visitors: row.visitors })),
    sources,
    devices,
    /** Products whose page is open now, with their visitors. */
    products: viewing,
    /** Visitors on a product page now. */
    onProductPages: onProducts?.n ?? 0,
  };
}
