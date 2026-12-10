import { storeConfig } from './config';

/**
 * Exchange-rate helpers without network or database, usable by the seed script too.
 * A rate is "units of the currency for 1 unit of the base currency", like `markets.rate`.
 */
export type Rates = { base: string; rates: Record<string, number>; source: string; fetchedAt: number };

/**
 * Rough units of each currency for 1 US dollar (2025). Used only when no feed can be reached, so
 * that adding countries never fails: such rates are marked as not updated and replaced by today's
 * rate at the next automatic update. Prices typed in a country's own currency do not use them.
 */
const APPROX_UNITS_PER_USD: Record<string, number> = Object.fromEntries(
  `USD:1 EUR:0.87 GBP:0.75 CHF:0.82 MAD:9.2 DZD:131 TND:2.95 LYD:5.45 EGP:49 SDG:600 MRU:39.8 SAR:3.75
  AED:3.6725 KWD:0.307 QAR:3.64 BHD:0.376 OMR:0.3845 YER:250 JOD:0.709 IQD:1310 SYP:13000 LBP:89500 ILS:3.5
  DJF:177.7 KMF:430 XOF:570 XAF:570 NGN:1550 GHS:11 KES:129 TZS:2550 UGX:3600 RWF:1430 ETB:140 ZAR:18
  ZMW:24 MZN:63.9 AOA:915 CDF:2850 MGA:4500 MUR:45.5 BIF:2950 GNF:8650 SLE:22.5 LRD:199 GMD:72 CVE:96
  NAD:18 BWP:13.5 MWK:1735 SSP:4500 ERN:15 LSL:18 SZL:18 STN:21.4 SCR:14.3 SOS:571 ZWG:27
  INR:87 PKR:282 BDT:122 LKR:300 NPR:139 AFN:69 IRR:42000 CNY:7.2 HKD:7.8 MOP:8.05 TWD:30 JPY:148 KRW:1380
  PHP:57 IDR:16300 MYR:4.25 BND:1.29 SGD:1.29 THB:32.5 VND:26000 KHR:4010 MMK:2100 LAK:21600 KZT:520
  UZS:12500 KGS:87.4 TJS:9.5 TMT:3.5 MNT:3580 MVR:15.42 BTN:87 AUD:1.53 NZD:1.68
  SEK:9.6 NOK:10.2 DKK:6.5 PLN:3.7 CZK:21.5 HUF:350 RON:4.4 RSD:102 UAH:41.5 TRY:41 RUB:80 ALL:85 BAM:1.7
  MKD:53.5 MDL:17 ISK:125 GEL:2.7 AMD:385 AZN:1.7 BYN:3.2 CAD:1.38 MXN:18.8 GTQ:7.7 HNL:26.1 NIO:36.8
  CRC:505 COP:4000 VES:150 PEN:3.6 BOB:6.96 CLP:950 ARS:1200 UYU:40.5 PYG:7900 BRL:5.5 DOP:61 JMD:159
  TTD:6.78 HTG:131 CUP:24`
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [code, units] = pair.split(':');
      return [code, Number(units)];
    }),
);

/** The built-in rough rates for 1 unit of `base` (see APPROX_UNITS_PER_USD). */
export function approximateRates(base: string = storeConfig.baseCurrency): Rates {
  const baseUnits = APPROX_UNITS_PER_USD[base];
  const rates: Record<string, number> = {};
  if (baseUnits) for (const [code, units] of Object.entries(APPROX_UNITS_PER_USD)) rates[code] = units / baseUnits;
  rates[base] = 1;
  return { base, rates, source: 'approximate', fetchedAt: Date.now() };
}

/** 0.09341527 → 0.0934153: six significant digits are plenty for prices. */
export function roundRate(rate: number): number {
  return Number(rate.toPrecision(6));
}

/** Rate of `currency` in `rates`, or null when the feed does not know it. */
export function rateFor(rates: Rates, currency: string): number | null {
  if (currency === rates.base) return 1;
  const rate = rates.rates[currency];
  return rate ? roundRate(rate) : null;
}
