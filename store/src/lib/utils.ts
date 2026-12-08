import { storeConfig } from './config';

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

/** Human order number shown to customers and the team: id 1 → 1001. */
export function orderNumber(id: number): string {
  return String(1000 + id);
}

/** Accepted product image URLs: a path on this site (/media/12, /demo/watch.svg) or an https:// link. */
export const IMAGE_URL_PATTERN = /^(\/(?!\/)[\w\-./%]+|https:\/\/[^\s"'<>]+)$/;

/** Latin URL slug: "Smart Watch Pro" → "smart-watch-pro". */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Date and time in the store's time zone, whatever the server's own one. */
export function formatDateTime(date: Date, locale = 'ar'): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA-u-nu-latn' : locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: storeConfig.timeZone,
  }).format(date);
}

/** "منذ 5 دقائق" style relative time. */
export function timeAgo(date: Date, locale = 'ar'): string {
  const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : locale, { numeric: 'auto' });
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, 'minute');
}
