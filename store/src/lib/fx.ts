import { eq } from 'drizzle-orm';
import { after } from 'next/server';
import { getDb } from '@/db';
import { markets } from '@/db/schema';
import { storeConfig } from './config';
import { approximateRates, rateFor, type Rates } from './rates';

export { approximateRates, rateFor, roundRate, type Rates } from './rates';

/**
 * Exchange rates from free public feeds (no API key), with a second source if the first one fails.
 * A rate is "units of the currency for 1 unit of the base currency", like `markets.rate`.
 */
type Source = { name: string; url: (base: string) => string; parse: (json: unknown, base: string) => unknown };

const SOURCES: Source[] = [
  {
    name: 'open.er-api.com',
    url: (base) => `https://open.er-api.com/v6/latest/${base}`,
    parse: (json) => {
      const data = json as { result?: string; rates?: unknown };
      return data?.result === 'success' ? data.rates : null;
    },
  },
  {
    name: 'fawazahmed0/currency-api',
    url: (base) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${base.toLowerCase()}.json`,
    parse: (json, base) => (json as Record<string, unknown>)?.[base.toLowerCase()],
  },
];

const HOUR = 3600_000;
/** Automatic rates older than this are refreshed. */
const STALE_AFTER = 20 * HOUR;
/** After both feeds failed, wait this long before trying again, so admin pages never hang on them. */
const FAILURE_PAUSE = 10 * 60_000;

const memo = globalThis as unknown as { __fxRates?: Rates; __fxRefreshAt?: number; __fxFailedAt?: number };

function cleanRates(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [code, value] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(value);
    if (/^[a-z]{3}$/i.test(code) && Number.isFinite(n) && n > 0) out[code.toUpperCase()] = n;
  }
  return out;
}

/**
 * Today's rates for 1 unit of `base` (e.g. MAD → USD 0.1, EUR 0.09…). Cached for one hour.
 * After a failure, further calls fail at once for 10 minutes unless `retryNow` (admin button).
 */
export async function fetchRates(base: string = storeConfig.baseCurrency, { retryNow = false } = {}): Promise<Rates> {
  const cached = memo.__fxRates;
  if (cached && cached.base === base && Date.now() - cached.fetchedAt < HOUR) return cached;
  if (!retryNow && memo.__fxFailedAt && Date.now() - memo.__fxFailedAt < FAILURE_PAUSE) {
    throw new Error('Exchange rates unavailable (the feeds failed a few minutes ago)');
  }
  const errors: string[] = [];
  for (const source of SOURCES) {
    try {
      const response = await fetch(source.url(base), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const rates = cleanRates(source.parse(await response.json(), base));
      if (Object.keys(rates).length < 50) throw new Error('unexpected response');
      rates[base] = 1;
      const result: Rates = { base, rates, source: source.name, fetchedAt: Date.now() };
      memo.__fxRates = result;
      memo.__fxFailedAt = undefined;
      return result;
    } catch (error) {
      errors.push(`${source.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  memo.__fxFailedAt = Date.now();
  throw new Error(`Exchange rates unavailable (${errors.join('; ')})`);
}

/** Today's rates when a feed answers, otherwise the built-in rough ones (`approximate: true`). */
export async function ratesOrApproximate(base: string = storeConfig.baseCurrency): Promise<{ rates: Rates; approximate: boolean }> {
  try {
    return { rates: await fetchRates(base), approximate: false };
  } catch (error) {
    console.warn(`[fx] using approximate exchange rates: ${error instanceof Error ? error.message : String(error)}`);
    return { rates: approximateRates(base), approximate: true };
  }
}

/**
 * Suggested rate per currency for the admin forms, without any network call:
 * today's rates if they were fetched within the hour, otherwise the rough ones.
 */
export function rateHints(base: string = storeConfig.baseCurrency): Record<string, number> {
  const cached = memo.__fxRates;
  const rates = cached && cached.base === base && Date.now() - cached.fetchedAt < HOUR ? cached : approximateRates(base);
  const hints: Record<string, number> = {};
  for (const code of Object.keys(rates.rates)) {
    const rate = rateFor(rates, code);
    if (rate) hints[code] = rate;
  }
  return hints;
}

/**
 * Updates markets that follow the daily rate. `force` updates them all now (admin button),
 * otherwise only rates older than 20 hours. Returns how many changed and unknown currencies.
 */
export async function refreshAutoRates(options: { force?: boolean } = {}): Promise<{ updated: number; missing: string[] }> {
  const db = await getDb();
  const rows = await db
    .select({ id: markets.id, currency: markets.currency, rateUpdatedAt: markets.rateUpdatedAt })
    .from(markets)
    .where(eq(markets.autoRate, true));
  const due = options.force
    ? rows
    : rows.filter((m) => !m.rateUpdatedAt || Date.now() - m.rateUpdatedAt.getTime() > STALE_AFTER);
  if (due.length === 0) return { updated: 0, missing: [] };

  const rates = await fetchRates(storeConfig.baseCurrency, { retryNow: options.force });
  const now = new Date();
  const missing = new Set<string>();
  let updated = 0;
  for (const market of due) {
    const rate = rateFor(rates, market.currency);
    if (!rate) {
      missing.add(market.currency);
      continue;
    }
    await db.update(markets).set({ rate, rateUpdatedAt: now }).where(eq(markets.id, market.id));
    updated++;
  }
  return { updated, missing: [...missing] };
}

const rateCheckDue = () => Date.now() - (memo.__fxRefreshAt ?? 0) >= HOUR;

/** Refreshes automatic rates that are more than 20 hours old. Checks at most once an hour per server. Never throws. */
export async function refreshOldRates(): Promise<void> {
  if (!rateCheckDue()) return;
  memo.__fxRefreshAt = Date.now();
  try {
    const { updated, missing } = await refreshAutoRates();
    if (updated) console.info(`[fx] updated ${updated} exchange rate(s)`);
    if (missing.length) console.warn(`[fx] no rate for: ${missing.join(', ')}`);
  } catch (error) {
    console.error('[fx] automatic exchange-rate update failed', error);
  }
}

/** Called while rendering storefront pages: `refreshOldRates` once the response is sent, so it never slows a page down. */
export function scheduleRateRefresh(): void {
  if (rateCheckDue()) after(refreshOldRates);
}
