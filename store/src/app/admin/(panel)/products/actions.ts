'use server';

import { and, eq, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import { markets, productPrices, products, type LocalizedText, type ProductOffer, type ProductOption } from '@/db/schema';
import { contentLocales, isLocale, type Locale } from '@/i18n/config';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { SKU_PATTERN } from '@/lib/integration-kinds';
import { formatMoney, parseMoney } from '@/lib/money';
import { MANAGERS } from '@/lib/roles';
import { IMAGE_URL_PATTERN, slugify } from '@/lib/utils';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();

/** name_ar, name_en, name_ar-MA… → { ar, en, 'ar-MA' } (every language and Arabic dialect). */
function localized(formData: FormData, prefix: string): LocalizedText {
  const out: LocalizedText = {};
  for (const locale of contentLocales) {
    const value = text(formData, `${prefix}_${locale}`);
    if (value) out[locale] = value;
  }
  return out;
}

/**
 * "أحمر | Red | Rouge" → { ar: 'أحمر', en: 'Red', fr: 'Rouge' }, in the column order of the form
 * (missing languages fall back to English or Arabic on the site).
 */
function parseValueLine(line: string, columns: Locale[]): LocalizedText {
  const out: LocalizedText = {};
  line.split('|').forEach((part, i) => {
    const value = part.trim();
    if (value && columns[i]) out[columns[i]] = value;
  });
  return out;
}

// The dynamic parts of the form (images, offers, options, market prices) arrive as JSON written by the form.
const imagesSchema = z.array(z.string().max(2000)).max(12);
const offersSchema = z.array(z.object({ qty: z.string(), price: z.string(), badge: z.enum(['', 'popular', 'best']) })).max(10);
const optionsSchema = z.array(z.object({ name: z.record(z.string(), z.string()), values: z.string().max(5000) })).max(5);
const pricesSchema = z.array(z.object({ marketId: z.number().int(), price: z.string(), comparePrice: z.string() })).max(500);

function parseJson<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, raw: string) {
  try {
    const result = schema.safeParse(JSON.parse(raw || '[]'));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

const isMoney = (value: number | null): value is number => value !== null && !Number.isNaN(value);

export async function saveProductAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const base = storeConfig.baseCurrency;
  const id = Number(text(formData, 'id')) || null;

  const name = localized(formData, 'name');
  if (!Object.keys(name).length) return { error: 'اكتب اسم المنتج بلغة واحدة على الأقل' };
  const description = localized(formData, 'description');

  const slug = slugify(text(formData, 'slug') || name.en || name.fr || '');
  if (!slug) return { error: 'اكتب رابط المنتج بحروف لاتينية، مثلاً: smart-watch' };

  const sku = text(formData, 'sku') || null;
  if (sku && !SKU_PATTERN.test(sku)) return { error: 'رمز المنتج SKU غير صحيح: اكتبه بدون مسافات وبدون * أو ;، مثل watch-1' };

  const price = parseMoney(text(formData, 'price'), base);
  if (!isMoney(price) || price <= 0) return { error: 'سعر البيع غير صحيح' };
  const comparePrice = parseMoney(text(formData, 'comparePrice'), base);
  if (Number.isNaN(comparePrice)) return { error: 'السعر قبل التخفيض غير صحيح' };
  if (comparePrice && comparePrice <= price) return { error: 'السعر قبل التخفيض يجب أن يكون أكبر من سعر البيع' };
  const cost = parseMoney(text(formData, 'cost'), base) ?? 0;
  if (Number.isNaN(cost)) return { error: 'تكلفة المنتج غير صحيحة' };

  const stock = Number(text(formData, 'stock') || '0');
  if (!Number.isInteger(stock) || stock < 0 || stock > 10_000_000) return { error: 'المخزون يجب أن يكون رقماً صحيحاً موجباً' };
  const sortOrder = Number(text(formData, 'sortOrder') || '0');
  if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > 1_000_000) return { error: 'الترتيب يجب أن يكون رقماً صحيحاً' };

  const images = parseJson(imagesSchema, text(formData, 'images'));
  if (!images || images.some((url) => !IMAGE_URL_PATTERN.test(url))) return { error: 'إحدى الصور لها رابط غير صالح' };

  // Quantity offers: "2 pieces for 499".
  const rawOffers = parseJson(offersSchema, text(formData, 'offers'));
  if (!rawOffers) return { error: 'بيانات العروض غير صالحة' };
  const offers: ProductOffer[] = [];
  for (const row of rawOffers) {
    if (!row.qty && !row.price) continue;
    const qty = Number(row.qty);
    if (!Number.isInteger(qty) || qty < 2 || qty > 50) return { error: 'كمية العرض يجب أن تكون بين 2 و50 قطعة' };
    if (offers.some((o) => o.qty === qty)) return { error: `يوجد عرضان لنفس الكمية (${qty})` };
    const total = parseMoney(row.price, base);
    if (!isMoney(total) || total <= 0) return { error: `سعر عرض ${qty} قطع غير صحيح` };
    offers.push({ qty, price: total, badge: row.badge || null });
  }
  offers.sort((a, b) => a.qty - b.qty);

  // Options such as color or size, each value written as "ar | en | fr" (the form sends its column order).
  const rawOptions = parseJson(optionsSchema, text(formData, 'options'));
  if (!rawOptions) return { error: 'بيانات الخيارات غير صالحة' };
  const sentColumns = [...new Set(text(formData, 'optionLocales').split(',').filter(isLocale))];
  const columns: Locale[] = sentColumns.length ? sentColumns : ['ar', 'en', 'fr'];
  const options: ProductOption[] = [];
  for (const row of rawOptions) {
    const optionName: LocalizedText = {};
    for (const locale of contentLocales) {
      const value = row.name[locale]?.trim();
      if (value) optionName[locale] = value.slice(0, 60);
    }
    const values = row.values
      .split('\n')
      .map((line) => parseValueLine(line, columns))
      .filter((v) => Object.keys(v).length > 0);
    if (!Object.keys(optionName).length && !values.length) continue;
    if (!Object.keys(optionName).length) return { error: 'اكتب اسم الخيار (مثلاً: اللون)' };
    if (!values.length) return { error: `أضف قيمة واحدة على الأقل للخيار «${Object.values(optionName)[0]}»` };
    options.push({ name: optionName, values: values.slice(0, 50) });
  }

  // Fixed prices per market, in that market's currency.
  const rawPrices = parseJson(pricesSchema, text(formData, 'prices'));
  if (!rawPrices) return { error: 'بيانات أسعار الدول غير صالحة' };
  const marketRows = await db.select({ id: markets.id, currency: markets.currency, country: markets.country }).from(markets);
  const overrides: { marketId: number; price: number; comparePrice: number | null }[] = [];
  for (const row of rawPrices) {
    const market = marketRows.find((m) => m.id === row.marketId);
    if (!market || !row.price.trim()) continue;
    const marketPrice = parseMoney(row.price, market.currency);
    if (!isMoney(marketPrice) || marketPrice <= 0) return { error: `السعر الثابت في ${market.country} غير صحيح` };
    const marketCompare = parseMoney(row.comparePrice, market.currency);
    if (Number.isNaN(marketCompare)) return { error: `السعر قبل التخفيض في ${market.country} غير صحيح` };
    if (marketCompare && marketCompare <= marketPrice) {
      return { error: `السعر قبل التخفيض في ${market.country} يجب أن يكون أكبر من ${formatMoney(marketPrice, market.currency)}` };
    }
    overrides.push({ marketId: market.id, price: marketPrice, comparePrice: marketCompare || null });
  }

  const [taken] = await db
    .select({ id: products.id })
    .from(products)
    .where(id ? and(eq(products.slug, slug), ne(products.id, id)) : eq(products.slug, slug))
    .limit(1);
  if (taken) return { error: `الرابط «${slug}» مستعمل لمنتج آخر، اختر رابطاً مختلفاً` };

  const values = {
    slug,
    sku,
    name,
    description,
    price,
    comparePrice: comparePrice || null,
    cost,
    stock,
    trackStock: formData.get('trackStock') === 'on',
    images,
    offers,
    options,
    freeShipping: formData.get('freeShipping') === 'on',
    active: formData.get('active') === 'on',
    sortOrder,
    updatedAt: new Date(),
  };

  let productId = id;
  if (id) {
    const [exists] = await db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
    if (!exists) return { error: 'المنتج غير موجود، ربما تم حذفه' };
  }
  await db.transaction(async (tx) => {
    if (id) {
      await tx.update(products).set(values).where(eq(products.id, id));
    } else {
      const [row] = await tx.insert(products).values(values).returning({ id: products.id });
      productId = row.id;
    }
    await tx.delete(productPrices).where(eq(productPrices.productId, productId!));
    if (overrides.length) {
      await tx.insert(productPrices).values(overrides.map((o) => ({ ...o, productId: productId! })));
    }
  });

  revalidatePath('/admin/products');
  if (!id) redirect(`/admin/products/${productId}?created=1`);
  revalidatePath(`/admin/products/${id}`);
  return { success: 'تم حفظ المنتج' };
}

export async function deleteProductAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  if (Number.isSafeInteger(id) && id > 0) {
    const db = await getDb();
    // Past orders keep the product name: order_items.product_id is set to NULL, the snapshot stays.
    await db.delete(products).where(eq(products.id, id));
  }
  revalidatePath('/admin/products');
  redirect('/admin/products');
}

export async function toggleProductAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  const active = formData.get('active') === '1';
  if (Number.isSafeInteger(id) && id > 0) {
    const db = await getDb();
    await db.update(products).set({ active, updatedAt: new Date() }).where(eq(products.id, id));
  }
  revalidatePath('/admin/products');
}
