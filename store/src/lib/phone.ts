import {
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/max';
import examples from 'libphonenumber-js/examples.mobile.json';

/** Converts Arabic-Indic (٠١٢…) and Persian (۰۱۲…) digits to 0-9. */
export function toLatinDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function isCountry(code: string): code is CountryCode {
  return (getCountries() as string[]).includes(code);
}

/**
 * Validates a phone number for a market's country (full metadata for every country in the world).
 * Accepts local (0612345678) and international (+212 6 12 34 56 78 / 00212…) forms.
 */
export function normalizePhone(input: string, country: string): { e164: string; national: string } | null {
  const raw = toLatinDigits(input).replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (raw.replace(/\D/g, '').length < 6 || !isCountry(country)) return null;
  const parsed = parsePhoneNumberFromString(raw, country);
  if (!parsed || !parsed.isValid()) return null;
  // Couriers call local numbers: the number must belong to the delivery country's dialing code.
  if (parsed.countryCallingCode !== getCountryCallingCode(country)) return null;
  return { e164: parsed.number, national: parsed.formatNational() };
}

/**
 * Looser version for the admin (blacklist): an international number (+33…, 0033…) is read as is,
 * a local one with `fallbackCountry`. Returns E.164 or null.
 */
export function normalizeAnyPhone(input: string, fallbackCountry: string): string | null {
  const raw = toLatinDigits(input).replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (raw.replace(/\D/g, '').length < 6) return null;
  const parsed = raw.startsWith('+')
    ? parsePhoneNumberFromString(raw)
    : isCountry(fallbackCountry)
      ? parsePhoneNumberFromString(raw, fallbackCountry)
      : undefined;
  return parsed?.isValid() ? parsed.number : null;
}

export function formatPhone(e164: string, mode: 'national' | 'international' = 'international'): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  return mode === 'national' ? parsed.formatNational() : parsed.formatInternational();
}

/** Example mobile number for a country, shown as the input placeholder. */
export function phonePlaceholder(country: string): string {
  return isCountry(country) ? (getExampleNumber(country, examples)?.formatNational() ?? '') : '';
}

/** An example mobile number of a country, as orders save it (+212612345678), for previews. */
export function examplePhone(country: string): string {
  return (isCountry(country) && getExampleNumber(country, examples)?.number) || '';
}

export function callingCode(country: string): string {
  return isCountry(country) ? `+${getCountryCallingCode(country)}` : '';
}

export function allCountryCodes(): string[] {
  return getCountries();
}

export function whatsappUrl(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
