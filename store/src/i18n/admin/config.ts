/**
 * Languages of the admin panel. The panel is written in Arabic: each Arabic text is also the key of its
 * translations (src/i18n/admin/messages). Each team member picks their own language.
 */
export const adminLocales = ['ar', 'fr', 'en', 'es'] as const;
export type AdminLocale = (typeof adminLocales)[number];

export const defaultAdminLocale: AdminLocale = 'ar';

/** Language of the panel on this browser: chosen on the login page, and kept when it is changed in the panel. */
export const ADMIN_LOCALE_COOKIE = 'cod_admin_lang';

/** Each language written in itself, for the language menus. */
export const adminLocaleNames: Record<AdminLocale, string> = {
  ar: 'العربية',
  fr: 'Français',
  en: 'English',
  es: 'Español',
};

export function isAdminLocale(value: unknown): value is AdminLocale {
  return typeof value === 'string' && (adminLocales as readonly string[]).includes(value);
}

export const adminDir = (locale: AdminLocale): 'rtl' | 'ltr' => (locale === 'ar' ? 'rtl' : 'ltr');

/** Locale tag of numbers: Latin digits (0-9) in every language, like prices and phone numbers. */
export const adminNumberLocale = (locale: AdminLocale) => `${locale}-u-nu-latn`;

/** Locale tag of dates. Arabic keeps the month names the panel always used (Moroccan: «نونبر»). */
export const adminDateLocale = (locale: AdminLocale) => (locale === 'ar' ? 'ar-MA-u-nu-latn' : `${locale}-u-nu-latn`);
