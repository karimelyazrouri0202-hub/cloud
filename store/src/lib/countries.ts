import {
  baseLocale,
  contentLocaleName,
  dialectNames,
  intlLocale,
  isDialect,
  isLocale,
  type Dialect,
  type Locale,
} from '@/i18n/config';
import { storeConfig } from './config';
import { msg } from '@/i18n/admin/msg';

const regionNames = new Map<string, Intl.DisplayNames>();
const currencyNames = new Map<string, Intl.DisplayNames>();

/** Localized country name from its ISO code, for every country (no hard-coded list). */
export function countryName(code: string, locale = 'ar'): string {
  try {
    let names = regionNames.get(locale);
    if (!names) regionNames.set(locale, (names = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' })));
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export function currencyName(code: string, locale = 'ar'): string {
  try {
    let names = currencyNames.get(locale);
    if (!names) currencyNames.set(locale, (names = new Intl.DisplayNames([intlLocale(locale)], { type: 'currency' })));
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** "MA" → 🇲🇦 */
export function flag(code: string): string {
  return code
    .toUpperCase()
    .replace(/[A-Z]/g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
}

/** Every ISO 4217 currency known to the runtime (about 300). */
export function allCurrencies(): string[] {
  try {
    return Intl.supportedValuesOf('currency');
  } catch {
    return Object.values(COUNTRY_CURRENCY).filter((c, i, all) => all.indexOf(c) === i);
  }
}

const pairs = (list: string) =>
  Object.fromEntries(
    list
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(':')),
  ) as Record<string, string>;

/**
 * Default currency per country, used to pre-fill new markets (the admin can pick any currency).
 * Where shops mostly price in US dollars (Lebanon, Zimbabwe, Somalia, Cambodia…), the default is USD.
 */
export const COUNTRY_CURRENCY: Record<string, string> = pairs(`
  MA:MAD DZ:DZD TN:TND LY:LYD EG:EGP SD:SDG MR:MRU SA:SAR AE:AED KW:KWD QA:QAR BH:BHD OM:OMR YE:YER
  JO:JOD IQ:IQD SY:SYP LB:USD PS:ILS SO:USD DJ:DJF KM:KMF
  FR:EUR BE:EUR DE:EUR ES:EUR IT:EUR NL:EUR PT:EUR AT:EUR IE:EUR FI:EUR GR:EUR LU:EUR SK:EUR SI:EUR
  EE:EUR LV:EUR LT:EUR CY:EUR MT:EUR HR:EUR MC:EUR BG:EUR GB:GBP CH:CHF SE:SEK NO:NOK DK:DKK PL:PLN
  CZ:CZK HU:HUF RO:RON RS:RSD UA:UAH TR:TRY RU:RUB AL:ALL BA:BAM MK:MKD MD:MDL IS:ISK GE:GEL AM:AMD AZ:AZN
  US:USD CA:CAD MX:MXN GT:GTQ HN:HNL SV:USD NI:NIO CR:CRC PA:USD CO:COP VE:VES EC:USD PE:PEN BO:BOB
  CL:CLP AR:ARS UY:UYU PY:PYG BR:BRL DO:DOP PR:USD JM:JMD TT:TTD HT:HTG
  SN:XOF CI:XOF ML:XOF BF:XOF NE:XOF TG:XOF BJ:XOF GW:XOF CM:XAF GA:XAF CG:XAF TD:XAF CF:XAF GQ:XAF
  NG:NGN GH:GHS KE:KES TZ:TZS UG:UGX RW:RWF ET:ETB ZA:ZAR ZM:ZMW MZ:MZN AO:AOA CD:CDF MG:MGA MU:MUR
  BI:BIF GN:GNF SL:SLE LR:USD GM:GMD CV:CVE NA:NAD BW:BWP MW:MWK SS:SSP ER:ERN LS:LSL SZ:SZL ST:STN
  SC:SCR ZW:USD
  IN:INR PK:PKR BD:BDT LK:LKR NP:NPR AF:AFN IR:IRR CN:CNY HK:HKD MO:MOP TW:TWD JP:JPY KR:KRW PH:PHP
  ID:IDR MY:MYR BN:BND SG:SGD TH:THB VN:VND KH:USD MM:MMK LA:LAK KZ:KZT UZ:UZS KG:KGS TJ:TJS TM:TMT
  MN:MNT IL:ILS MV:MVR BT:BTN TL:USD AU:AUD NZ:NZD
`);

/**
 * Default storefront language per country, with the Arabic dialect where there is one.
 * Countries not listed use English (Tanzania too: the store sells in French and English in Africa).
 */
const COUNTRY_LANGUAGE: Record<string, string> = pairs(`
  MA:ar-MA DZ:ar-DZ TN:ar-TN LY:ar MR:ar EG:ar-EG SD:ar
  SA:ar-SA AE:ar-SA KW:ar-SA QA:ar-SA BH:ar-SA OM:ar-SA YE:ar IQ:ar-IQ JO:ar-LB LB:ar-LB SY:ar-LB PS:ar-LB
  DJ:fr KM:fr TD:fr SN:fr CI:fr ML:fr BF:fr NE:fr GN:fr BJ:fr TG:fr CM:fr GA:fr CG:fr CD:fr CF:fr MG:fr BI:fr
  AO:pt MZ:pt GW:pt CV:pt ST:pt TL:pt GQ:es ET:am
  TR:tr IR:fa AF:fa PK:ur IN:hi BD:bn ID:id MY:ms BN:ms TH:th VN:vi CN:zh TW:zh HK:zh MO:zh
  KZ:ru KG:ru TJ:ru UZ:ru TM:ru AZ:ru AM:ru
  FR:fr BE:fr LU:fr MC:fr CH:fr ES:es MX:es GT:es HN:es SV:es NI:es CR:es PA:es CO:es VE:es EC:es PE:es
  BO:es CL:es AR:es UY:es PY:es DO:es PR:es CU:es PT:pt BR:pt RU:ru BY:ru IT:it SM:it VA:it
`);

/** Language and Arabic dialect suggested for a new market. */
export function suggestLanguage(country: string): { language: Locale; dialect: Dialect | null } {
  const code = COUNTRY_LANGUAGE[country.toUpperCase()] ?? 'en';
  if (isDialect(code)) return { language: baseLocale(code), dialect: code };
  return { language: isLocale(code) ? code : 'en', dialect: null };
}

/** Storefront language of a market, for the admin: "الدارجة المغربية", "العربية الفصحى", "الفرنسية · Français". */
export function languageLabel(language: string, dialect: string | null): string {
  if (isDialect(dialect)) return dialectNames[dialect];
  return language === 'ar' ? 'العربية الفصحى' : contentLocaleName(language);
}

/** Countries added at once from the markets page: the store's start countries, then all sovereign states of each region. */
export const REGIONS = {
  start: {
    label: msg('دول البداية'),
    countries: storeConfig.startCountries.join(' '),
  },
  arab: {
    label: msg('الدول العربية'),
    countries: 'MA DZ TN LY EG SD MR SO DJ KM SA AE KW QA BH OM YE IQ JO LB SY PS',
  },
  africa: {
    label: msg('دول إفريقيا'),
    countries:
      'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA ' +
      'MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW',
  },
  asia: {
    label: msg('دول آسيا'),
    countries:
      'AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP OM PK PS PH QA SA ' +
      'SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
  },
} as const;
export type Region = keyof typeof REGIONS;

export function regionCountries(region: Region): string[] {
  return REGIONS[region].countries.split(' ');
}

/**
 * Languages in which a market's city names are written, in the order of the "add cities" lines:
 * the market's own language first when it is not Arabic, English or French (e.g. tr | ar | en | fr).
 */
export function cityNameLocales(language: string): Locale[] {
  const main: Locale[] = ['ar', 'en', 'fr'];
  return isLocale(language) && !main.includes(language) ? [language, ...main] : main;
}
