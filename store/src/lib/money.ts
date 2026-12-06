import { intlLocale } from '@/i18n/config';

/**
 * Money is stored as integers in the currency's minor unit (cents, fils, centimes…).
 * The number of decimals comes from Intl, so every ISO 4217 currency works:
 * JPY has 0 decimals, MAD/EUR/USD have 2, KWD/BHD/TND have 3.
 */
const digitsCache = new Map<string, number>();

export function currencyDigits(currency: string): number {
  let digits = digitsCache.get(currency);
  if (digits === undefined) {
    try {
      digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      digits = 2;
    }
    digitsCache.set(currency, digits);
  }
  return digits;
}

export function toMinor(major: number, currency: string): number {
  return Math.round(major * 10 ** currencyDigits(currency));
}

export function fromMinor(minor: number, currency: string): number {
  return minor / 10 ** currencyDigits(currency);
}

const formatters = new Map<string, Intl.NumberFormat>();

/** 29900 MAD → "299 د.م." (ar) / "MAD 299" (en). Whole amounts are shown without decimals. */
export function formatMoney(minor: number, currency: string, locale = 'ar'): string {
  const digits = currencyDigits(currency);
  const whole = minor % 10 ** digits === 0;
  const key = `${locale}|${currency}|${whole}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(intlLocale(locale), {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : digits,
      maximumFractionDigits: digits,
    });
    formatters.set(key, formatter);
  }
  return formatter.format(minor / 10 ** digits);
}

/** Like formatMoney, but large amounts are shortened: 1.2M, 450K. */
export function formatMoneyCompact(minor: number, currency: string, locale = 'ar'): string {
  const major = fromMinor(minor, currency);
  if (Math.abs(major) < 100_000) return formatMoney(minor, currency, locale);
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(major);
}

/** Minor units → value for a number input ("299.9"). */
export function moneyInputValue(minor: number | null | undefined, currency: string): string {
  return minor == null ? '' : String(fromMinor(minor, currency));
}

/** Number input → minor units. Returns null when empty and NaN when invalid. */
export function parseMoney(value: unknown, currency: string): number | null {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return null;
  const major = Number(text);
  if (!Number.isFinite(major) || major < 0) return Number.NaN;
  return toMinor(major, currency);
}
