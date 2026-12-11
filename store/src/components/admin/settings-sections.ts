import { Ban, Cable, ClipboardList, Earth, PanelsTopLeft, ShoppingBag, Store, Target, Users, type LucideIcon } from 'lucide-react';
import type { AdminRole } from '@/db/schema';
import { MANAGERS } from '@/lib/roles';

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
    title: 'المتجر',
    sections: [
      {
        href: `${SETTINGS_PATH}/general`,
        label: 'معلومات المتجر',
        about: 'الاسم والشعار واللون وأرقام التواصل وحسابات التواصل الاجتماعي',
        icon: Store,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/home`,
        label: 'الصفحة الرئيسية',
        about: 'الشريط العلوي وأقسام الصفحة الرئيسية، مع معاينة مباشرة',
        icon: PanelsTopLeft,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/product-page`,
        label: 'صفحة المنتج',
        about: 'الضمان وتنبيه المخزون وزر الطلب الثابت والأسئلة الجاهزة في كل المنتجات',
        icon: ShoppingBag,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/checkout`,
        label: 'استمارة الطلب',
        about: 'المدينة والملاحظات والحماية من الطلبات المكررة',
        icon: ClipboardList,
        roles: MANAGERS,
      },
    ],
  },
  {
    title: 'البيع والتوصيل',
    sections: [
      {
        href: `${SETTINGS_PATH}/markets`,
        label: 'الأسواق والشحن',
        about: 'الدول والعملات وأسعار الصرف والمدن ورسوم التوصيل',
        icon: Earth,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/integrations`,
        label: 'ربط الطلبات',
        about: 'إرسال الطلبات إلى Google Sheets وCOD Services وWebhook',
        icon: Cable,
        roles: MANAGERS,
        badge: 'failed',
      },
      {
        href: `${SETTINGS_PATH}/pixels`,
        label: 'البكسل والتتبع',
        about: 'بكسل Meta وTikTok وGoogle لكل دولة',
        icon: Target,
        roles: MANAGERS,
      },
    ],
  },
  {
    title: 'الحماية والفريق',
    sections: [
      {
        href: `${SETTINGS_PATH}/blacklist`,
        label: 'القائمة السوداء',
        about: 'أرقام وعناوين تُرفض طلباتها، والحظر التلقائي بعد المرتجعات',
        icon: Ban,
        roles: MANAGERS,
      },
      {
        href: `${SETTINGS_PATH}/team`,
        label: 'الفريق',
        about: 'حسابات فريقك ودور كل واحد',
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
