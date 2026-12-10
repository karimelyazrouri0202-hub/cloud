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

/** A translated field in the visitor's own language only: the dialect ('ar-MA'), its language, or another dialect of it. */
export function trOwn(text: LocalizedText | null | undefined, locale: string): string {
  if (!text) return '';
  const values = text as Record<string, string | undefined>;
  const base = locale.split('-')[0];
  const sameLanguage = Object.keys(values).filter((key) => key.startsWith(`${base}-`));
  return [locale, base, ...sameLanguage].map((key) => values[key]?.trim()).find(Boolean) ?? '';
}

/** Language a translated field is shown in: the visitor's own, else English, French, Arabic, then any that has a text. */
export function shownLocale(text: LocalizedText | null | undefined, locale: string): string {
  return [locale, ...FALLBACK, ...Object.keys(text ?? {})].find((key) => trOwn(text, key)) ?? locale;
}

/** Reads a translated database field in the visitor's language, or in the first fallback language that has it. */
export function tr(text: LocalizedText | null | undefined, locale: string): string {
  return trOwn(text, shownLocale(text, locale));
}
