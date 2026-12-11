import { msg } from '@/i18n/admin/msg';

/**
 * Storefront languages. Keep 'ar', 'en', 'fr' first and add new languages at the end:
 * some admin fields read "ar | en | fr" lines in this order.
 */
export const locales = [
  'ar',
  'en',
  'fr',
  'es',
  'pt',
  'sw',
  'ha',
  'am',
  'tr',
  'fa',
  'ur',
  'hi',
  'bn',
  'id',
  'ms',
  'th',
  'vi',
  'zh',
  'ru',
  'it',
] as const;
export type Locale = (typeof locales)[number];

/** Language used when the visitor's language cannot be detected. */
export const defaultLocale: Locale = 'ar';

/** Each language written in itself, as the admin lists the store's languages. */
export const localeNames: Record<Locale, string> = {
  ar: 'العربية',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  pt: 'Português',
  sw: 'Kiswahili',
  ha: 'Hausa',
  am: 'አማርኛ',
  tr: 'Türkçe',
  fa: 'فارسی',
  ur: 'اردو',
  hi: 'हिन्दी',
  bn: 'বাংলা',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  th: 'ไทย',
  vi: 'Tiếng Việt',
  zh: '中文',
  ru: 'Русский',
  it: 'Italiano',
};

/**
 * Arabic dialects. The URL stays /ar: the dialect comes from the visitor's country (its market),
 * so one ad link per country shows Darija in Morocco, Egyptian in Egypt, Gulf Arabic in Saudi Arabia…
 */
export const dialects = ['ar-MA', 'ar-DZ', 'ar-TN', 'ar-EG', 'ar-SA', 'ar-LB', 'ar-IQ'] as const;
export type Dialect = (typeof dialects)[number];

export const dialectNames: Record<Dialect, string> = {
  'ar-MA': msg('الدارجة المغربية'),
  'ar-DZ': msg('الدارجة الجزائرية'),
  'ar-TN': msg('اللهجة التونسية'),
  'ar-EG': msg('اللهجة المصرية'),
  'ar-SA': msg('اللهجة الخليجية'),
  'ar-LB': msg('اللهجة الشامية'),
  'ar-IQ': msg('اللهجة العراقية'),
};

/** Key of a translated text: a language ('ar') or an Arabic dialect ('ar-MA'). */
export type ContentLocale = Locale | Dialect;
export const contentLocales: readonly ContentLocale[] = [...locales, ...dialects];

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

export function isDialect(value: unknown): value is Dialect {
  return typeof value === 'string' && (dialects as readonly string[]).includes(value);
}

export function isContentLocale(value: unknown): value is ContentLocale {
  return isLocale(value) || isDialect(value);
}

/** 'ar-MA' → 'ar', 'fr' → 'fr'. */
export function baseLocale(code: ContentLocale): Locale {
  return code.split('-')[0] as Locale;
}

/** Name of a language or dialect for the admin panel (in Arabic): "الفرنسية", "العربية · الدارجة المغربية". */
export function contentLocaleName(code: string): string {
  if (isDialect(code)) return `العربية · ${dialectNames[code]}`;
  if (!isLocale(code)) return code;
  try {
    const arabic = new Intl.DisplayNames(['ar'], { type: 'language' }).of(code);
    return arabic && arabic !== code && code !== 'ar' ? `${arabic} · ${localeNames[code]}` : localeNames[code];
  } catch {
    return localeNames[code];
  }
}

const RTL = new Set(['ar', 'fa', 'ur']);

export function localeDir(locale: string): 'rtl' | 'ltr' {
  return RTL.has(locale.split('-')[0]) ? 'rtl' : 'ltr';
}

/** Locale tag for Intl APIs. Latin digits (0-9) everywhere, like phone numbers and prices on ads. */
export function intlLocale(locale: string): string {
  return `${locale}-u-nu-latn`;
}

/** Picks the best locale of `allowed` (the store's languages) from an Accept-Language header. */
export function matchLocale(acceptLanguage: string | null | undefined, allowed: readonly Locale[] = locales): Locale {
  const fallback = allowed.includes(defaultLocale) ? defaultLocale : (allowed[0] ?? defaultLocale);
  if (!acceptLanguage) return fallback;
  const ranked = acceptLanguage
    .split(',')
    .map((part) => {
      const [tag, q] = part.trim().split(';q=');
      return { lang: tag.toLowerCase().split('-')[0], q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  const match = ranked.find((r) => isLocale(r.lang) && allowed.includes(r.lang));
  return match ? (match.lang as Locale) : fallback;
}
