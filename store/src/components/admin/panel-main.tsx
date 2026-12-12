'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { SETTINGS_PATH } from './settings-sections';

/** The page area. The settings lay out their own column and page, the other pages share the same width. */
export function PanelMain({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const settings = pathname === SETTINGS_PATH || pathname.startsWith(`${SETTINGS_PATH}/`);
  return <main className={settings ? 'lg:min-h-full' : 'mx-auto max-w-7xl p-4 sm:p-6 lg:p-8'}>{children}</main>;
}
