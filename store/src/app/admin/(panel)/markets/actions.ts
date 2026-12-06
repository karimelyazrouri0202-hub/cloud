'use server';

import { count, eq, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import { cities, markets, orders, productPrices, ROUNDING_MODES, type LocalizedText, type Rounding } from '@/db/schema';
import { locales } from '@/i18n/config';
import { plural } from '@/i18n/format';
import { requireAdmin } from '@/lib/auth';
import { allCurrencies } from '@/lib/countries';
import { parseMoney } from '@/lib/money';
import { allCountryCodes } from '@/lib/phone';
import { MANAGERS } from '@/lib/roles';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();

/** Arabic counting: مدينة واحدة، مدينتان، 3 مدن، 11 مدينة. */
const citiesCount = (n: number) =>
  plural({ zero: '{n} مدينة', one: 'مدينة واحدة', two: 'مدينتان', few: '{n} مدن', many: '{n} مدينة', other: '{n} مدينة' }, n, 'ar');

function refresh(marketId?: number) {
  revalidatePath('/admin/markets');
  if (marketId) revalidatePath(`/admin/markets/${marketId}`);
}

/** Currency, exchange rate and rounding, shared by the "new market" and "market settings" forms. */
function parseMarketFields(formData: FormData): { currency: string; rate: number; rounding: Rounding } | { error: string } {
  const currency = text(formData, 'currency').toUpperCase();
  if (!allCurrencies().includes(currency)) return { error: 'اختر عملة من القائمة' };
  const rate = Number(text(formData, 'rate').replace(',', '.'));
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1e9) return { error: 'سعر الصرف يجب أن يكون رقماً أكبر من 0' };
  const rounding = text(formData, 'rounding') as Rounding;
  if (!ROUNDING_MODES.includes(rounding)) return { error: 'اختر طريقة التقريب' };
  return { currency, rate, rounding };
}

/** "الدار البيضاء | Casablanca | Casablanca" → { ar, en, fr }. */
function parseNameLine(line: string): LocalizedText {
  const out: LocalizedText = {};
  line.split('|').forEach((part, i) => {
    const value = part.trim().slice(0, 80);
    if (value && locales[i]) out[locales[i]] = value;
  });
  return out;
}

function parseFee(value: string, currency: string): number | null | 'invalid' {
  const minor = parseMoney(value, currency);
  return Number.isNaN(minor) ? 'invalid' : minor;
}

export async function createMarketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const country = text(formData, 'country').toUpperCase();
  if (!allCountryCodes().includes(country)) return { error: 'اختر الدولة' };
  const fields = parseMarketFields(formData);
  if ('error' in fields) return fields;

  const db = await getDb();
  const [exists] = await db.select({ id: markets.id }).from(markets).where(eq(markets.country, country)).limit(1);
  if (exists) return { error: 'هذه الدولة مضافة من قبل' };
  const [{ n }] = await db.select({ n: count() }).from(markets);
  const [row] = await db
    .insert(markets)
    .values({ country, ...fields, active: true, isDefault: n === 0, sortOrder: n })
    .returning({ id: markets.id });
  refresh();
  redirect(`/admin/markets/${row.id}?created=1`);
}

export async function updateMarketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const id = Number(text(formData, 'id'));
  const fields = parseMarketFields(formData);
  if ('error' in fields) return fields;
  const sortOrder = Number(text(formData, 'sortOrder') || '0');
  if (!Number.isInteger(sortOrder)) return { error: 'الترتيب يجب أن يكون رقماً صحيحاً' };
  const active = formData.get('active') === 'on';

  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) return { error: 'السوق غير موجود' };
  if (market.isDefault && !active) return { error: 'لا يمكن إيقاف السوق الافتراضي. عيّن سوقاً آخر كافتراضي أولاً.' };

  const currencyChanged = market.currency !== fields.currency;
  await db.transaction(async (tx) => {
    await tx.update(markets).set({ ...fields, active, sortOrder }).where(eq(markets.id, id));
    // Fixed prices were written in the old currency: they no longer make sense.
    if (currencyChanged) await tx.delete(productPrices).where(eq(productPrices.marketId, id));
  });
  refresh(id);
  return {
    success: currencyChanged
      ? 'تم الحفظ. حُذفت الأسعار الثابتة لهذا السوق لأنها كانت بالعملة القديمة. راجع رسوم التوصيل أيضاً.'
      : 'تم حفظ إعدادات السوق',
  };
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
  await requireAdmin(MANAGERS);
  const id = Number(text(formData, 'id'));
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) return { error: 'السوق غير موجود' };
  if (market.isDefault) return { error: 'لا يمكن حذف السوق الافتراضي' };
  const [{ n }] = await db.select({ n: count() }).from(orders).where(eq(orders.marketId, id));
  if (n > 0) return { error: `لا يمكن حذف سوق فيه ${n} طلب. أوقفه بدلاً من الحذف.` };
  await db.delete(markets).where(eq(markets.id, id)); // its cities and fixed prices are deleted with it
  refresh();
  redirect('/admin/markets');
}

export async function addCitiesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const marketId = Number(text(formData, 'marketId'));
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!market) return { error: 'السوق غير موجود' };

  const fee = parseFee(text(formData, 'shippingFee'), market.currency);
  const cost = parseFee(text(formData, 'shippingCost'), market.currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: 'رسوم التوصيل يجب أن تكون رقماً' };

  const lines = text(formData, 'names')
    .split('\n')
    .map(parseNameLine)
    .filter((name) => Object.keys(name).length > 0);
  if (!lines.length) return { error: 'اكتب اسم مدينة واحدة على الأقل' };
  if (lines.length > 2000) return { error: 'الحد الأقصى 2000 مدينة في المرة الواحدة' };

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
  if (!fresh.length) return { error: 'كل هذه المدن موجودة من قبل' };
  return { success: `تمت إضافة ${citiesCount(fresh.length)}${skipped ? `، وتم تجاهل ${citiesCount(skipped)} موجودة من قبل` : ''}` };
}

/** Saves or deletes one city (the clicked button sends intent=save|delete). */
export async function cityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const id = Number(text(formData, 'id'));
  const db = await getDb();
  const [city] = await db
    .select({ id: cities.id, marketId: cities.marketId, currency: markets.currency })
    .from(cities)
    .innerJoin(markets, eq(markets.id, cities.marketId))
    .where(eq(cities.id, id))
    .limit(1);
  if (!city) return { error: 'المدينة غير موجودة' };

  if (text(formData, 'intent') === 'delete') {
    // Past orders keep the city name they were placed with.
    await db.delete(cities).where(eq(cities.id, id));
    refresh(city.marketId);
    return { success: 'تم حذف المدينة' };
  }

  const name: LocalizedText = {};
  for (const locale of locales) {
    const value = text(formData, `name_${locale}`).slice(0, 80);
    if (value) name[locale] = value;
  }
  if (!Object.keys(name).length) return { error: 'اكتب اسم المدينة' };
  const fee = parseFee(text(formData, 'shippingFee'), city.currency);
  const cost = parseFee(text(formData, 'shippingCost'), city.currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: 'رسوم التوصيل يجب أن تكون رقماً' };
  await db
    .update(cities)
    .set({ name, shippingFee: fee ?? 0, shippingCost: cost ?? 0, active: formData.get('active') === 'on' })
    .where(eq(cities.id, id));
  refresh(city.marketId);
  return { success: 'تم الحفظ' };
}

export async function bulkFeesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const marketId = Number(text(formData, 'marketId'));
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!market) return { error: 'السوق غير موجود' };
  const fee = parseFee(text(formData, 'shippingFee'), market.currency);
  const cost = parseFee(text(formData, 'shippingCost'), market.currency);
  if (fee === 'invalid' || cost === 'invalid') return { error: 'رسوم التوصيل يجب أن تكون رقماً' };
  if (fee === null && cost === null) return { error: 'اكتب رسوم التوصيل أو التكلفة' };
  const result = await db
    .update(cities)
    .set({ ...(fee !== null ? { shippingFee: fee } : {}), ...(cost !== null ? { shippingCost: cost } : {}) })
    .where(eq(cities.marketId, marketId))
    .returning({ id: cities.id });
  refresh(marketId);
  return { success: `تم تحديث ${citiesCount(result.length)}` };
}
