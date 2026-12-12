'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SETTINGS_PATH } from '@/components/admin/settings-sections';
import { useT } from '@/i18n/admin/client';

/**
 * On phones, a link back to the list of the settings above each section. Computers have the settings column, and the
 * pages inside a section (a country, a pixel…) have their own link back to it.
 */
export function SettingsBack() {
  const t = useT();
  const pathname = usePathname() ?? '';
  if (!/^\/admin\/settings\/[^/]+$/.test(pathname)) return null;
  return (
    <Link href={SETTINGS_PATH} className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 lg:hidden">
      <ArrowRight className="size-4 ltr:rotate-180" />
      {t('الإعدادات')}
    </Link>
  );
}
