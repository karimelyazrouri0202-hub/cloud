import type { LocalizedText } from '../db/schema';

/**
 * Store settings. The base currency, the start countries and the time zone are set here. The name, the contact
 * details and the numbers marked "default" are only the first values: change them in the admin panel («الإعدادات»).
 * Everything here is safe to show to customers.
 */
export const storeConfig = {
  /** Default name, until it is saved in «الإعدادات» → «معلومات المتجر». */
  name: { ar: 'نوفا ستور', en: 'Nova Store', fr: 'Nova Store' } satisfies LocalizedText,

  /** Currency in which you enter product prices and costs in the admin panel (ISO 4217). */
  baseCurrency: 'MAD',
  /** Default country of the store, first in the list below (ISO 3166-1 alpha-2). */
  defaultCountry: 'MA',
  /**
   * Countries the store starts with (first run, `npm run db:seed`), all active. Each one gets its usual
   * currency, an exchange rate updated every day, and its language or Arabic dialect. The storefront offers
   * only the languages of the active countries. Add other countries later in the admin panel (Markets).
   */
  startCountries: [
    // Arab countries
    'MA', 'SA', 'AE', 'KW', 'OM', 'IQ', 'LB',
    // Europe
    'ES', 'PT', 'IT',
    // Africa, in French
    'SN', 'CI', 'CM', 'ML', 'BF', 'NE', 'GN', 'BJ', 'TG', 'GA', 'CG', 'CD', 'CF', 'TD', 'MG', 'BI',
    // Africa, in English
    'NG', 'GH', 'KE', 'UG', 'TZ', 'RW', 'ZA', 'ZM', 'ZW', 'MW', 'BW', 'NA', 'LS', 'SZ', 'SL', 'LR', 'GM', 'SS',
    'MU', 'SC',
  ] as string[],
  /**
   * Time zone of the dates in the admin panel, the reports and the sent orders (IANA name).
   * Morocco is on GMT all year since 20 September 2026. Node versions older than that change still put
   * 'Africa/Casablanca' one hour ahead; 'UTC' is right on all of them.
   */
  timeZone: 'UTC',

  /** Default contact details, until they are saved in «الإعدادات» → «معلومات المتجر». */
  contact: {
    /** WhatsApp number in international format, used for the "confirm on WhatsApp" button. */
    whatsapp: '+212600000000',
    phone: '+212600000000',
    email: 'contact@example.com',
  },

  /**
   * Default days in which a damaged product is exchanged for free, written in the returns policy, the FAQ and the
   * product pages («الإعدادات» → «صفحة المنتج»). A product can have its own number (admin panel).
   */
  guaranteeDays: 7,

  /** Default: a phone number is blacklisted automatically after this many returned parcels («القائمة السوداء»). */
  autoBlacklistAfterReturns: 2,
  /** Default: same phone + same product inside this window is a duplicate order («الإعدادات» → «استمارة الطلب»). */
  duplicateWindowHours: 24,
  /** Default: show "only N left" under this stock level («الإعدادات» → «صفحة المنتج»). */
  lowStockThreshold: 10,
};

export function orderRateLimitPerHour(): number {
  const value = Number(process.env.ORDER_RATE_LIMIT_PER_HOUR);
  return Number.isFinite(value) && value > 0 ? value : 5;
}
