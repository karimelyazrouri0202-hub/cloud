import { contentLocaleName, dialectNames, dialects, locales } from '@/i18n/config';
import { plural } from '@/i18n/format';
import { allCurrencies, currencyName } from '@/lib/countries';
import type { Choice } from './market-fields';

/** Arabic counting: دولة واحدة، دولتان، 3 دول، 11 دولة. */
export const countriesCount = (n: number) =>
  plural({ zero: '{n} دولة', one: 'دولة واحدة', two: 'دولتان', few: '{n} دول', many: '{n} دولة', other: '{n} دولة' }, n, 'ar');

/** Arabic counting: مدينة واحدة، مدينتان، 3 مدن، 11 مدينة. */
export const citiesCount = (n: number) =>
  plural({ zero: '{n} مدينة', one: 'مدينة واحدة', two: 'مدينتان', few: '{n} مدن', many: '{n} مدينة', other: '{n} مدينة' }, n, 'ar');

/** Option lists of the market forms, named on the server so the browser shows the same text. */
export function marketChoices(): { currencies: Choice[]; languages: Choice[]; dialects: Choice[] } {
  return {
    currencies: allCurrencies().map((code) => ({ code, name: currencyName(code) })),
    languages: locales.map((code) => ({ code, name: contentLocaleName(code) })),
    dialects: dialects.map((code) => ({ code, name: dialectNames[code] })),
  };
}
