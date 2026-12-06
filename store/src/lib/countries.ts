import { intlLocale } from '@/i18n/config';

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

/** Default currency per country, used to pre-fill the "new market" form. */
export const COUNTRY_CURRENCY: Record<string, string> = Object.fromEntries(
  (
    // Arab world
    'MA:MAD DZ:DZD TN:TND LY:LYD EG:EGP SD:SDG MR:MRU SA:SAR AE:AED KW:KWD QA:QAR BH:BHD OM:OMR YE:YER ' +
    'JO:JOD IQ:IQD SY:SYP LB:LBP PS:ILS SO:SOS DJ:DJF KM:KMF ' +
    // Europe
    'FR:EUR BE:EUR DE:EUR ES:EUR IT:EUR NL:EUR PT:EUR AT:EUR IE:EUR FI:EUR GR:EUR LU:EUR SK:EUR SI:EUR ' +
    'EE:EUR LV:EUR LT:EUR CY:EUR MT:EUR HR:EUR MC:EUR BG:EUR GB:GBP CH:CHF SE:SEK NO:NOK DK:DKK PL:PLN ' +
    'CZ:CZK HU:HUF RO:RON RS:RSD UA:UAH TR:TRY RU:RUB AL:ALL BA:BAM MK:MKD MD:MDL IS:ISK GE:GEL AM:AMD AZ:AZN ' +
    // Americas
    'US:USD CA:CAD MX:MXN GT:GTQ HN:HNL SV:USD NI:NIO CR:CRC PA:USD CO:COP VE:VES EC:USD PE:PEN BO:BOB ' +
    'CL:CLP AR:ARS UY:UYU PY:PYG BR:BRL DO:DOP PR:USD JM:JMD TT:TTD HT:HTG ' +
    // Africa
    'SN:XOF CI:XOF ML:XOF BF:XOF NE:XOF TG:XOF BJ:XOF GW:XOF CM:XAF GA:XAF CG:XAF TD:XAF CF:XAF GQ:XAF ' +
    'NG:NGN GH:GHS KE:KES TZ:TZS UG:UGX RW:RWF ET:ETB ZA:ZAR ZM:ZMW MZ:MZN AO:AOA CD:CDF MG:MGA MU:MUR ' +
    'BI:BIF GN:GNF SL:SLE LR:LRD GM:GMD CV:CVE NA:NAD BW:BWP MW:MWK SS:SSP ER:ERN ' +
    // Asia & Oceania
    'IN:INR PK:PKR BD:BDT LK:LKR NP:NPR AF:AFN IR:IRR CN:CNY HK:HKD TW:TWD JP:JPY KR:KRW PH:PHP ID:IDR ' +
    'MY:MYR SG:SGD TH:THB VN:VND KH:KHR MM:MMK LA:LAK KZ:KZT UZ:UZS KG:KGS TJ:TJS TM:TMT MN:MNT IL:ILS ' +
    'MV:MVR AU:AUD NZ:NZD'
  )
    .split(' ')
    .map((pair) => pair.split(':')),
);
