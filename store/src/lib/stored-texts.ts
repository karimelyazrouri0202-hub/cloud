import { msg } from '@/i18n/admin/msg';

/**
 * Texts saved in Arabic in the database, whoever reads them later: notes of an order's history, why an order did
 * not reach a platform, why a number is blocked. The panel shows them in its own language by matching them with
 * these patterns (src/i18n/admin/stored.ts): a saved text with a variable part is made with fillStored() from one of
 * them, and a fixed one is marked with msg().
 */
export const STORED = {
  resent: msg('أعاد الزبون إرسال الطلب: {quantity} قطعة{details}'),
  bumpMissing: msg('اختار الزبون «أضف إلى طلبك» ({product}) لكنه لم يُضف لأنه لم يعد متاحاً. اسأله عنه عند تأكيد الطلب.'),
  upsell: msg('أضاف الزبون من صفحة الشكر: {product} بـ {price}'),
  edited: msg('تعديل: {changes}'),
  quantity: msg('الكمية{which}: {from} ← {to}'),
  options: msg('الخيارات{which}: {options}'),
  city: msg('المدينة: {city}'),
  autoBlocked: msg('تلقائي: {n} طلبات مرتجعة'),
  skuMissing: msg('أضف رمز SKU للمنتج «{products}» في صفحة المنتج، نفس الرمز الموجود في COD Services.'),
  dollars: msg('COD Services تعمل بالدولار، وهذا الطلب بعملة {currency}. أضفه بنفسك في COD Services، وغيّر عملة لبنان إلى USD للطلبات القادمة.'),
  timeout: msg('لم يصل أي رد خلال {seconds} ثانية.'),
  columns: msg('لم أجد أعمدة الطلبات في السطر الأول من الملف: {columns}. أعد أسماءها، أو أضف ورقة فارغة.'),
  columnsIn: msg('في ورقة «{tab}» من الملف لا توجد هذه الأعمدة: {columns}. اكتبها في السطر الأول بنفس الاسم، أو غيّر أعمدة الربط في المتجر.'),
  sheetError: msg('خطأ من جوجل شيت: {error}'),
  googleReply: msg('رد غير متوقع من جوجل ({status}).'),
  refused: msg('المنصة رفضت الطلب (HTTP {status}).'),
} as const;

/** The Arabic text to save, from one of the patterns: fillStored(STORED.timeout, { seconds: 15 }). */
export function fillStored(pattern: string, vars: Record<string, string | number>): string {
  return pattern.replace(/\{(\w+)\}/g, (all, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : all));
}
