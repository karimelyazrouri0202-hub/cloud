import type { LocalizedText } from '@/db/schema';
import { defaultLocale, intlLocale, type Locale } from './config';

/** Replaces {name} placeholders: fmt('Hello {name}', { name: 'Sara' }). */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** Picks the right plural form (Arabic has six) and fills {n}. */
export function plural(forms: Record<Intl.LDMLPluralRule, string>, n: number, locale: Locale): string {
  const rule = new Intl.PluralRules(intlLocale(locale)).select(n);
  return fmt(forms[rule] ?? forms.other, { n });
}

/** Reads a translated database field, falling back to the default language, then to any language. */
export function tr(text: LocalizedText | null | undefined, locale: Locale): string {
  if (!text) return '';
  return text[locale]?.trim() || text[defaultLocale]?.trim() || Object.values(text).find((v) => v?.trim()) || '';
}
