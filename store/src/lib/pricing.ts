import type { Market, OfferBadge, Product, Rounding } from '@/db/schema';
import { storeConfig } from './config';
import { currencyDigits, fromMinor, toMinor } from './money';
import { BUMP_MAX_DISCOUNT } from './product-page';
import { msg } from '@/i18n/admin/msg';

export type PriceOverride = { price: number; comparePrice: number | null };
export type MarketOffer = { qty: number; price: number; badge: OfferBadge | null };
export type MarketPricing = { currency: string; price: number; comparePrice: number | null; offers: MarketOffer[] };

type MarketLike = Pick<Market, 'currency' | 'rate' | 'rounding'>;

export const ROUNDING_LABELS: Record<Rounding, string> = {
  exact: msg('بدون تقريب (299.47)'),
  whole: msg('رقم صحيح (299)'),
  end9: msg('ينتهي بـ 9 (289، 299)'),
  end90: msg('ينتهي بـ ‎.90 (29.90)'),
  end99: msg('ينتهي بـ ‎.99 (29.99)'),
  tens: msg('أقرب 10 (290، 300)'),
  hundreds: msg('أقرب 100 (2,900، 3,000)'),
  thousands: msg('أقرب 1000 (29,000، 30,000)'),
};

/**
 * Sensible default rounding for a currency, from how many of its units make one US dollar:
 * cents for USD/EUR, whole numbers for MAD/SAR, tens for EGP/INR, thousands for LBP/IQD.
 */
export function suggestRounding(currency: string, unitsPerUsd: number | null): Rounding {
  if (!unitsPerUsd || !Number.isFinite(unitsPerUsd)) return currencyDigits(currency) === 0 ? 'whole' : 'end90';
  if (unitsPerUsd >= 5000) return 'thousands';
  if (unitsPerUsd >= 500) return 'hundreds';
  if (unitsPerUsd >= 20) return 'tens';
  if (unitsPerUsd >= 2.5 || currencyDigits(currency) === 0) return 'whole';
  return 'end90';
}

/** Exchange rate for display: 0.0934215 → "0.0934215", 10.5 → "10.5". */
export function formatRate(rate: number): string {
  return rate.toLocaleString('en', { maximumSignificantDigits: 6 });
}

/** Applies a "psychological price" rounding to an amount in major units. */
export function roundPrice(major: number, mode: Rounding, digits: number): number {
  if (major <= 0) return 0;
  switch (mode) {
    case 'whole':
      return Math.max(1, Math.round(major));
    case 'end9':
      return major < 10 ? Math.max(1, Math.round(major)) : Math.round((major + 1) / 10) * 10 - 1;
    case 'end90':
      return digits < 2 ? Math.max(1, Math.round(major)) : Math.max(0.9, Math.round(major + 0.1) - 0.1);
    case 'end99':
      return digits < 2 ? Math.max(1, Math.round(major)) : Math.max(0.99, Math.round(major + 0.01) - 0.01);
    case 'tens':
      return Math.max(10, Math.round(major / 10) * 10);
    case 'hundreds':
      return Math.max(100, Math.round(major / 100) * 100);
    case 'thousands':
      return Math.max(1000, Math.round(major / 1000) * 1000);
    default:
      return major;
  }
}

/** Converts an amount in the base currency (minor units) to a market's currency, then rounds it. */
export function convertFromBase(baseMinor: number, market: MarketLike): number {
  const base = storeConfig.baseCurrency;
  if (market.currency === base && market.rate === 1) return baseMinor;
  const major = fromMinor(baseMinor, base) * market.rate;
  return toMinor(roundPrice(major, market.rounding, currencyDigits(market.currency)), market.currency);
}

type RateLike = Pick<Market, 'currency' | 'rate'>;

/** A cost in the base currency (minor units) in a market's currency, as it is: not rounded like a price. */
export function costFromBase(baseMinor: number, market: RateLike): number {
  const base = storeConfig.baseCurrency;
  if (market.currency === base) return baseMinor;
  return toMinor(fromMinor(baseMinor, base) * market.rate, market.currency);
}

/**
 * A cost in a market's currency (minor units) in the base currency, with the market's rate: the reports convert
 * it back with the same rate, saved on the order, so a cost of 7.50 USD stays 7.50 USD.
 */
export function costToBase(minor: number, market: RateLike): number {
  const base = storeConfig.baseCurrency;
  if (market.currency === base) return minor;
  return toMinor(fromMinor(minor, market.currency) / (market.rate || 1), base);
}

/**
 * Price of a product in one market: the fixed market price if the admin set one,
 * otherwise the base price converted with the market rate and rounding.
 * Quantity offers keep the same discount ratio as in the base currency.
 */
export function getMarketPricing(
  product: Pick<Product, 'price' | 'comparePrice' | 'offers'>,
  market: MarketLike,
  override?: PriceOverride | null,
): MarketPricing {
  const digits = currencyDigits(market.currency);
  const price = override ? override.price : convertFromBase(product.price, market);
  const comparePrice = override
    ? override.comparePrice
    : product.comparePrice
      ? convertFromBase(product.comparePrice, market)
      : null;

  const offers = new Map<number, MarketOffer>();
  for (const offer of product.offers ?? []) {
    if (!Number.isInteger(offer.qty) || offer.qty < 1 || offer.qty > 50 || !(offer.price > 0)) continue;
    let total: number;
    if (offer.qty === 1) total = price;
    else if (override) {
      const ratio = offer.price / product.price;
      total = toMinor(roundPrice(fromMinor(price, market.currency) * ratio, market.rounding, digits), market.currency);
    } else total = convertFromBase(offer.price, market);
    offers.set(offer.qty, { qty: offer.qty, price: total, badge: offer.badge ?? null });
  }
  if (offers.size > 0 && !offers.has(1)) offers.set(1, { qty: 1, price, badge: null });

  return {
    currency: market.currency,
    price,
    comparePrice: comparePrice && comparePrice > price ? comparePrice : null,
    offers: [...offers.values()].sort((a, b) => a.qty - b.qty),
  };
}

/**
 * Price of the "add to your order" product: its price in the market less `discount` percent, rounded like the
 * market's prices. A whole usual price gives a whole price, so the two products add up without cents: 29 + 15 = 44,
 * not 29 + 14.90. Never above its usual price.
 */
export function bumpPriceFor(pricing: MarketPricing, discount: number, market: MarketLike): number {
  if (!(discount > 0)) return pricing.price;
  const digits = currencyDigits(market.currency);
  const cents = market.rounding === 'exact' || market.rounding === 'end90' || market.rounding === 'end99';
  const mode = cents && pricing.price % 10 ** digits === 0 ? 'whole' : market.rounding;
  const major = fromMinor(pricing.price, market.currency) * (1 - Math.min(discount, BUMP_MAX_DISCOUNT) / 100);
  const price = toMinor(roundPrice(major, mode, digits), market.currency);
  return Math.max(1, Math.min(price, pricing.price));
}

/** Total for `qty` pieces: the offer price when an offer exists for that quantity. */
export function lineTotalFor(pricing: MarketPricing, qty: number): number {
  return pricing.offers.find((o) => o.qty === qty)?.price ?? pricing.price * qty;
}
