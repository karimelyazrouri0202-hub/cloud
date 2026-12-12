import crypto from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import { domainToUnicode } from 'node:url';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { cache } from 'react';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { PREVIEW_HEADER } from './settings';

/**
 * The store's own domains («الدومين», like Shopify's Settings → Domains): the domains the admin connected, which one is
 * the primary, and whether each one really reaches this store. Saved as one JSON value in the table `settings`.
 */

export const DOMAINS_KEY = 'domains';
export const MAX_DOMAINS = 10;
/** Path every copy of the store answers with its own id, so a check knows the domain reaches this very store. */
export const CHECK_PATH = '/api/domain-check';

/**
 * Why a domain does not reach the store yet:
 *  - dns: the domain has no address yet (records not added, or not spread yet: up to 48 hours);
 *  - elsewhere: it opens another website (old records still there, or the hosting does not know the domain);
 *  - redirect: the hosting sends it to another address (e.g. mystore.com → www.mystore.com): that one is the domain
 *    to connect. Never followed, so the store can never send a visitor back and forth between two addresses;
 *  - ssl: it reaches the store, but https (the security certificate) is not ready yet;
 *  - unreachable: no answer at all.
 */
export type DomainProblem = 'dns' | 'elsewhere' | 'redirect' | 'ssl' | 'unreachable';
export type DomainStatus = 'pending' | 'connected' | 'failed';

export type Domain = {
  /** Lower case, non-Latin letters in their xn-- form: mystore.com, www.mystore.com or shop.mystore.com. */
  host: string;
  /** Visitors of every other address of the store are sent here, once it is connected. */
  primary: boolean;
  /** pending: never reached the store yet. failed: was connected, then stopped reaching it. */
  status: DomainStatus;
  problem: DomainProblem | null;
  /** Addresses the domain pointed to at the last check (A records, or the CNAME of a subdomain). */
  seen: string[];
  addedAt: string;
  checkedAt: string | null;
  connectedAt: string | null;
};

type Saved = { storeId: string; domains: Domain[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const PROBLEMS: DomainProblem[] = ['dns', 'elsewhere', 'redirect', 'ssl', 'unreachable'];
const STATUSES: DomainStatus[] = ['pending', 'connected', 'failed'];

function fullDomain(value: unknown): Domain | null {
  if (!isRecord(value) || typeof value.host !== 'string' || !isDomainName(value.host)) return null;
  const date = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
  return {
    host: value.host,
    primary: value.primary === true,
    status: STATUSES.includes(value.status as DomainStatus) ? (value.status as DomainStatus) : 'pending',
    problem: PROBLEMS.includes(value.problem as DomainProblem) ? (value.problem as DomainProblem) : null,
    seen: Array.isArray(value.seen) ? value.seen.filter((v): v is string => typeof v === 'string').slice(0, 8) : [],
    addedAt: date(value.addedAt) ?? new Date(0).toISOString(),
    checkedAt: date(value.checkedAt),
    connectedAt: date(value.connectedAt),
  };
}

async function readSaved(): Promise<Saved | null> {
  const db = await getDb();
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, DOMAINS_KEY)).limit(1);
  const value = row?.value;
  if (!isRecord(value) || typeof value.storeId !== 'string' || !/^[a-f0-9]{32}$/.test(value.storeId)) return null;
  const domains = (Array.isArray(value.domains) ? value.domains : []).map(fullDomain).filter((d): d is Domain => d !== null);
  // At most one primary domain.
  let primary = false;
  for (const domain of domains) {
    if (domain.primary && primary) domain.primary = false;
    primary ||= domain.primary;
  }
  return { storeId: value.storeId, domains };
}

async function write(value: Saved): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key: DOMAINS_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** The saved domains, and the store's id (made the first time). */
export async function loadDomains(): Promise<Saved> {
  const saved = await readSaved();
  if (saved) return saved;
  const fresh: Saved = { storeId: crypto.randomBytes(16).toString('hex'), domains: [] };
  await write(fresh);
  return fresh;
}

/** Changes the saved domains: `change` gets a copy and returns the new list. */
export async function updateDomains(change: (domains: Domain[]) => Domain[]): Promise<Domain[]> {
  const saved = await loadDomains();
  const domains = change(saved.domains.map((d) => ({ ...d, seen: [...d.seen] })));
  await write({ storeId: saved.storeId, domains });
  return domains;
}

/* ───────────────────────── Names ───────────────────────── */

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
/** Endings that never reach the internet. */
const PRIVATE_ENDINGS = /(^|\.)(localhost|local|test|example|invalid|internal|lan|home|onion)$/;

/** Whether this is a public domain name the store can be served on (not an IP address, not localhost…). */
export function isDomainName(host: string): boolean {
  if (host.length > 253 || isIP(host) || PRIVATE_ENDINGS.test(host)) return false;
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return false;
  const top = labels[labels.length - 1];
  return /^[a-z]{2,63}$/.test(top) || /^xn--[a-z0-9-]{1,59}$/.test(top);
}

/**
 * The domain the admin typed, as it is saved: "https://www.MyStore.com/ar" → "www.mystore.com", "مثال.com" → its
 * xn-- form. null when it is not a public domain name.
 */
export function cleanDomain(input: string): string | null {
  let text = input.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  text = text.split(/[/?#\s]/)[0].replace(/\.+$/, '');
  if (!text || text.includes('@')) return null;
  let host: string;
  try {
    host = new URL(`http://${text}`).hostname;
  } catch {
    return null;
  }
  return isDomainName(host) ? host : null;
}

/** The domain as people read it: non-Latin letters instead of their xn-- form. */
export const showDomain = (host: string) => domainToUnicode(host) || host;

/** Second levels sold as one block in some countries: shop.com.sa is a whole domain, like shop.co.uk or shop.co.ma. */
const SECOND_LEVEL = /^(co|com|net|org|gov|edu|ac|gob|info|biz)\.[a-z]{2}$/;

/** A whole domain as bought (mystore.com, mystore.com.sa), not a subdomain of one (shop.mystore.com). */
export function isApex(host: string): boolean {
  const labels = host.split('.');
  if (labels.length === 2) return true;
  return labels.length === 3 && SECOND_LEVEL.test(labels.slice(1).join('.'));
}

/** The domain as bought: shop.mystore.com → mystore.com. */
export function apexOf(host: string): string {
  const labels = host.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join('.');
    if (isApex(candidate)) return candidate;
  }
  return host;
}

/* ───────────────────────── Records to add ───────────────────────── */

/**
 * One record to add. `extra`: for the other address of the same domain (www for mystore.com, mystore.com for
 * www.mystore.com), so that it opens the store too; its visitors are sent to the primary domain.
 */
export type DnsRecord = { type: 'A' | 'CNAME'; name: string; value: string | null; extra: boolean };

/**
 * Where the domain must point: DOMAIN_IP and DOMAIN_CNAME when the hosting gives its own, otherwise Vercel's
 * addresses on Vercel. null: unknown here (the hosting shows it).
 */
export function dnsTarget(): { ip: string | null; cname: string | null } {
  const ip = process.env.DOMAIN_IP?.trim() || null;
  const cname = process.env.DOMAIN_CNAME?.trim().replace(/\.$/, '') || null;
  if (ip || cname) return { ip: ip && isIP(ip) === 4 ? ip : null, cname };
  if (process.env.VERCEL) return { ip: '76.76.21.21', cname: 'cname.vercel-dns.com' };
  return { ip: null, cname: null };
}

/** The records to add at the company the domain was bought from. */
export function recordsFor(host: string): DnsRecord[] {
  const target = dnsTarget();
  const apex = apexOf(host);
  const bare: DnsRecord = { type: 'A', name: '@', value: target.ip, extra: false };
  const www: DnsRecord = { type: 'CNAME', name: 'www', value: target.cname, extra: false };
  if (host === apex) return [bare, { ...www, extra: true }];
  if (host === `www.${apex}`) return [www, { ...bare, extra: true }];
  return [{ type: 'CNAME', name: host.slice(0, host.length - apex.length - 1), value: target.cname, extra: false }];
}

/* ───────────────────────── Checking ───────────────────────── */

function resolver(): Resolver {
  // Public servers: a record just added shows sooner than in the server's own cache.
  const r = new Resolver({ timeout: 3000, tries: 2 });
  r.setServers(['1.1.1.1', '8.8.8.8']);
  return r;
}

/** Where the domain points now: its A addresses, else (a subdomain) its CNAME. */
async function pointsTo(host: string): Promise<string[]> {
  const r = resolver();
  const [cname, ipv4] = await Promise.all([r.resolveCname(host).catch(() => [] as string[]), r.resolve4(host).catch(() => [] as string[])]);
  return [...cname.map((name) => name.replace(/\.$/, '').toLowerCase()), ...ipv4].slice(0, 8);
}

type Answer = 'store' | 'other' | 'redirect' | 'none';

/** Opens the check page on the domain: whether it is this store (its id), another website, or nothing. */
async function answerOf(url: string, storeId: string): Promise<Answer> {
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
      headers: { 'user-agent': 'store-domain-check' },
    });
    if (response.status >= 300 && response.status < 400) return 'redirect';
    const text = (await response.text()).slice(0, 2000);
    try {
      const json = JSON.parse(text) as { store?: unknown };
      return json?.store === storeId ? 'store' : 'other';
    } catch {
      return 'other';
    }
  } catch {
    return 'none';
  }
}

/** Why the domain does not reach the store, null when it does (https answers with this store's id, directly). */
async function problemOf(host: string, storeId: string, seen: string[]): Promise<DomainProblem | null> {
  if (seen.length === 0) return 'dns';
  const secure = await answerOf(`https://${host}${CHECK_PATH}`, storeId);
  if (secure === 'store') return null;
  if (secure === 'redirect') return 'redirect';
  if (secure === 'other') return 'elsewhere';
  // No https answer: does the plain address reach the store (the certificate is not ready yet)?
  const plain = await answerOf(`http://${host}${CHECK_PATH}`, storeId);
  if (plain === 'store' || plain === 'redirect') return 'ssl';
  return plain === 'other' ? 'elsewhere' : 'unreachable';
}

/** Checks one domain now and saves the result. The first domain that connects becomes the primary one. */
export async function checkDomain(host: string): Promise<Domain | null> {
  const { storeId } = await loadDomains();
  const seen = await pointsTo(host);
  const problem = await problemOf(host, storeId, seen);
  const now = new Date().toISOString();
  const domains = await updateDomains((list) => {
    const domain = list.find((d) => d.host === host);
    if (!domain) return list;
    domain.seen = seen;
    domain.checkedAt = now;
    domain.problem = problem;
    if (!problem) {
      domain.status = 'connected';
      domain.connectedAt ??= now;
      if (!list.some((d) => d.primary)) domain.primary = true;
    } else if (domain.status === 'connected') {
      domain.status = 'failed';
    }
    return list;
  });
  return domains.find((d) => d.host === host) ?? null;
}

/* ───────────────────────── The primary domain ───────────────────────── */

/** The primary domain, only once it reaches the store: the store's address in links, and where visitors are sent. */
export const getPrimaryDomain = cache(async (): Promise<string | null> => {
  const saved = await readSaved();
  return saved?.domains.find((d) => d.primary && d.status === 'connected')?.host ?? null;
});

/** Addresses never sent elsewhere: the computer itself while the store is built and tested. */
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$|\.localhost$/;

/** The host of the request, without its port. */
export async function requestHost(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
}

/**
 * Where the visitor of this host should be sent: the primary domain, when there is one and this is another address
 * of the store (its www, the hosting's own address, an older domain). null: stay here.
 */
export async function primaryRedirectHost(host: string): Promise<string | null> {
  if (!host || LOCAL.test(host) || isIP(host.replace(/^\[|\]$/g, ''))) return null;
  const primary = await getPrimaryDomain();
  return primary && host !== primary ? primary : null;
}

/** Set by the proxy on storefront pages: the path and query of the page. */
const URL_HEADER = 'x-store-url';

/**
 * Called by the storefront layout: a visitor of another address of the store (its www, the hosting's own address, an
 * older domain) is sent to the same page on the primary domain. Never for an order being sent (a server action) nor
 * for the pages of the home page editor's preview.
 */
export async function redirectToPrimaryDomain(): Promise<void> {
  const h = await headers();
  if (h.has('next-action') || h.has(PREVIEW_HEADER)) return;
  const target = await primaryRedirectHost(await requestHost());
  if (!target) return;
  const path = h.get(URL_HEADER) ?? '/';
  redirect(`https://${target}${path.startsWith('/') && !path.startsWith('//') ? path : '/'}`);
}

const HOUR = 3600_000;
/** The primary domain is checked again every 6 hours: if it stops reaching the store, visitors are no longer sent there. */
const RECHECK_AFTER = 6 * HOUR;
const memo = globalThis as unknown as { __domainCheckAt?: number };

const domainCheckDue = () => Date.now() - (memo.__domainCheckAt ?? 0) >= HOUR;

/** Checks the primary domain again when its last check is old. At most once an hour per server. Never throws. */
export async function recheckPrimaryDomain(): Promise<void> {
  if (!domainCheckDue()) return;
  memo.__domainCheckAt = Date.now();
  try {
    const saved = await readSaved();
    const primary = saved?.domains.find((d) => d.primary && d.status !== 'pending');
    // Connected: checked again every 6 hours. Stopped: every hour, so it is used again soon after it works again.
    const every = primary?.status === 'connected' ? RECHECK_AFTER : HOUR;
    if (!primary || (primary.checkedAt && Date.now() - Date.parse(primary.checkedAt) < every)) return;
    const checked = await checkDomain(primary.host);
    if (checked?.problem) console.warn(`[domains] ${primary.host} no longer reaches the store (${checked.problem})`);
  } catch (error) {
    console.error('[domains] check of the primary domain failed', error);
  }
}

/** Called while rendering storefront pages: `recheckPrimaryDomain` once the response is sent, so it never slows a page down. */
export function scheduleDomainCheck(): void {
  if (domainCheckDue()) after(recheckPrimaryDomain);
}
