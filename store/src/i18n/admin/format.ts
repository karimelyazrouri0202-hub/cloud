import { currencyDigits, formatMoney, formatMoneyCompact, fromMinor } from '@/lib/money';
import { adminNumberLocale, type AdminLocale } from './config';
import { msg } from '@/i18n/admin/msg';

const cache = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: AdminLocale, kind: 'number' | 'compact' | 'percent' | 'percent2'): Intl.NumberFormat {
  const key = `${locale}|${kind}`;
  let format = cache.get(key);
  if (!format) {
    const options: Intl.NumberFormatOptions =
      kind === 'compact'
        ? { notation: 'compact', maximumFractionDigits: 1 }
        : kind === 'percent'
          ? { style: 'percent', maximumFractionDigits: 1 }
          : kind === 'percent2'
            ? { style: 'percent', maximumFractionDigits: 2 }
            : {};
    cache.set(key, (format = new Intl.NumberFormat(adminNumberLocale(locale), options)));
  }
  return format;
}

/** Numbers, rates and amounts of the panel, written the way of its language (always with Latin digits). */
export function adminFormat(locale: AdminLocale) {
  return {
    /** 1,234 */
    number: (value: number) => numberFormat(locale, 'number').format(value),
    /** 1.2K, 3.4M */
    compact: (value: number) => numberFormat(locale, 'compact').format(value),
    /** 12.3% (two decimals for small rates such as conversions: 1.27%) */
    percent: (value: number, small = false) => numberFormat(locale, small ? 'percent2' : 'percent').format(value),
    money: (minor: number, currency: string) => formatMoney(minor, currency, locale),
    /** Headline amounts: without the cents from 1,000 (15,565), shortened from 100,000 (1.2M). */
    moneyCompact: (minor: number, currency: string) => {
      const major = fromMinor(minor, currency);
      if (Math.abs(major) >= 100_000 || Math.abs(major) < 1000) return formatMoneyCompact(minor, currency, locale);
      return formatMoney(Math.round(major) * 10 ** currencyDigits(currency), currency, locale);
    },
  };
}
export type AdminFormat = ReturnType<typeof adminFormat>;

/** Change of a number against the compared period, as a share (0.12 = +12 %). null when it cannot be compared. */
export function changeOf(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

/** Separator of a list of names in a sentence: «أ، ب، ج» in Arabic, "a, b, c" in the other languages. */
export const listOf = (locale: AdminLocale, items: string[]) => items.join(locale === 'ar' ? '، ' : ', ');

/** «طلب واحد، طلبان، 3 طلبات، 11 طلباً»: Arabic key of the panel's translations, for t(ORDERS_COUNT, { n }). */
export const ORDERS_COUNT = msg('{n, plural, zero {# طلب} one {طلب واحد} two {طلبان} few {# طلبات} many {# طلباً} other {# طلب}}');
