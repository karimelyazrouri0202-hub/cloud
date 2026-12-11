'use server';

import { getT } from '@/i18n/admin/server';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { requireAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import { saveSetting } from '@/lib/settings';
import { GUARANTEE_MAX_DAYS, LOW_STOCK_MAX, PRODUCT_PAGE_KEY, type ProductPageSettings } from '@/lib/store-settings';
import { wholeNumber } from '../form-values';

export async function saveProductPageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const guaranteeDays = wholeNumber(formData.get('guaranteeDays'));
  if (guaranteeDays === null || guaranteeDays < 1 || guaranteeDays > GUARANTEE_MAX_DAYS) {
    return { error: t('مدة الضمان: اكتب عدد أيام من 1 إلى {GUARANTEE_MAX_DAYS}.', { GUARANTEE_MAX_DAYS }) };
  }
  const lowStock = wholeNumber(formData.get('lowStock'));
  if (lowStock === null || lowStock < 0 || lowStock > LOW_STOCK_MAX) {
    return { error: t('تنبيه المخزون: اكتب عدداً من 0 إلى {LOW_STOCK_MAX}.', { LOW_STOCK_MAX }) };
  }
  const value: ProductPageSettings = {
    guaranteeDays,
    lowStock,
    stickyBar: formData.get('stickyBar') === 'on',
    storeFaq: formData.get('storeFaq') === 'on',
    policies: formData.get('policies') === 'on',
  };
  await saveSetting(PRODUCT_PAGE_KEY, value);
  // The products list marks the low stocks with the same number.
  revalidatePath('/admin/products');
  return { success: t('تم الحفظ. التغييرات ظاهرة الآن في صفحات كل المنتجات.') };
}
