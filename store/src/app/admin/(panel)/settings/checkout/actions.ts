'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { requireAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import { getCheckoutSettings, saveSetting } from '@/lib/settings';
import { CHECKOUT_KEY, DUPLICATE_MAX_HOURS, type CheckoutSettings } from '@/lib/store-settings';
import { wholeNumber } from '../form-values';
import { getT } from '@/i18n/admin/server';

export async function saveCheckoutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const cityInput = formData.get('cityInput');
  if (cityInput !== 'typed' && cityInput !== 'list') return { error: t('اختر كيف يكتب الزبون مدينته.') };
  const duplicateHours = wholeNumber(formData.get('duplicateHours'));
  if (duplicateHours === null || duplicateHours < 0 || duplicateHours > DUPLICATE_MAX_HOURS) {
    return { error: t('مدة الطلب المكرر: اكتب عدد ساعات من 0 إلى {DUPLICATE_MAX_HOURS}.', { DUPLICATE_MAX_HOURS }) };
  }
  // The automatic blacklist is set in its own page («القائمة السوداء»): kept as it is.
  const value: CheckoutSettings = { ...(await getCheckoutSettings()), cityInput, notes: formData.get('notes') === 'on', duplicateHours };
  await saveSetting(CHECKOUT_KEY, value);
  // The countries' pages show how the city is given.
  revalidatePath('/admin/settings/markets', 'layout');
  return { success: t('تم الحفظ. استمارة الطلب تعمل بهذه الإعدادات الآن.') };
}
