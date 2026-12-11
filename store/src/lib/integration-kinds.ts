import type { IntegrationKind, SendTrigger } from '@/db/schema';
import { msg } from '@/i18n/admin/msg';

/** What the admin panel shows for each kind of integration, and how addresses are checked. No server code: forms use it too. */
export const KINDS: Record<
  IntegrationKind,
  {
    label: string;
    short: string;
    /** Badge colors. */
    badge: string;
    description: string;
    /** Orders travel through a script inside a Google Sheet. */
    sheet: boolean;
    /** Countries of a new integration (empty = all). */
    countries: string[];
  }
> = {
  sheet: {
    label: msg('جوجل شيت'),
    short: 'Google Sheets',
    badge: 'bg-[#0b8043] text-white',
    description: msg('كل طلب جديد يُضاف كسطر في ملف جوجل شيت: ملفك أنت، أو ملف منصة توصيل بأعمدتها.'),
    sheet: true,
    countries: [],
  },
  codservices: {
    label: 'COD Services',
    short: 'COD Services',
    badge: 'bg-indigo-700 text-white',
    description: msg('طلبات لبنان تصل إلى COD Services عبر ملف جوجل شيت، وفريقهم يتصل بالزبون ويوصل الطلب.'),
    sheet: true,
    countries: ['LB'],
  },
  webhook: {
    label: msg('منصة أخرى (Webhook)'),
    short: 'Webhook',
    badge: 'bg-zinc-800 text-white',
    description: msg('يُرسل كل طلب إلى رابط تعطيه لك المنصة، مثل Zapier أو Make أو نظام شركة توصيل.'),
    sheet: false,
    countries: [],
  },
};

export const TRIGGER_LABELS: Record<SendTrigger, string> = {
  new: msg('فور وصول الطلب'),
  confirmed: msg('بعد تأكيد الطلب في المتجر'),
};

export function isKind(value: unknown): value is IntegrationKind {
  return typeof value === 'string' && Object.hasOwn(KINDS, value);
}

/**
 * COD Services separates products with ";" and quantities with "*", so a SKU cannot contain them (nor spaces).
 * Spreadsheets would read a first "=", "+", "-" or "@" as a formula.
 */
export const SKU_PATTERN = /^[^\s*;=+\-@][^\s*;]{0,59}$/u;

/** Web app addresses of Apps Script: personal accounts, and Google Workspace accounts (with their domain). */
const SCRIPT_URL = /^https:\/\/script\.google\.com\/(?:macros|a\/(?:macros\/)?[\w.-]+(?:\/macros)?)\/s\/[\w-]{20,}\/exec$/;

/** On a development machine, orders can be sent to a local test server. */
const isLocalTest = (url: URL) => process.env.NODE_ENV !== 'production' && url.protocol === 'http:' && url.hostname === 'localhost';

/**
 * Checks a pasted address. Returns the address to save, or what is wrong with it.
 * Webhooks must use https and a public host name: the server never posts orders to its own network.
 */
export function parseIntegrationUrl(kind: IntegrationKind, raw: string): { url: string } | { error: string } {
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { error: msg('الرابط غير صحيح. انسخه كاملاً، ويبدأ بـ https://') };
  }
  if (isLocalTest(url)) return { url: url.href };

  if (KINDS[kind].sheet) {
    // "/u/1/" is in the address bar of people signed in to several Google accounts.
    const clean = `${url.origin}${url.pathname}`.replace(/\/u\/\d+\//, '/').replace(/\/$/, '');
    if (SCRIPT_URL.test(clean)) return { url: clean };
    if (url.hostname === 'docs.google.com') {
      return { error: msg('هذا رابط الملف نفسه. المطلوب رابط تطبيق الويب الذي يظهر بعد النشر (Deploy)، وينتهي بـ /exec') };
    }
    return { error: msg('انسخ رابط تطبيق الويب (Web app URL) كاملاً: يبدأ بـ https://script.google.com وينتهي بـ /exec') };
  }

  if (url.protocol !== 'https:') return { error: msg('الرابط يجب أن يبدأ بـ https://') };
  if (url.username || url.password) return { error: msg('الرابط لا يجب أن يحتوي على اسم مستخدم أو كلمة مرور.') };
  // "name.tld" only: no IP addresses, localhost or names of the internal network.
  if (!/\.[a-z][a-z0-9-]*$/i.test(url.hostname) || /\.(local|localhost|internal|lan|home|corp)$/i.test(url.hostname)) {
    return { error: msg('اكتب رابطاً عاماً على الإنترنت، مثل https://hooks.zapier.com/…') };
  }
  if (value.length > 1000) return { error: msg('الرابط طويل جداً.') };
  return { url: url.href };
}
