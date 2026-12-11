import { cookies } from 'next/headers';
import { cache } from 'react';
import { getCurrentAdmin } from '@/lib/auth';
import { ADMIN_LOCALE_COOKIE, defaultAdminLocale, isAdminLocale, type AdminLocale } from './config';
import { messagesFor } from './messages';
import { makeT, type T } from './translate';

/** Language of the panel for this request: the signed-in member's, else the one chosen on this browser. */
export const getAdminLocale = cache(async (): Promise<AdminLocale> => {
  const admin = await getCurrentAdmin();
  if (admin && isAdminLocale(admin.locale)) return admin.locale;
  const chosen = (await cookies()).get(ADMIN_LOCALE_COOKIE)?.value;
  return isAdminLocale(chosen) ? chosen : defaultAdminLocale;
});

/** The translate function of server components, server actions and route handlers of the panel. */
export const getT = cache(async (): Promise<T> => {
  const locale = await getAdminLocale();
  return makeT(locale, messagesFor(locale));
});
