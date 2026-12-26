'use server';

import { and, eq, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import {
  markets,
  productCosts,
  productMarkets,
  productPrices,
  products,
  type LocalizedText,
  type ProductOffer,
  type ProductOption,
  type ProductPage,
} from '@/db/schema';
import { contentLocales, isLocale, localeNames, locales, type Locale } from '@/i18n/config';
import { trOwn } from '@/i18n/format';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { SKU_PATTERN } from '@/lib/integration-kinds';
import { formatMoney, parseMoney } from '@/lib/money';
import { BODY_SECTIONS, BUMP_MAX_DISCOUNT, COLOR_PATTERN, fullPage, PAGE_LIMITS, parseVideo, TOP_SECTIONS } from '@/lib/product-page';
import { MANAGERS } from '@/lib/roles';
import { IMAGE_URL_PATTERN, slugify } from '@/lib/utils';
import { getT } from '@/i18n/admin/server';
import type { T } from '@/i18n/admin/translate';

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

/** Translations of a text: known languages only, without the empty ones. */
const translated = z.record(z.string(), z.string().max(5000)).transform((raw) => {
  const out: LocalizedText = {};
  for (const locale of contentLocales) {
    const value = raw[locale]?.trim();
    if (value) out[locale] = value;
  }
  return out;
});
const link = z.string().max(2000);

// The dynamic parts of the form (images, offers, options, market prices, page sections) arrive as JSON written by the form.
const imagesSchema = z.array(link).max(12);
const offersSchema = z
  .array(z.object({ qty: z.string(), price: z.string(), badge: z.enum(['', 'popular', 'best']), title: translated, note: translated }))
  .max(11);
const optionsSchema = z.array(z.object({ name: translated, values: z.string().max(5000), images: z.array(link).max(5001).default([]) })).max(5);
const pageSchema = z.object({
  color: z.union([z.literal(''), z.string().regex(COLOR_PATTERN)]),
  layout: z.object({
    top: z.array(z.enum(TOP_SECTIONS)).max(TOP_SECTIONS.length),
    body: z.array(z.enum(BODY_SECTIONS)).max(BODY_SECTIONS.length),
    hidden: z.array(z.union([z.enum(TOP_SECTIONS), z.enum(BODY_SECTIONS)])).max(TOP_SECTIONS.length + BODY_SECTIONS.length),
  }),
  countdown: z.object({ ends: z.string().max(40), title: translated }),
  benefits: translated,
  offerLabel: translated,
  included: z
    .array(z.object({ icon: z.string().max(20), text: translated, minQty: z.number().int().min(1).max(50) }))
    .max(PAGE_LIMITS.included),
  bump: z.object({
    product: z.number().int().positive().nullable(),
    discount: z.number().int().min(0).max(BUMP_MAX_DISCOUNT),
    title: translated,
    text: translated,
    // A form opened before this field existed does not send it.
    packSku: z.string().trim().max(60).default(''),
  }),
  upsell: z.object({
    products: z.array(z.number().int().positive()).max(PAGE_LIMITS.upsell),
    discount: z.number().int().min(0).max(BUMP_MAX_DISCOUNT),
    title: translated,
  }),
  details: z.array(z.object({ title: translated, text: translated })).max(PAGE_LIMITS.details),
  videos: z.array(link).max(PAGE_LIMITS.videos),
  videosTitle: translated,
  faq: z.array(z.object({ q: translated, a: translated })).max(PAGE_LIMITS.faq),
  reviews: z
    .array(z.object({ name: z.string().trim().max(60), photo: link, rating: z.number().int().min(1).max(5), text: translated }))
    .max(PAGE_LIMITS.reviews),
  beforeAfter: z.object({ before: link, after: link, title: translated, text: translated }),
  blocks: z
    .array(z.object({ image: link, layout: z.enum(['wide', 'side']), title: translated, text: translated }))
    .max(PAGE_LIMITS.blocks),
  guaranteeDays: z.number().int().min(0).max(3650).nullable(),
  guarantee: z.object({ image: link, title: translated, text: translated }),
  compare: z.object({ title: translated, text: translated, rows: translated, ours: translated }),
  marquee: translated,
  features: z.object({
    title: translated,
    // The icon is a ready emoji, or the address of one the owner uploaded.
    items: z.array(z.object({ icon: link, title: translated, text: translated })).max(PAGE_LIMITS.features),
  }),
  related: z.object({ title: translated, products: z.array(z.number().int().positive()).max(PAGE_LIMITS.related) }),
  cta: z.object({ title: translated, text: translated }),
});
const pricesSchema = z
  .array(
    z.object({
      marketId: z.number().int(),
      price: z.string(),
      comparePrice: z.string(),
      cost: z.string().default(''),
      hidden: z.boolean().default(false),
    }),
  )
  .max(500);

function parseJson<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, raw: string) {
  try {
    const result = schema.safeParse(JSON.parse(raw || '[]'));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

const isMoney = (value: number | null): value is number => value !== null && !Number.isNaN(value);

const hasText = (text: LocalizedText) => Object.keys(text).length > 0;
/** First language that has only one of two texts that go together, such as a question without its answer. */
const halfWritten = (a: LocalizedText, b: LocalizedText) => locales.find((locale) => !trOwn(a, locale) !== !trOwn(b, locale));

/** Checks the sections of the product page and drops the items left empty. */
function cleanPage(t: T, page: ProductPage): { page: ProductPage } | { error: string } {
  for (const [i, item] of page.details.entries()) {
    const locale = halfWritten(item.title, item.text);
    if (locale) return { error: t('معلومات تُفتح بالضغط، رقم {value}: اكتب العنوان والنص معاً ({localeNames})', { value: i + 1, localeNames: localeNames[locale] }) };
  }
  for (const [i, item] of page.faq.entries()) {
    const locale = halfWritten(item.q, item.a);
    if (locale) return { error: t('أسئلة شائعة، رقم {value}: اكتب السؤال والجواب معاً ({localeNames})', { value: i + 1, localeNames: localeNames[locale] }) };
  }
  for (const [i, item] of page.reviews.entries()) {
    if (!item.name && !item.photo && !hasText(item.text)) continue;
    if (!item.name) return { error: t('آراء الزبائن، رقم {value}: اكتب اسم الزبون', { value: i + 1 }) };
    if (!hasText(item.text)) return { error: t('آراء الزبائن، رقم {value}: اكتب نص الرأي', { value: i + 1 }) };
  }
  for (const [i, item] of page.features.items.entries()) {
    const locale = locales.find((code) => trOwn(item.text, code) && !trOwn(item.title, code));
    if (locale) return { error: t('مميزات بالأيقونات، رقم {value}: اكتب العنوان ({localeNames})', { value: i + 1, localeNames: localeNames[locale] }) };
  }
  const ends = page.countdown.ends ? Date.parse(page.countdown.ends) : 0;
  if (Number.isNaN(ends)) return { error: t('عدّاد نهاية العرض: التاريخ غير صالح') };
  const noImage = page.blocks.findIndex((item) => !item.image && (hasText(item.title) || hasText(item.text)));
  if (noImage >= 0) return { error: t('صور مع نص، رقم {value}: أضف الصورة', { value: noImage + 1 }) };
  const { before, after } = page.beforeAfter;
  if (!before !== !after) return { error: t('قبل وبعد: أضف الصورتين معاً') };
  const images = [before, after, ...page.blocks.map((item) => item.image), ...page.reviews.map((item) => item.photo)];
  if (images.some((url) => url && !IMAGE_URL_PATTERN.test(url))) {
    return { error: t('إحدى صور أقسام الصفحة لها رابط غير صالح') };
  }
  if (page.videos.some((url) => !parseVideo(url))) return { error: t('أحد الفيديوهات له رابط غير صالح') };
  return {
    page: {
      ...page,
      bump: { ...page.bump, packSku: page.bump.product ? page.bump.packSku : '' },
      included: page.included.filter((item) => hasText(item.text)),
      details: page.details.filter((item) => hasText(item.title)),
      faq: page.faq.filter((item) => hasText(item.q)),
      reviews: page.reviews.filter((item) => item.name),
      blocks: page.blocks.filter((item) => item.image),
      layout: fullPage({ layout: page.layout }).layout,
      countdown: { ...page.countdown, ends: ends ? new Date(ends).toISOString() : '' },
      features: { ...page.features, items: page.features.items.filter((item) => hasText(item.title)) },
      related: { ...page.related, products: [...new Set(page.related.products)] },
    },
  };
}

/** `version` is the saved product's new version; `stale` means the page was opened before someone else's save. */
export type ProductSaveState = (NonNullable<ActionState> & { version?: string; stale?: boolean }) | null;

export async function saveProductAction(_prev: ProductSaveState, formData: FormData): Promise<ProductSaveState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const base = storeConfig.baseCurrency;
  const id = Number(text(formData, 'id')) || null;

  const name = localized(formData, 'name');
  if (!Object.keys(name).length) return { error: t('اكتب اسم المنتج بلغة واحدة على الأقل') };
  const description = localized(formData, 'description');

  const slug = slugify(text(formData, 'slug') || name.en || name.fr || '');
  if (!slug) return { error: t('اكتب رابط المنتج بحروف لاتينية، مثلاً: smart-watch') };

  const sku = text(formData, 'sku') || null;
  if (sku && !SKU_PATTERN.test(sku)) return { error: t('رمز المنتج SKU غير صحيح: اكتبه بدون مسافات وبدون * أو ;، مثل watch-1') };

  const price = parseMoney(text(formData, 'price'), base);
  if (!isMoney(price) || price <= 0) return { error: t('سعر البيع غير صحيح') };
  const comparePrice = parseMoney(text(formData, 'comparePrice'), base);
  if (Number.isNaN(comparePrice)) return { error: t('السعر قبل التخفيض غير صحيح') };
  if (comparePrice && comparePrice <= price) return { error: t('السعر قبل التخفيض يجب أن يكون أكبر من سعر البيع') };
  const cost = parseMoney(text(formData, 'cost'), base) ?? 0;
  if (Number.isNaN(cost)) return { error: t('تكلفة المنتج غير صحيحة') };

  const stock = Number(text(formData, 'stock') || '0');
  if (!Number.isInteger(stock) || stock < 0 || stock > 10_000_000) return { error: t('المخزون يجب أن يكون رقماً صحيحاً موجباً') };
  const sortOrder = Number(text(formData, 'sortOrder') || '0');
  if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > 1_000_000) return { error: t('الترتيب يجب أن يكون رقماً صحيحاً') };

  const images = parseJson(imagesSchema, text(formData, 'images'));
  if (!images || images.some((url) => !IMAGE_URL_PATTERN.test(url))) return { error: t('إحدى الصور لها رابط غير صالح') };

  // Quantity offers: "2 pieces for 499". One piece keeps the product's price: its entry only has a badge and texts.
  const rawOffers = parseJson(offersSchema, text(formData, 'offers'));
  if (!rawOffers) return { error: t('بيانات العروض غير صالحة') };
  const offers: ProductOffer[] = [];
  for (const row of rawOffers) {
    if (!row.qty && !row.price) continue;
    const qty = Number(row.qty);
    const texts = { badge: row.badge || null, title: row.title, note: row.note };
    if (qty === 1) {
      if (row.badge || hasText(row.title) || hasText(row.note)) offers.push({ qty, price, ...texts });
      continue;
    }
    if (!Number.isInteger(qty) || qty < 2 || qty > 50) return { error: t('كمية العرض يجب أن تكون بين 2 و50 قطعة') };
    if (offers.some((o) => o.qty === qty)) return { error: t('يوجد عرضان لنفس الكمية ({qty})', { qty }) };
    const total = parseMoney(row.price, base);
    if (!isMoney(total) || total <= 0) return { error: t('سعر عرض {qty} قطع غير صحيح', { qty }) };
    offers.push({ qty, price: total, ...texts });
  }
  offers.sort((a, b) => a.qty - b.qty);

  // Options such as color or size, each value written as "ar | en | fr" (the form sends its column order).
  const rawOptions = parseJson(optionsSchema, text(formData, 'options'));
  if (!rawOptions) return { error: t('بيانات الخيارات غير صالحة') };
  const sentColumns = [...new Set(text(formData, 'optionLocales').split(',').filter(isLocale))];
  const columns: Locale[] = sentColumns.length ? sentColumns : ['ar', 'en', 'fr'];
  const options: ProductOption[] = [];
  for (const row of rawOptions) {
    // The images follow the lines of the text. One that was removed from the product is not kept.
    const lines = row.values
      .split('\n')
      .map((line, i) => ({ value: parseValueLine(line, columns), image: images.includes(row.images[i]) ? row.images[i] : '' }))
      .filter((line) => Object.keys(line.value).length > 0)
      .slice(0, 50);
    const values = lines.map((line) => line.value);
    if (!hasText(row.name) && !values.length) continue;
    if (!hasText(row.name)) return { error: t('اكتب اسم الخيار (مثلاً: اللون)') };
    if (!values.length) return { error: t('أضف قيمة واحدة على الأقل للخيار «{name}»', { name: Object.values(row.name)[0] }) };
    options.push({ name: row.name, values, ...(lines.some((line) => line.image) ? { images: lines.map((line) => line.image) } : {}) });
  }

  const rawPage = parseJson(pageSchema, text(formData, 'page'));
  if (!rawPage) return { error: t('بيانات أقسام الصفحة غير صالحة') };
  const sections = cleanPage(t, rawPage);
  if ('error' in sections) return sections;
  const { product: bumpId, packSku } = sections.page.bump;
  if (packSku) {
    if (!SKU_PATTERN.test(packSku)) return { error: t('رمز الباك غير صحيح: اكتبه بدون مسافات وبدون * أو ;، مثل pack-1') };
    // With the code of one product, COD Services would send only that one.
    const [other] = bumpId ? await db.select({ sku: products.sku }).from(products).where(eq(products.id, bumpId)).limit(1) : [];
    if (packSku === sku || packSku === other?.sku) {
      return { error: t('رمز الباك هو نفس رمز أحد المنتجين. اكتب الرمز الذي أعطته COD Services للباك.') };
    }
  }

  // Fixed prices and costs per market, in that market's currency.
  const rawPrices = parseJson(pricesSchema, text(formData, 'prices'));
  if (!rawPrices) return { error: t('بيانات أسعار الدول غير صالحة') };
  const marketRows = await db.select({ id: markets.id, currency: markets.currency, country: markets.country }).from(markets);
  const overrides: { marketId: number; price: number; comparePrice: number | null }[] = [];
  const costs: { marketId: number; cost: number }[] = [];
  const hiddenMarkets: number[] = [];
  for (const row of rawPrices) {
    const market = marketRows.find((m) => m.id === row.marketId);
    if (!market) continue;
    // A country the product is not sold in keeps no price or cost: they would only confuse the next edit.
    if (row.hidden) {
      hiddenMarkets.push(market.id);
      continue;
    }
    if (row.cost.trim()) {
      const marketCost = parseMoney(row.cost, market.currency);
      if (!isMoney(marketCost) || marketCost < 0) return { error: t('تكلفة القطعة في {country} غير صحيحة', { country: market.country }) };
      costs.push({ marketId: market.id, cost: marketCost });
    }
    if (!row.price.trim()) continue;
    const marketPrice = parseMoney(row.price, market.currency);
    if (!isMoney(marketPrice) || marketPrice <= 0) return { error: t('السعر الثابت في {country} غير صحيح', { country: market.country }) };
    const marketCompare = parseMoney(row.comparePrice, market.currency);
    if (Number.isNaN(marketCompare)) return { error: t('السعر قبل التخفيض في {country} غير صحيح', { country: market.country }) };
    if (marketCompare && marketCompare <= marketPrice) {
      return { error: t('السعر قبل التخفيض في {country} يجب أن يكون أكبر من {marketPrice}', { country: market.country, marketPrice: formatMoney(marketPrice, market.currency, t.locale) }) };
    }
    overrides.push({ marketId: market.id, price: marketPrice, comparePrice: marketCompare || null });
  }

  const [taken] = await db
    .select({ id: products.id })
    .from(products)
    .where(id ? and(eq(products.slug, slug), ne(products.id, id)) : eq(products.slug, slug))
    .limit(1);
  if (taken) return { error: t('الرابط «{slug}» مستعمل لمنتج آخر، اختر رابطاً مختلفاً', { slug }) };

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
    page: sections.page,
    freeShipping: formData.get('freeShipping') === 'on',
    active: formData.get('active') === 'on',
    sortOrder,
    updatedAt: new Date(),
  };

  let productId = id;
  // The form sends the whole product: from a tab opened before the last save, it would bring the old one back.
  // The row stays locked until the end, so of two saves at the same moment the second is refused.
  const problem = await db.transaction(async (tx) => {
    if (id) {
      const [current] = await tx.select({ updatedAt: products.updatedAt }).from(products).where(eq(products.id, id)).limit(1).for('update');
      if (!current) return 'missing';
      if (current.updatedAt.toISOString() !== text(formData, 'version')) return 'stale';
      await tx.update(products).set(values).where(eq(products.id, id));
    } else {
      const [row] = await tx.insert(products).values(values).returning({ id: products.id });
      productId = row.id;
    }
    await tx.delete(productPrices).where(eq(productPrices.productId, productId!));
    if (overrides.length) {
      await tx.insert(productPrices).values(overrides.map((o) => ({ ...o, productId: productId! })));
    }
    await tx.delete(productCosts).where(eq(productCosts.productId, productId!));
    if (costs.length) {
      await tx.insert(productCosts).values(costs.map((c) => ({ ...c, productId: productId! })));
    }
    await tx.delete(productMarkets).where(eq(productMarkets.productId, productId!));
    if (hiddenMarkets.length) {
      await tx.insert(productMarkets).values(hiddenMarkets.map((marketId) => ({ productId: productId!, marketId, hidden: true })));
    }
    return null;
  });
  if (problem === 'missing') return { error: t('المنتج غير موجود، ربما تم حذفه') };
  if (problem === 'stale') {
    return { stale: true, error: t('هذه الصفحة قديمة: تم تعديل المنتج بعد فتحها، لذلك لم يُحفظ شيء. حدّث الصفحة أولاً ثم أعد تعديلك.') };
  }

  revalidatePath('/admin/products');
  if (!id) redirect(`/admin/products/${productId}?created=1`);
  revalidatePath(`/admin/products/${id}`);
  return { success: t('تم حفظ المنتج'), version: values.updatedAt.toISOString() };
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
