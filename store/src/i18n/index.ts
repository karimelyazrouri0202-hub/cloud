import { baseLocale, defaultLocale, isContentLocale, isDialect, type Dialect, type Locale } from './config';
import { am } from './messages/am';
import { ar, type Messages } from './messages/ar';
import { bn } from './messages/bn';
import { dialectMessages, type DeepPartial } from './messages/dialects';
import { en } from './messages/en';
import { es } from './messages/es';
import { fa } from './messages/fa';
import { fr } from './messages/fr';
import { ha } from './messages/ha';
import { hi } from './messages/hi';
import { id } from './messages/id';
import { it as italian } from './messages/it';
import { ms } from './messages/ms';
import { pt } from './messages/pt';
import { ru } from './messages/ru';
import { sw } from './messages/sw';
import { th } from './messages/th';
import { tr as turkish } from './messages/tr';
import { ur } from './messages/ur';
import { vi } from './messages/vi';
import { zh } from './messages/zh';

export * from './config';
export * from './format';
export type { Messages };

const messages: Record<Locale, Messages> = {
  ar,
  en,
  fr,
  es,
  pt,
  sw,
  ha,
  am,
  tr: turkish,
  fa,
  ur,
  hi,
  bn,
  id,
  ms,
  th,
  vi,
  zh,
  ru,
  it: italian,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copies `base` with the texts of `override` on top (objects merged key by key, arrays replaced). */
function merge<T>(base: T, override: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(override)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? merge(out[key], value) : value;
  }
  return out as T;
}

const dialectCache = new Map<Dialect, Messages>();

/**
 * Server-side only: the whole dictionary of a language ('fr') or of an Arabic dialect ('ar-MA'),
 * the dialect written over standard Arabic. Unknown codes fall back to the default language.
 */
export function getMessages(code: string): Messages {
  if (isDialect(code)) {
    const cached = dialectCache.get(code);
    if (cached) return cached;
    const merged = merge<Messages>(ar, dialectMessages[code]);
    dialectCache.set(code, merged);
    return merged;
  }
  return isContentLocale(code) ? messages[baseLocale(code)] : messages[defaultLocale];
}
