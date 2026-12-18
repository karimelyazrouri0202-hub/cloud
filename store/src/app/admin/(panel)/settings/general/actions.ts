'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { LocalizedText } from '@/db/schema';
import { contentLocales } from '@/i18n/config';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { normalizeAnyPhone } from '@/lib/phone';
import { COLOR_PATTERN } from '@/lib/product-page';
import { MANAGERS } from '@/lib/roles';
import { saveSetting } from '@/lib/settings';
import { SOCIAL_NETWORKS, STORE_KEY, type StoreInfo } from '@/lib/store-settings';
import { IMAGE_URL_PATTERN } from '@/lib/utils';
import { getT } from '@/i18n/admin/server';
import { msg } from '@/i18n/admin/msg';

/** Translations of a text: known languages only, without the empty ones. */
const translated = (max: number) =>
  z.record(z.string(), z.string().max(max)).transform((raw) => {
    const out: LocalizedText = {};
    for (const locale of contentLocales) {
      const value = raw[locale]?.trim();
      if (value) out[locale] = value;
    }
    return out;
  });
const link = z.string().trim().max(300);
const schema = z.object({
  name: translated(60),
  logo: z.string().trim().max(2000),
  logoOnly: z.boolean(),
  logoCentered: z.boolean(),
  color: z.string().trim().max(7),
  about: translated(300),
  whatsapp: z.string().trim().max(30),
  phone: z.string().trim().max(30),
  email: z.string().trim().max(120),
  social: z.object({ facebook: link, instagram: link, tiktok: link, youtube: link }),
});

const NETWORK_NAMES = { facebook: msg('فيسبوك'), instagram: msg('إنستغرام'), tiktok: msg('تيك توك'), youtube: msg('يوتيوب') } as const;

export type SaveStoreResult = { ok: true; store: StoreInfo } | { ok: false; error: string };

/** Saves the store details: customers see them at their next page. */
export async function saveStoreInfoAction(json: string): Promise<SaveStoreResult> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: t('تعذرت قراءة المعلومات. أعد تحميل الصفحة وحاول مرة أخرى.') };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: t('نص طويل جداً أو معلومة غير صحيحة.') };
  const data = parsed.data;

  if (Object.keys(data.name).length === 0) return { ok: false, error: t('اكتب اسم المتجر.') };
  if (data.logo && !IMAGE_URL_PATTERN.test(data.logo)) return { ok: false, error: t('رابط الشعار يجب أن يبدأ بـ https://') };
  if (data.color && !COLOR_PATTERN.test(data.color)) return { ok: false, error: t('اختر لوناً من الألوان، أو اكتبه بهذا الشكل: #2563eb') };
  // Numbers are kept in international format; a local one is read as a number of the store's country.
  const phones = { whatsapp: '', phone: '' };
  for (const key of ['whatsapp', 'phone'] as const) {
    if (!data[key]) continue;
    const e164 = normalizeAnyPhone(data[key], storeConfig.defaultCountry);
    if (!e164) {
      return {
        ok: false,
        error:
          key === 'whatsapp'
            ? t('رقم واتساب غير صحيح. اكتبه مع رمز الدولة، مثل +212612345678')
            : t('رقم الهاتف غير صحيح. اكتبه مع رمز الدولة، مثل +212612345678'),
      };
    }
    phones[key] = e164;
  }
  if (data.email && !z.email().safeParse(data.email).success) return { ok: false, error: t('البريد الإلكتروني غير صحيح.') };
  for (const network of SOCIAL_NETWORKS) {
    const url = data.social[network];
    if (url && !/^https:\/\/[^\s"'<>]+$/.test(url)) return { ok: false, error: t('رابط {network} يجب أن يبدأ بـ https://', { network: t(NETWORK_NAMES[network]) }) };
  }

  const store: StoreInfo = { ...data, ...phones, color: data.color.toLowerCase(), logoOnly: data.logo ? data.logoOnly : false };
  await saveSetting(STORE_KEY, store);
  // The store's name at the top of the admin panel's column.
  revalidatePath('/admin', 'layout');
  return { ok: true, store };
}
