import { dialectNames, isDialect, isLocale, localeNames } from '@/i18n/config';
import type { T } from './translate';

const displayNames = new Map<string, Intl.DisplayNames>();

/** A language's name in the panel's language ('fr' → «الفرنسية», "French", «français»), with a capital first letter. */
function exonym(code: string, locale: string): string | undefined {
  try {
    let names = displayNames.get(locale);
    if (!names) displayNames.set(locale, (names = new Intl.DisplayNames([locale], { type: 'language' })));
    const name = names.of(code);
    return name && name !== code ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A storefront language or dialect in the panel's language, with the language's own name: «الفرنسية · Français»,
 * "French · Français", «العربية · الدارجة المغربية», "Arabic · Moroccan Darija".
 */
export function languageName(t: T, code: string): string {
  if (isDialect(code)) return `${exonym('ar', t.locale) ?? localeNames.ar} · ${t(dialectNames[code])}`;
  if (!isLocale(code)) return code;
  const own = localeNames[code];
  const name = exonym(code, t.locale);
  return name && name.toLocaleLowerCase(t.locale) !== own.toLocaleLowerCase(t.locale) ? `${name} · ${own}` : own;
}

/** Storefront language of a market: «الدارجة المغربية», «العربية الفصحى», «الفرنسية · Français». */
export function marketLanguage(t: T, language: string, dialect: string | null): string {
  if (isDialect(dialect)) return t(dialectNames[dialect]);
  return language === 'ar' ? t('العربية الفصحى') : languageName(t, language);
}

/** Name of a tab of texts: the dialect in the panel's language, else the language in itself («Français»). */
export const tabName = (t: T, code: string) => (isDialect(code) ? t(dialectNames[code]) : isLocale(code) ? localeNames[code] : code);
