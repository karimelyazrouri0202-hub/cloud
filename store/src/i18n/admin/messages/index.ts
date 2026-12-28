import type { AdminLocale } from '../config';
import type { Messages } from '../translate';
import common from './common';
import home from './home';
import orders from './orders';
import analytics from './analytics';
import products from './products';
import onlineStore from './online-store';
import settings from './settings';
import markets from './markets';
import integrations from './integrations';
import pixels from './pixels';
import domains from './domains';
import notifications from './notifications';
import type { Entries } from './types';

/**
 * Every text of the panel with its translations. The parts are only files of manageable size: a text may be used
 * anywhere. Check with `npm run i18n:check` that every Arabic text of the panel has its three translations.
 */
export const ADMIN_MESSAGES: Entries = { ...common, ...home, ...orders, ...analytics, ...products, ...onlineStore, ...settings, ...markets, ...integrations, ...pixels, ...domains, ...notifications };

const COLUMN = { fr: 0, en: 1, es: 2 } as const;
const cache = new Map<AdminLocale, Messages>();

/** The translations of one language (none for Arabic, the language the panel is written in). */
export function messagesFor(locale: AdminLocale): Messages | null {
  if (locale === 'ar') return null;
  let messages = cache.get(locale);
  if (!messages) {
    const column = COLUMN[locale];
    messages = Object.fromEntries(
      Object.entries(ADMIN_MESSAGES)
        .map(([text, entry]) => [text, entry[column]] as const)
        .filter(([, translated]) => translated),
    );
    cache.set(locale, messages);
  }
  return messages;
}
