import { defaultLocale, type Locale } from './config';
import { ar, type Messages } from './messages/ar';
import { en } from './messages/en';
import { fr } from './messages/fr';

export * from './config';
export * from './format';
export type { Messages };

const messages: Record<Locale, Messages> = { ar, en, fr };

/** Server-side only: returns the whole dictionary of one language. */
export function getMessages(locale: Locale): Messages {
  return messages[locale] ?? messages[defaultLocale];
}
