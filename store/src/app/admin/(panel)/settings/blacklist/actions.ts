'use server';

import { getT } from '@/i18n/admin/server';
import { isIP } from 'node:net';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import { blacklist } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { normalizeAnyPhone } from '@/lib/phone';
import { MANAGERS } from '@/lib/roles';
import { getCheckoutSettings, saveSetting } from '@/lib/settings';
import { CHECKOUT_KEY, RETURNS_MAX } from '@/lib/store-settings';
import { wholeNumber } from '../form-values';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();

export async function addBlacklistAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const admin = await requireAdmin(MANAGERS);
  const phoneInput = text(formData, 'phone');
  const ip = text(formData, 'ip');
  const reason = text(formData, 'reason').slice(0, 200) || null;
  if (!phoneInput && !ip) return { error: t('اكتب رقم الهاتف أو عنوان IP') };

  let phone: string | null = null;
  if (phoneInput) {
    phone = normalizeAnyPhone(phoneInput, text(formData, 'country') || storeConfig.defaultCountry);
    if (!phone) return { error: t('رقم الهاتف غير صحيح. للأرقام الأجنبية اكتبه بالصيغة الدولية (+33…)') };
  }
  if (ip && !isIP(ip)) return { error: t('عنوان IP غير صحيح') };

  const db = await getDb();
  let added = 0;
  if (phone) {
    const rows = await db.insert(blacklist).values({ phone, reason, createdBy: admin.id }).onConflictDoNothing().returning();
    added += rows.length;
  }
  if (ip) {
    const rows = await db.insert(blacklist).values({ ip, reason, createdBy: admin.id }).onConflictDoNothing().returning();
    added += rows.length;
  }
  revalidatePath('/admin/settings/blacklist');
  return added ? { success: t('تمت الإضافة إلى القائمة السوداء') } : { error: t('موجود في القائمة السوداء من قبل') };
}

export async function removeBlacklistAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = Number(formData.get('id'));
  if (Number.isSafeInteger(id) && id > 0) {
    const db = await getDb();
    await db.delete(blacklist).where(eq(blacklist.id, id));
  }
  revalidatePath('/admin/settings/blacklist');
}

/** Number of returned (refused) parcels after which a phone number is blacklisted automatically. 0 = never. */
export async function saveAutoBlacklistAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const afterReturns = wholeNumber(formData.get('afterReturns'));
  if (afterReturns === null || afterReturns < 0 || afterReturns > RETURNS_MAX) {
    return { error: t('اكتب عدداً من 0 إلى {RETURNS_MAX}.', { RETURNS_MAX }) };
  }
  await saveSetting(CHECKOUT_KEY, { ...(await getCheckoutSettings()), afterReturns });
  revalidatePath('/admin/settings/blacklist');
  return {
    success: afterReturns === 0 ? t('تم الحفظ: لا يُحظر أي رقم تلقائياً.') : t('تم الحفظ: يُحظر الرقم تلقائياً بعد {afterReturns} طلبات مرتجعة.', { afterReturns }),
  };
}
