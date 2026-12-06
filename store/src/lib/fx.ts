import { eq } from 'drizzle-orm';
import { after } from 'next/server';
import { getDb } from '@/db';
import { markets } from '@/db/schema';
import { storeConfig } from './config';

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

export type Rates = { base: string; rates: Record<string, number>; source: string; fetchedAt: number };

const HOUR = 3600_000;
/** Automatic rates older than this are refreshed. */
const STALE_AFTER = 20 * HOUR;
/** After both feeds failed, wait this long before trying again, so admin pages never hang on them. */
const FAILURE_PAUSE = 10 * 60_000;

const memo = globalThis as unknown as { __fxRates?: Rates; __fxRefreshAt?: number; __fxFailedAt?: number };

/**
 * Rough units of each currency for 1 US dollar (2025). Used only when no feed can be reached, so
 * that adding countries never fails: such rates are marked as not updated and replaced by today's
 * rate at the next automatic update. Prices typed in a country's own currency do not use them.
 */
const APPROX_UNITS_PER_USD: Record<string, number> = Object.fromEntries(
  `USD:1 EUR:0.87 GBP:0.75 CHF:0.82 MAD:9.2 DZD:131 TND:2.95 LYD:5.45 EGP:49 SDG:600 MRU:39.8 SAR:3.75
  AED:3.6725 KWD:0.307 QAR:3.64 BHD:0.376 OMR:0.3845 YER:250 JOD:0.709 IQD:1310 SYP:13000 LBP:89500 ILS:3.5
  DJF:177.7 KMF:430 XOF:570 XAF:570 NGN:1550 GHS:11 KES:129 TZS:2550 UGX:3600 RWF:1430 ETB:140 ZAR:18
  ZMW:24 MZN:63.9 AOA:915 CDF:2850 MGA:4500 MUR:45.5 BIF:2950 GNF:8650 SLE:22.5 LRD:199 GMD:72 CVE:96
  NAD:18 BWP:13.5 MWK:1735 SSP:4500 ERN:15 LSL:18 SZL:18 STN:21.4 SCR:14.3 SOS:571 ZWG:27
  INR:87 PKR:282 BDT:122 LKR:300 NPR:139 AFN:69 IRR:42000 CNY:7.2 HKD:7.8 MOP:8.05 TWD:30 JPY:148 KRW:1380
  PHP:57 IDR:16300 MYR:4.25 BND:1.29 SGD:1.29 THB:32.5 VND:26000 KHR:4010 MMK:2100 LAK:21600 KZT:520
  UZS:12500 KGS:87.4 TJS:9.5 TMT:3.5 MNT:3580 MVR:15.42 BTN:87 AUD:1.53 NZD:1.68
  SEK:9.6 NOK:10.2 DKK:6.5 PLN:3.7 CZK:21.5 HUF:350 RON:4.4 RSD:102 UAH:41.5 TRY:41 RUB:80 ALL:85 BAM:1.7
  MKD:53.5 MDL:17 ISK:125 GEL:2.7 AMD:385 AZN:1.7 BYN:3.2 CAD:1.38 MXN:18.8 GTQ:7.7 HNL:26.1 NIO:36.8
  CRC:505 COP:4000 VES:150 PEN:3.6 BOB:6.96 CLP:950 ARS:1200 UYU:40.5 PYG:7900 BRL:5.5 DOP:61 JMD:159
  TTD:6.78 HTG:131 CUP:24`
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [code, units] = pair.split(':');
      return [code, Number(units)];
    }),
);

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

/** The built-in rough rates for 1 unit of `base` (see APPROX_UNITS_PER_USD). */
export function approximateRates(base: string = storeConfig.baseCurrency): Rates {
  const baseUnits = APPROX_UNITS_PER_USD[base];
  const rates: Record<string, number> = {};
  if (baseUnits) for (const [code, units] of Object.entries(APPROX_UNITS_PER_USD)) rates[code] = units / baseUnits;
  rates[base] = 1;
  return { base, rates, source: 'approximate', fetchedAt: Date.now() };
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

/** 0.09341527 → 0.0934153: six significant digits are plenty for prices. */
export function roundRate(rate: number): number {
  return Number(rate.toPrecision(6));
}

/** Rate of `currency` in `rates`, or null when the feed does not know it. */
export function rateFor(rates: Rates, currency: string): number | null {
  if (currency === rates.base) return 1;
  const rate = rates.rates[currency];
  return rate ? roundRate(rate) : null;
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

/**
 * Called while rendering storefront pages: once the response is sent, refreshes automatic rates
 * that are more than 20 hours old. Checks at most once an hour per server, never slows a page down.
 */
export function scheduleRateRefresh(): void {
  if (Date.now() - (memo.__fxRefreshAt ?? 0) < HOUR) return;
  memo.__fxRefreshAt = Date.now();
  after(async () => {
    try {
      const { updated, missing } = await refreshAutoRates();
      if (updated) console.info(`[fx] updated ${updated} exchange rate(s)`);
      if (missing.length) console.warn(`[fx] no rate for: ${missing.join(', ')}`);
    } catch (error) {
      console.error('[fx] automatic exchange-rate update failed', error);
    }
  });
}
