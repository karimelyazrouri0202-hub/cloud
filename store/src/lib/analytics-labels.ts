import type { Device } from '@/db/schema';
import { msg } from '@/i18n/admin/msg';

/* Names shown in the analytics. They are Arabic keys of the panel's translations: show them with t(). */

/** Places visitors come from (`source` of a visit or an order). Others are shown as their website. */
export const SOURCE_NAMES: Record<string, string> = {
  direct: msg('مباشر'),
  facebook: msg('فيسبوك'),
  instagram: msg('إنستغرام'),
  tiktok: msg('تيك توك'),
  snapchat: msg('سناب شات'),
  google: msg('جوجل'),
  youtube: msg('يوتيوب'),
  whatsapp: msg('واتساب'),
  x: msg('X (تويتر)'),
  bing: 'Bing',
  pinterest: 'Pinterest',
  unknown: msg('غير معروف'),
  other: msg('أخرى'),
};

export const DEVICE_NAMES: Record<Device, string> = { mobile: msg('هاتف'), desktop: msg('كمبيوتر'), tablet: msg('لوحي') };

/**
 * Colours of the devices, from the checked chart palette (slots 1–3, in this order): a device keeps its colour on
 * every chart, whatever its rank.
 */
export const DEVICE_COLORS: Record<Device, string> = { mobile: '#257de0', desktop: '#f47230', tablet: '#00b894' };

/** The product of a landing page (/p/smart-watch), or null for other pages. */
export const slugOfPage = (page: string) => /^\/p\/([^/?#]+)/.exec(page)?.[1] ?? null;
