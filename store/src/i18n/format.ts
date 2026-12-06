import type { LocalizedText } from '@/db/schema';
import { intlLocale } from './config';

/** Replaces {name} placeholders: fmt('Hello {name}', { name: 'Sara' }). */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** Picks the right plural form (Arabic has six) and fills {n}. */
export function plural(forms: Record<Intl.LDMLPluralRule, string>, n: number, locale: string): string {
  const rule = new Intl.PluralRules(intlLocale(locale)).select(n);
  return fmt(forms[rule] ?? forms.other, { n });
}

/** Languages tried, in this order, when a text is missing in the visitor's language. */
const FALLBACK = ['en', 'fr', 'ar'];

/**
 * Reads a translated database field: the dialect ('ar-MA'), then its language ('ar'), then another
 * dialect of that language, then English, French, Arabic, then any language that has a text.
 */
export function tr(text: LocalizedText | null | undefined, locale: string): string {
  if (!text) return '';
  const values = text as Record<string, string | undefined>;
  const get = (key: string) => values[key]?.trim() || '';
  const base = locale.split('-')[0];
  return (
    get(locale) ||
    get(base) ||
    Object.keys(values)
      .filter((key) => key.startsWith(`${base}-`))
      .map(get)
      .find(Boolean) ||
    FALLBACK.map(get).find(Boolean) ||
    Object.keys(values).map(get).find(Boolean) ||
    ''
  );
}
