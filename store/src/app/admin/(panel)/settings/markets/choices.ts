import { dialectNames, dialects, locales } from '@/i18n/config';
import { languageName } from '@/i18n/admin/names';
import { allCurrencies, currencyName } from '@/lib/countries';
import type { Choice } from './market-fields';
import type { T } from '@/i18n/admin/translate';

/** «دولة واحدة، دولتان، 3 دول، 11 دولة», in the panel's language. */
export const countriesCount = (t: T, n: number) =>
  t('{n, plural, one {دولة واحدة} two {دولتان} few {# دول} many {# دولة} other {# دولة}}', { n });

/** «مدينة واحدة، مدينتان، 3 مدن، 11 مدينة», in the panel's language. */
export const citiesCount = (t: T, n: number) =>
  t('{n, plural, one {مدينة واحدة} two {مدينتان} few {# مدن} many {# مدينة} other {# مدينة}}', { n });

/** Option lists of the market forms, named on the server so the browser shows the same text. */
export function marketChoices(t: T): { currencies: Choice[]; languages: Choice[]; dialects: Choice[] } {
  return {
    currencies: allCurrencies().map((code) => ({ code, name: currencyName(code, t.locale) })),
    languages: locales.map((code) => ({ code, name: languageName(t, code) })),
    dialects: dialects.map((code) => ({ code, name: t(dialectNames[code]) })),
  };
}
