import type { Dialect, Locale, Rounding } from '@/db/schema';
import { storeConfig } from './config';
import { allCurrencies, COUNTRY_CURRENCY, suggestLanguage } from './countries';
import { suggestRounding } from './pricing';
import { rateFor, type Rates } from './rates';

export type NewMarketValues = {
  country: string;
  currency: string;
  rate: number;
  rounding: Rounding;
  language: Locale;
  dialect: Dialect | null;
};

/**
 * Settings of new markets, in the order of `countries`: the country's usual currency at its rate in `rates`,
 * prices rounded like that currency's shops, and its language or Arabic dialect. A currency that `rates`
 * does not know is replaced by US dollars, editable later (those countries are listed in `inDollars`).
 */
export function newMarketValues(countries: string[], rates: Rates): { rows: NewMarketValues[]; inDollars: string[] } {
  const usd = rateFor(rates, 'USD');
  const currencies = new Set(allCurrencies());
  const inDollars: string[] = [];
  const rows = countries.map((country) => {
    let currency = COUNTRY_CURRENCY[country] ?? 'USD';
    let rate = currencies.has(currency) ? rateFor(rates, currency) : null;
    if (!rate) {
      inDollars.push(country);
      currency = 'USD';
      rate = usd ?? 1;
    }
    return { country, currency, rate, rounding: suggestRounding(currency, usd ? rate / usd : null), ...suggestLanguage(country) };
  });
  return { rows, inDollars };
}

/** Countries a new store starts with: the default country first, then `storeConfig.startCountries`. */
export function startCountries(): string[] {
  return [...new Set([storeConfig.defaultCountry, ...storeConfig.startCountries].map((c) => c.toUpperCase()))];
}
