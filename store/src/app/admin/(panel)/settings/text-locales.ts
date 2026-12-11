import type { ContentLocale, Market } from '@/db/schema';
import { TAB_ORDER } from '../online-store/labels';

/** Language tabs of translated texts: Arabic, English and French, those of the active countries, and any already written in. */
export function textLocales(markets: Market[], saved: unknown): ContentLocale[] {
  const used = new Set<string>(['ar', 'en', 'fr']);
  for (const market of markets) {
    used.add(market.language);
    if (market.dialect) used.add(market.dialect);
  }
  JSON.stringify(saved, (key: string, value: unknown) => {
    if (typeof value === 'string' && value.trim() && (TAB_ORDER as string[]).includes(key)) used.add(key);
    return value;
  });
  return TAB_ORDER.filter((code) => used.has(code));
}
