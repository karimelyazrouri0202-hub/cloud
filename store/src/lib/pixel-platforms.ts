import type { PixelPlatform } from '@/db/schema';
import { msg } from '@/i18n/admin/msg';

/** What the admin panel shows for each ad platform, and how its ids are checked. No server code: forms use it too. */
export const PLATFORMS: Record<
  PixelPlatform,
  {
    label: string;
    short: string;
    /** Badge colors (the platform's brand color). */
    badge: string;
    idLabel: string;
    idPlaceholder: string;
    idHint: string;
    idError: string;
    /** Meta and TikTok also accept the order from the server, with an access token. */
    server: boolean;
    tokenHint?: string;
  }
> = {
  meta: {
    label: msg('فيسبوك وإنستغرام (Meta)'),
    short: 'Meta',
    badge: 'bg-[#0866ff] text-white',
    idLabel: msg('معرّف البكسل (Pixel ID)'),
    idPlaceholder: '123456789012345',
    idHint: msg('في مدير الأحداث (Events Manager) ← مصادر البيانات ← اختر البكسل. رقم من 15 أو 16 خانة.'),
    idError: msg('معرّف بكسل فيسبوك أرقام فقط، 15 أو 16 رقماً عادةً.'),
    server: true,
    tokenHint: msg('مدير الأحداث ← البكسل ← الإعدادات ← واجهة API للتحويلات ← إنشاء رمز وصول (Generate access token).'),
  },
  tiktok: {
    label: msg('تيك توك (TikTok)'),
    short: 'TikTok',
    badge: 'bg-zinc-900 text-white',
    idLabel: msg('معرّف البكسل (Pixel ID)'),
    idPlaceholder: 'CABC123DEF456GHI789J',
    idHint: msg('في مدير الأحداث (Events Manager) لتيك توك ← أحداث الويب ← اختر البكسل.'),
    idError: msg('معرّف بكسل تيك توك حروف إنجليزية وأرقام فقط، مثل CABC123DEF456GHI789J.'),
    server: true,
    tokenHint: msg('مدير الأحداث ← البكسل ← الإعدادات ← Events API ← إنشاء رمز الوصول (Generate Access Token).'),
  },
  google: {
    label: msg('جوجل أدس ويوتيوب (Google)'),
    short: 'Google',
    badge: 'bg-white text-[#1a73e8] ring-1 ring-inset ring-zinc-200',
    idLabel: msg('معرّف علامة جوجل (Google tag)'),
    idPlaceholder: 'AW-123456789',
    idHint:
      msg('في جوجل أدس ← الأهداف ← التحويلات ← تحويل الشراء ← إعداد العلامة: يبدأ بـ AW-. إعلانات يوتيوب تُدار من جوجل أدس بنفس المعرّف. يقبل أيضاً معرّف Google Analytics (يبدأ بـ G-).'),
    idError: msg('معرّف جوجل يبدأ بـ AW- (جوجل أدس) أو G- (جوجل أناليتكس)، مثل AW-123456789.'),
    server: false,
  },
};

export function isPlatform(value: unknown): value is PixelPlatform {
  return typeof value === 'string' && Object.hasOwn(PLATFORMS, value);
}

/**
 * Checks and tidies a pasted id. For Google, the whole send_to value can be pasted
 * ("AW-123456789/AbC-D_efG"): the part after "/" is the purchase conversion label.
 */
export function parsePixelId(platform: PixelPlatform, raw: string): { pixelId: string; conversionLabel?: string } | null {
  const value = raw.trim().replace(/^['"]|['"]$/g, '').replace(/\s+/g, '');
  if (platform === 'meta') return /^\d{6,20}$/.test(value) ? { pixelId: value } : null;
  if (platform === 'tiktok') return /^[A-Za-z0-9]{8,32}$/.test(value) ? { pixelId: value } : null;
  const match = /^(AW|G|GT)-([A-Za-z0-9]{4,20})(?:\/([A-Za-z0-9_-]{4,64}))?$/i.exec(value);
  if (!match) return null;
  return { pixelId: `${match[1].toUpperCase()}-${match[2].toUpperCase()}`, conversionLabel: match[3] };
}

export const CONVERSION_LABEL_PATTERN = /^[A-Za-z0-9_-]{4,64}$/;
export const TEST_CODE_PATTERN = /^[A-Za-z0-9_-]{3,40}$/;
export const ACCESS_TOKEN_PATTERN = /^[\x21-\x7e]{20,1000}$/;

/** "…a1b2": the end of a saved access token, the only part ever shown again. */
export function tokenEnd(token: string | null): string | null {
  return token ? `…${token.slice(-4)}` : null;
}
