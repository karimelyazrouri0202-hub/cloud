import { storeConfig } from './config';

/* Days of the store: reports and the visit counter count in the store's time zone, not the server's. */

/** Milliseconds to add to a UTC time to get the store's local clock time. */
export function tzOffsetMs(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: storeConfig.timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The store's local day of a time, e.g. 2026-12-10. */
export const dayKey = (date: Date) => new Date(date.getTime() + tzOffsetMs(date)).toISOString().slice(0, 10);

/** The store's local hour of a time (0–23). */
export const localHour = (date: Date) => new Date(date.getTime() + tzOffsetMs(date)).getUTCHours();

export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // A day of the calendar: «2026-02-30» is read as 2 March, so it is refused.
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** The day `days` after (or before, when negative) a day. */
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);

/** Number of days from `from` to `to` (0 for the same day). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000);

/** The instant the store's local day starts (midnight in the store's time zone). */
export function startOfDay(day: string): Date {
  const asUtc = Date.parse(`${day}T00:00:00Z`);
  let start = asUtc - tzOffsetMs(new Date(asUtc));
  // A day when the clock changes: the offset at midnight itself is the right one.
  start = asUtc - tzOffsetMs(new Date(start));
  return new Date(start);
}
