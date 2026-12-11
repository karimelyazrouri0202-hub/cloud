'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { defaultAdminLocale, type AdminLocale } from './config';
import { makeT, type Messages, type T } from './translate';

const TContext = createContext<T>(makeT(defaultAdminLocale, null));

/** Gives client components of the panel the language chosen on the server (see src/app/admin/layout.tsx). */
export function AdminI18nProvider({
  locale,
  messages,
  children,
}: {
  locale: AdminLocale;
  messages: Messages | null;
  children: ReactNode;
}) {
  const t = useMemo(() => makeT(locale, messages), [locale, messages]);
  return <TContext value={t}>{children}</TContext>;
}

/** The translate function of client components of the panel: `const t = useT()`. */
export const useT = (): T => useContext(TContext);
