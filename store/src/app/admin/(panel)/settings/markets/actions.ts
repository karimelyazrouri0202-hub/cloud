'use server';

import { count, eq, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import {
  cities,
  markets,
  orders,
  productCosts,
  productPrices,
  ROUNDING_MODES,
  type Dialect,
  type Locale,
  type LocalizedText,
  type Rounding,
} from '@/db/schema';
import { baseLocale, isDialect, isLocale } from '@/i18n/config';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { allCurrencies, cityNameLocales } from '@/lib/countries';
import { approximateRates, fetchRates, rateFor, ratesOrApproximate, refreshAutoRates, type Rates } from '@/lib/fx';
import { newMarketValues } from '@/lib/market-values';
import { parseMoney } from '@/lib/money';
import { allCountryCodes } from '@/lib/phone';
import { suggestRounding } from '@/lib/pricing';
import { MANAGERS } from '@/lib/roles';
import { citiesCount, countriesCount } from './choices';
import { getT } from '@/i18n/admin/server';
import type { T } from '@/i18n/admin/translate';
import { listOf } from '@/i18n/admin/format';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();

function refresh(marketId?: number) {
  revalidatePath('/admin/settings/markets');
  if (marketId) revalidatePath(`/admin/settings/markets/${marketId}`);
}

function parseFee(value: string, currency: string): number | null | 'invalid' {
  const minor = parseMoney(value, currency);
  return Number.isNaN(minor) ? 'invalid' : minor;
}

type MarketFields = {
  currency: string;
  /** 'auto' (new market only): chosen from the currency's value, see suggestRounding. */
  rounding: Rounding | 'auto';
  autoRate: boolean;
  /** Rate typed by the admin; null when the field was empty or disabled (automatic rate). */
  typedRate: number | null;
  language: Locale;
  dialect: Dialect | null;
  shippingFee: number;
  shippingCost: number;
};

/** Fields shared by the "new market" and "market settings" forms. */
function parseMarketFields(t: T, formData: FormData, { allowAutoRounding = false } = {}): MarketFields | { error: string } {
  const currency = text(formData, 'currency').toUpperCase();
  if (!allCurrencies().includes(currency)) return { error: t('اختر عملة من القائمة') };

  const rounding = text(formData, 'rounding') as Rounding | 'auto';
  if (!(ROUNDING_MODES.includes(rounding as Rounding) || (allowAutoRounding && rounding === 'auto'))) {
    return { error: t('اختر طريقة التقريب') };
  }

  const rawRate = text(formData, 'rate').replace(',', '.');
  const rate = Number(rawRate);
  const typedRate = rawRate && Number.isFinite(rate) && rate > 0 && rate <= 1e9 ? rate : null;
  if (rawRate && typedRate === null) return { error: t('سعر الصرف يجب أن يكون رقماً أكبر من 0') };

  const language = text(formData, 'language') || 'ar';
  if (!isLocale(language)) return { error: t('اختر لغة المتجر لهذه الدولة') };
  const dialectValue = text(formData, 'dialect');
  // A dialect only makes sense with its language (ar-MA with Arabic).
  const dialect = isDialect(dialectValue) && baseLocale(dialectValue) === language ? dialectValue : null;

  const fee = parseFee(text(formData, 'shippingFee'), currency);
  const cost = parseFee(text(formData, 'shippingCost'), currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: t('رسوم التوصيل يجب أن تكون رقماً') };

  return {
    currency,
    rounding,
    autoRate: formData.get('autoRate') === 'on' && currency !== storeConfig.baseCurrency,
    typedRate,
    language,
    dialect,
    shippingFee: fee ?? 0,
    shippingCost: cost ?? 0,
  };
}

/** Columns saved from the form fields (the rate and the rounding are resolved separately). */
function marketColumns(fields: MarketFields) {
  return {
    currency: fields.currency,
    autoRate: fields.autoRate,
    language: fields.language,
    dialect: fields.dialect,
    shippingFee: fields.shippingFee,
    shippingCost: fields.shippingCost,
  };
}

async function todayRates(): Promise<Rates | null> {
  try {
    return await fetchRates();
  } catch (error) {
    console.warn(`[markets] exchange rates unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** Units of one US dollar in `currency`, to pick a sensible rounding. */
function unitsPerUsd(rates: Rates | null, currency: string): number | null {
  if (!rates) return null;
  const usd = rateFor(rates, 'USD');
  const rate = rateFor(rates, currency);
  return usd && rate ? rate / usd : null;
}

/**
 * Rate to save: 1 for the store currency; today's rate when it follows the feed (`fetchNow`);
 * otherwise the current automatic rate (`current`), then the typed rate, then a rough built-in rate.
 * It never blocks saving: it only converts prices not typed in the country's own currency.
 */
async function resolveRate(
  fields: MarketFields,
  fetchNow: boolean,
  current?: { rate: number; rateUpdatedAt: Date | null },
): Promise<{ rate: number; rateUpdatedAt: Date | null } | { error: string }> {
  const t = await getT();
  if (fields.currency === storeConfig.baseCurrency) return { rate: 1, rateUpdatedAt: null };
  if (fields.autoRate && fetchNow) {
    const rates = await todayRates();
    const rate = rates ? rateFor(rates, fields.currency) : null;
    if (rate) return { rate, rateUpdatedAt: new Date() };
  }
  // Automatic rate already set today: keep it until the next daily update.
  if (fields.autoRate && current) return current;
  // Typed rate. With the automatic rate on (feed down), a null date makes the next update retry.
  if (fields.typedRate) return { rate: fields.typedRate, rateUpdatedAt: null };
  // No live rate (feed unreachable) and nothing typed: start from the rough built-in rate.
  // With the automatic rate on, the null date makes the next daily update replace it.
  const rough = rateFor(approximateRates(), fields.currency);
  if (rough) return { rate: rough, rateUpdatedAt: null };
  return { error: t('اكتب سعر الصرف') };
}

export async function createMarketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const country = text(formData, 'country').toUpperCase();
  if (!allCountryCodes().includes(country)) return { error: t('اختر الدولة') };
  const fields = parseMarketFields(t, formData, { allowAutoRounding: true });
  if ('error' in fields) return fields;

  const db = await getDb();
  const [exists] = await db.select({ id: markets.id }).from(markets).where(eq(markets.country, country)).limit(1);
  if (exists) return { error: t('هذه الدولة مضافة من قبل') };

  const rate = await resolveRate(fields, true);
  if ('error' in rate) return rate;
  const rounding =
    fields.rounding === 'auto'
      ? suggestRounding(fields.currency, unitsPerUsd((await todayRates()) ?? approximateRates(), fields.currency))
      : fields.rounding;

  const [{ n }] = await db.select({ n: count() }).from(markets);
  const [row] = await db
    .insert(markets)
    .values({ country, ...marketColumns(fields), ...rate, rounding, active: true, isDefault: n === 0, sortOrder: n })
    .returning({ id: markets.id });
  refresh();
  redirect(`/admin/settings/markets/${row.id}?created=1`);
}

export async function updateMarketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const id = Number(text(formData, 'id'));
  const fields = parseMarketFields(t, formData);
  if ('error' in fields) return fields;
  const sortOrder = Number(text(formData, 'sortOrder') || '0');
  if (!Number.isInteger(sortOrder)) return { error: t('الترتيب يجب أن يكون رقماً صحيحاً') };
  const active = formData.get('active') === 'on';

  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) return { error: t('السوق غير موجود') };
  if (market.isDefault && !active) return { error: t('لا يمكن إيقاف السوق الافتراضي. عيّن سوقاً آخر كافتراضي أولاً.') };

  const currencyChanged = market.currency !== fields.currency;
  // Fetch today's rate when the automatic rate is switched on or the currency changes.
  const fetchNow = fields.autoRate && (currencyChanged || !market.autoRate);
  const keep = currencyChanged ? undefined : { rate: market.rate, rateUpdatedAt: market.rateUpdatedAt };
  const rate = await resolveRate(fields, fetchNow, fields.autoRate ? keep : undefined);
  if ('error' in rate) return rate;

  const rounding = fields.rounding === 'auto' ? market.rounding : fields.rounding;
  await db.transaction(async (tx) => {
    await tx
      .update(markets)
      .set({ ...marketColumns(fields), ...rate, rounding, active, sortOrder })
      .where(eq(markets.id, id));
    // Fixed prices and costs were written in the old currency: they no longer make sense.
    if (currencyChanged) {
      await tx.delete(productPrices).where(eq(productPrices.marketId, id));
      await tx.delete(productCosts).where(eq(productCosts.marketId, id));
    }
  });
  refresh(id);
  return {
    success: currencyChanged
      ? t('تم الحفظ. حُذفت أسعار المنتجات وتكاليفها المكتوبة لهذا السوق لأنها كانت بالعملة القديمة. راجع رسوم التوصيل أيضاً.')
      : t('تم حفظ إعدادات السوق'),
  };
}

/**
 * Adds many countries at once (Arab countries, Africa, Asia…), each with its usual currency,
 * an exchange rate (today's, or a rough one when no feed answers), a rounding that suits the
 * currency, and its language or Arabic dialect.
 */
export async function bulkAddMarketsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const known = new Set(allCountryCodes());
  const requested = [...new Set(formData.getAll('country').map((v) => String(v).toUpperCase()))].filter((c) => known.has(c));
  if (requested.length === 0) return { error: t('اختر دولة واحدة على الأقل') };
  const autoRate = formData.get('autoRate') === 'on';
  const activate = formData.get('activate') === 'on';

  const db = await getDb();
  const existing = await db.select({ country: markets.country }).from(markets);
  const taken = new Set(existing.map((m) => m.country));
  const fresh = requested.filter((c) => !taken.has(c));
  if (fresh.length === 0) return { error: t('كل هذه الدول مضافة من قبل') };

  // Exchange rates never block adding countries: prices typed in each country's currency do not use them.
  const { rates, approximate } = await ratesOrApproximate();
  const usd = rateFor(rates, 'USD');
  if (!usd) return { error: t('تعذر حساب سعر الدولار مقابل عملة المتجر.') };

  const now = new Date();
  const first = existing.length === 0;
  const { rows: values, inDollars } = newMarketValues(fresh, rates);
  const rows = values.map((row, i) => {
    const isFirst = first && i === 0;
    return {
      ...row,
      autoRate: autoRate && row.currency !== storeConfig.baseCurrency,
      rateUpdatedAt: approximate ? null : now,
      active: activate || isFirst,
      isDefault: isFirst,
      sortOrder: existing.length + i,
    };
  });
  await db.insert(markets).values(rows);
  refresh();

  const skipped = requested.length - fresh.length;
  return {
    success: [
      activate
        ? t('تمت إضافة {countries} مفعّلة.', { countries: countriesCount(t, rows.length) })
        : t('تمت إضافة {countries} موقوفة: فعّل الدول التي تبيع فيها من زر «تفعيل».', { countries: countriesCount(t, rows.length) }),
      skipped ? t('{skipped} مضافة من قبل.', { skipped: countriesCount(t, skipped) }) : '',
      inDollars.length ? t('بالدولار لعدم توفر سعر عملتها: {list}.', { list: listOf(t.locale, inDollars) }) : '',
      approximate ? t('سعر الصرف تقريبي لأن مصدر الأسعار لا يجيب الآن، ولا يهم إذا كتبت سعر كل منتج بعملة كل دولة.') : '',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/** "Update exchange rates now": every market with an automatic rate. */
export async function refreshRatesAction(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  try {
    const { updated, missing } = await refreshAutoRates({ force: true });
    refresh();
    if (updated === 0 && missing.length === 0) {
      return { error: t('لا توجد دولة بسعر صرف تلقائي. فعّل «سعر الصرف تلقائي» في إعدادات الدولة.') };
    }
    return {
      success: [
        t('تم تحديث سعر الصرف في {countries}.', { countries: countriesCount(t, updated) }),
        missing.length ? t('لا يوجد سعر لـ: {list}.', { list: listOf(t.locale, missing) }) : '',
      ]
        .filter(Boolean)
        .join(' '),
    };
  } catch (error) {
    console.error('[markets] exchange-rate refresh failed', error);
    return { error: t('تعذر الاتصال بمصدر أسعار الصرف. حاول بعد قليل.') };
  }
}

/** On/off switch of the markets list. */
/** How customers give their city in the order form, in every country: typed, or chosen in the country's list. */
export async function toggleMarketAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  const db = await getDb();
  const [market] = await db.select({ active: markets.active, isDefault: markets.isDefault }).from(markets).where(eq(markets.id, id)).limit(1);
  if (!market || market.isDefault) return;
  await db.update(markets).set({ active: !market.active }).where(eq(markets.id, id));
  refresh(id);
}

export async function setDefaultMarketAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  const db = await getDb();
  const [market] = await db.select({ id: markets.id }).from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) return;
  await db.transaction(async (tx) => {
    await tx.update(markets).set({ isDefault: false }).where(ne(markets.id, id));
    await tx.update(markets).set({ isDefault: true, active: true }).where(eq(markets.id, id));
  });
  refresh(id);
}

export async function deleteMarketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const id = Number(text(formData, 'id'));
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) return { error: t('السوق غير موجود') };
  if (market.isDefault) return { error: t('لا يمكن حذف السوق الافتراضي') };
  const [{ n }] = await db.select({ n: count() }).from(orders).where(eq(orders.marketId, id));
  if (n > 0) return { error: t('لا يمكن حذف سوق فيه {n} طلب. أوقفه بدلاً من الحذف.', { n }) };
  await db.delete(markets).where(eq(markets.id, id)); // its cities and fixed prices are deleted with it
  refresh();
  redirect('/admin/settings/markets');
}

/** "الدار البيضاء | Casablanca | Casablanca" → { ar, en, fr }, in the market's column order. */
function parseNameLine(line: string, columns: Locale[]): LocalizedText {
  const out: LocalizedText = {};
  line.split('|').forEach((part, i) => {
    const value = part.trim().slice(0, 80);
    if (value && columns[i]) out[columns[i]] = value;
  });
  return out;
}

export async function addCitiesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const marketId = Number(text(formData, 'marketId'));
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!market) return { error: t('السوق غير موجود') };

  const fee = parseFee(text(formData, 'shippingFee'), market.currency);
  const cost = parseFee(text(formData, 'shippingCost'), market.currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: t('رسوم التوصيل يجب أن تكون رقماً') };

  const columns = cityNameLocales(market.language);
  const lines = text(formData, 'names')
    .split('\n')
    .map((line) => parseNameLine(line, columns))
    .filter((name) => Object.keys(name).length > 0);
  if (!lines.length) return { error: t('اكتب اسم مدينة واحدة على الأقل') };
  if (lines.length > 2000) return { error: t('الحد الأقصى 2000 مدينة في المرة الواحدة') };

  // Skip cities that already exist in this market (same name in any language), and repeated lines.
  const existing = await db.select({ name: cities.name }).from(cities).where(eq(cities.marketId, marketId));
  const known = new Set(existing.flatMap((c) => Object.values(c.name).map((v) => v?.trim().toLowerCase())));
  const fresh: LocalizedText[] = [];
  for (const name of lines) {
    const keys = Object.values(name).map((v) => v!.toLowerCase());
    if (keys.some((k) => known.has(k))) continue;
    keys.forEach((k) => known.add(k));
    fresh.push(name);
  }

  if (fresh.length) {
    const [{ last }] = await db
      .select({ last: sql<number>`coalesce(max(${cities.sortOrder}), 0)`.mapWith(Number) })
      .from(cities)
      .where(eq(cities.marketId, marketId));
    await db.insert(cities).values(
      fresh.map((name, i) => ({ marketId, name, shippingFee: fee ?? 0, shippingCost: cost ?? 0, sortOrder: last + i + 1 })),
    );
  }
  refresh(marketId);
  const skipped = lines.length - fresh.length;
  if (!fresh.length) return { error: t('كل هذه المدن موجودة من قبل') };
  return {
    success: skipped
      ? t('تمت إضافة {added}، وتم تجاهل {skipped} موجودة من قبل', { added: citiesCount(t, fresh.length), skipped: citiesCount(t, skipped) })
      : t('تمت إضافة {added}', { added: citiesCount(t, fresh.length) }),
  };
}

/** Saves or deletes one city (the clicked button sends intent=save|delete). */
export async function cityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const id = Number(text(formData, 'id'));
  const db = await getDb();
  const [city] = await db
    .select({ id: cities.id, marketId: cities.marketId, name: cities.name, currency: markets.currency, language: markets.language })
    .from(cities)
    .innerJoin(markets, eq(markets.id, cities.marketId))
    .where(eq(cities.id, id))
    .limit(1);
  if (!city) return { error: t('المدينة غير موجودة') };

  if (text(formData, 'intent') === 'delete') {
    // Past orders keep the city name they were placed with.
    await db.delete(cities).where(eq(cities.id, id));
    refresh(city.marketId);
    return { success: t('تم حذف المدينة') };
  }

  // Only the columns shown are edited: names in other languages are kept.
  const name: LocalizedText = { ...city.name };
  for (const locale of cityNameLocales(city.language)) {
    const value = text(formData, `name_${locale}`).slice(0, 80);
    if (value) name[locale] = value;
    else delete name[locale];
  }
  if (!Object.values(name).some(Boolean)) return { error: t('اكتب اسم المدينة') };
  const fee = parseFee(text(formData, 'shippingFee'), city.currency);
  const cost = parseFee(text(formData, 'shippingCost'), city.currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: t('رسوم التوصيل يجب أن تكون رقماً') };
  await db
    .update(cities)
    .set({ name, shippingFee: fee ?? 0, shippingCost: cost ?? 0, active: formData.get('active') === 'on' })
    .where(eq(cities.id, id));
  refresh(city.marketId);
  return { success: t('تم الحفظ') };
}

export async function bulkFeesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const marketId = Number(text(formData, 'marketId'));
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!market) return { error: t('السوق غير موجود') };
  const fee = parseFee(text(formData, 'shippingFee'), market.currency);
  const cost = parseFee(text(formData, 'shippingCost'), market.currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: t('رسوم التوصيل يجب أن تكون رقماً') };
  if (fee === null && cost === null) return { error: t('اكتب رسوم التوصيل أو التكلفة') };
  const result = await db
    .update(cities)
    .set({ ...(fee !== null ? { shippingFee: fee } : {}), ...(cost !== null ? { shippingCost: cost } : {}) })
    .where(eq(cities.marketId, marketId))
    .returning({ id: cities.id });
  refresh(marketId);
  return { success: t('تم تحديث {length}', { length: citiesCount(t, result.length) }) };
}
