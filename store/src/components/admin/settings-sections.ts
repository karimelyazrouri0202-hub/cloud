import { Ban, Bell, Cable, ClipboardList, Earth, Globe, ShoppingBag, Store, Target, Users, type LucideIcon } from 'lucide-react';
import type { AdminRole } from '@/db/schema';
import { MANAGERS } from '@/lib/roles';
import { msg } from '@/i18n/admin/msg';

export const SETTINGS_PATH = '/admin/settings';

export type SettingsSection = {
  href: string;
  label: string;
  /** One line under the name in the settings home page. */
  about: string;
  icon: LucideIcon;
  roles: AdminRole[];
  /** 'failed': number of orders that did not reach Google Sheets, COD Services or a webhook. */
  badge?: 'failed';
};

/** Sections of «الإعدادات», each one its own page: listed in the settings column and in the settings home page. */
export const SETTINGS_GROUPS: { title: string; sections: SettingsSection[] }[] = [
  {
    title: msg('المتجر'),
    sections: [
      {
        href: `${SETTINGS_PATH}/general`,
        label: msg('معلومات المتجر'),
        about: msg('الاسم والشعار واللون وأرقام التواصل وحسابات التواصل الاجتماعي'),
        icon: Store,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/product-page`,
        label: msg('صفحة المنتج'),
        about: msg('الضمان وتنبيه المخزون وزر الطلب الثابت والأسئلة الجاهزة في كل المنتجات'),
        icon: ShoppingBag,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/checkout`,
        label: msg('استمارة الطلب'),
        about: msg('المدينة والملاحظات والحماية من الطلبات المكررة'),
        icon: ClipboardList,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/domains`,
        label: msg('الدومين'),
        about: msg('اربط دومين متجرك (mystore.com) واختر الدومين الرئيسي'),
        icon: Globe,
        roles: ['owner'],
      },
    ],
  },
  {
    title: msg('البيع والتوصيل'),
    sections: [
      {
        href: `${SETTINGS_PATH}/markets`,
        label: msg('الأسواق والشحن'),
        about: msg('الدول والعملات وأسعار الصرف والمدن ورسوم التوصيل'),
        icon: Earth,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/integrations`,
        label: msg('ربط الطلبات'),
        about: msg('إرسال الطلبات إلى Google Sheets وCOD Services وWebhook'),
        icon: Cable,
        roles: MANAGERS,
        badge: 'failed',
      },
      {
        href: `${SETTINGS_PATH}/notifications`,
        label: msg('إشعارات تيليجرام'),
        about: msg('رسالة في هاتفك مع كل طلب جديد'),
        icon: Bell,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/pixels`,
        label: msg('البكسل والتتبع'),
        about: msg('بكسل Meta وTikTok وGoogle لكل دولة'),
        icon: Target,
        roles: MANAGERS,
      },
    ],
  },
  {
    title: msg('الحماية والفريق'),
    sections: [
      {
        href: `${SETTINGS_PATH}/blacklist`,
        label: msg('القائمة السوداء'),
        about: msg('أرقام وعناوين تُرفض طلباتها، والحظر التلقائي بعد المرتجعات'),
        icon: Ban,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/team`,
        label: msg('الفريق'),
        about: msg('حسابات فريقك ودور كل واحد'),
        icon: Users,
        roles: ['owner'],
      },
    ],
  },
];

/** The groups with only the sections this role may open. */
export function settingsFor(role: AdminRole) {
  return SETTINGS_GROUPS.map((group) => ({ ...group, sections: group.sections.filter((s) => s.roles.includes(role)) })).filter(
    (group) => group.sections.length > 0,
  );
}
