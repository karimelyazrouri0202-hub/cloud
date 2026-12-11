'use server';

import { and, eq, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/components/admin/action-form';
import { pickedCountries } from '@/components/admin/choice-list';
import { getDb } from '@/db';
import { pixels, type PixelPlatform } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import {
  ACCESS_TOKEN_PATTERN,
  CONVERSION_LABEL_PATTERN,
  isPlatform,
  parsePixelId,
  PLATFORMS,
  TEST_CODE_PATTERN,
} from '@/lib/pixel-platforms';
import { MANAGERS } from '@/lib/roles';
import { getT } from '@/i18n/admin/server';
import type { T } from '@/i18n/admin/translate';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();

type PixelFields = {
  pixelId: string;
  name: string | null;
  conversionLabel: string | null;
  testEventCode: string | null;
  countries: string[];
  productIds: number[];
};

/** Fields shared by "add" and "edit". The access token is handled by each action. */
function parseFields(t: T, platform: PixelPlatform, formData: FormData): PixelFields | { error: string } {
  const parsed = parsePixelId(platform, text(formData, 'pixelId'));
  if (!parsed) return { error: t(PLATFORMS[platform].idError) };

  let conversionLabel: string | null = null;
  let testEventCode: string | null = null;
  if (platform === 'google') {
    // Pasting "AW-…/label" in the id field fills the label too.
    conversionLabel = parsed.conversionLabel ?? (text(formData, 'conversionLabel').replace(/\s+/g, '') || null);
    if (conversionLabel && !CONVERSION_LABEL_PATTERN.test(conversionLabel)) {
      return { error: t('تسمية التحويل غير صحيحة: حروف إنجليزية وأرقام و - و _ فقط، مثل AbC-D_efG.') };
    }
  } else {
    testEventCode = text(formData, 'testEventCode') || null;
    if (testEventCode && !TEST_CODE_PATTERN.test(testEventCode)) {
      return { error: t('رمز الاختبار غير صحيح. انسخه كما هو من أداة اختبار الأحداث، مثل TEST12345.') };
    }
  }

  const productIds = [...new Set(formData.getAll('product').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
  return {
    pixelId: parsed.pixelId,
    name: text(formData, 'name').slice(0, 60) || null,
    conversionLabel,
    testEventCode,
    countries: pickedCountries(formData),
    productIds,
  };
}

/** A pasted access token, or null when the field is empty. */
function parseToken(t: T, formData: FormData): { token: string | null } | { error: string } {
  const token = text(formData, 'accessToken').replace(/\s+/g, '');
  if (!token) return { token: null };
  return ACCESS_TOKEN_PATTERN.test(token) ? { token } : { error: t('رمز الوصول غير صحيح. انسخه كاملاً من إعدادات البكسل.') };
}

/** The same pixel twice would count every event twice. */
async function isTaken(platform: PixelPlatform, pixelId: string, exceptId?: number): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ id: pixels.id })
    .from(pixels)
    .where(and(eq(pixels.platform, platform), eq(pixels.pixelId, pixelId), exceptId ? ne(pixels.id, exceptId) : undefined))
    .limit(1);
  return rows.length > 0;
}

export async function createPixelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const platform = text(formData, 'platform');
  if (!isPlatform(platform)) return { error: t('اختر المنصة.') };
  const fields = parseFields(t, platform, formData);
  if ('error' in fields) return fields;
  const token = PLATFORMS[platform].server ? parseToken(t, formData) : { token: null };
  if ('error' in token) return token;
  if (await isTaken(platform, fields.pixelId)) return { error: t('هذا البكسل مضاف من قبل، عدّله من القائمة.') };

  const db = await getDb();
  await db.insert(pixels).values({ platform, ...fields, accessToken: token.token });
  revalidatePath('/admin/settings/pixels');
  return { success: t('تمت إضافة بكسل {short}، ويعمل الآن في صفحات المتجر.', { short: PLATFORMS[platform].short }) };
}

export async function updatePixelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  if (!Number.isSafeInteger(id) || id < 1) return { error: t('البكسل غير موجود.') };
  const db = await getDb();
  const [pixel] = await db.select().from(pixels).where(eq(pixels.id, id)).limit(1);
  if (!pixel) return { error: t('البكسل غير موجود.') };

  const fields = parseFields(t, pixel.platform, formData);
  if ('error' in fields) return fields;
  let accessToken = pixel.accessToken;
  if (PLATFORMS[pixel.platform].server) {
    // Empty field: keep the saved token, which is never shown again.
    const parsed = parseToken(t, formData);
    if ('error' in parsed) return parsed;
    if (parsed.token) accessToken = parsed.token;
    else if (formData.get('removeToken') === 'on') accessToken = null;
  }
  if (await isTaken(pixel.platform, fields.pixelId, id)) return { error: t('يوجد بكسل آخر بنفس المعرّف.') };

  // The last server result belonged to the old token or id.
  const reset = accessToken !== pixel.accessToken || fields.pixelId !== pixel.pixelId;
  await db
    .update(pixels)
    .set({
      ...fields,
      accessToken,
      active: formData.get('active') === 'on',
      ...(reset ? { serverSentAt: null, serverError: null } : {}),
    })
    .where(eq(pixels.id, id));
  revalidatePath('/admin/settings/pixels');
  revalidatePath(`/admin/settings/pixels/${id}`);
  return { success: t('تم حفظ البكسل.') };
}

export async function togglePixelAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  if (!Number.isSafeInteger(id) || id < 1) return;
  const db = await getDb();
  const [pixel] = await db.select({ active: pixels.active }).from(pixels).where(eq(pixels.id, id)).limit(1);
  if (pixel) await db.update(pixels).set({ active: !pixel.active }).where(eq(pixels.id, id));
  revalidatePath('/admin/settings/pixels');
}

export async function deletePixelAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  if (Number.isSafeInteger(id) && id > 0) {
    const db = await getDb();
    await db.delete(pixels).where(eq(pixels.id, id));
  }
  revalidatePath('/admin/settings/pixels');
  redirect('/admin/settings/pixels');
}
