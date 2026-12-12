'use client';

import { Settings, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AdminRole } from '@/db/schema';
import { useT } from '@/i18n/admin/client';
import { cn } from '@/lib/utils';
import { SETTINGS_PATH, settingsFor } from './settings-sections';
import { BEFORE_SETTINGS_KEY } from './sidebar';

/** Column of «الإعدادات» on computers: one link per section. On phones the settings home page lists them. */
export function SettingsNav({ role, failedDeliveries }: { role: AdminRole; failedDeliveries: number }) {
  const t = useT();
  const pathname = usePathname() ?? '';
  // Closing the settings goes back to the page that was open before them.
  const [back, setBack] = useState('/admin');
  useEffect(() => setBack(sessionStorage.getItem(BEFORE_SETTINGS_KEY) || '/admin'), []);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <aside className="sticky top-0 hidden h-[calc(100dvh-1rem)] w-60 shrink-0 flex-col self-start rounded-s-xl border-e border-zinc-200 bg-white lg:flex">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-100 ps-5 pe-3">
        <Link href={SETTINGS_PATH} className="flex items-center gap-2 font-semibold text-zinc-900">
          <Settings className="size-[18px] text-zinc-500" />
          {t('الإعدادات')}
        </Link>
        <Link
          href={back}
          title={t('إغلاق الإعدادات')}
          aria-label={t('إغلاق الإعدادات')}
          className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
        >
          <X className="size-[18px]" />
        </Link>
      </div>
      <nav aria-label={t('أقسام الإعدادات')} className="flex-1 space-y-5 overflow-y-auto p-3">
        {settingsFor(role).map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1.5 text-xs font-semibold text-zinc-400">{t(group.title)}</p>
            <div className="space-y-0.5">
              {group.sections.map(({ href, label, icon: Icon, badge }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive(href) ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                    isActive(href) ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900',
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 leading-snug text-balance">{t(label)}</span>
                  {badge === 'failed' && failedDeliveries > 0 ? (
                    <span title={t('طلبات لم تصل')} className="rounded-md bg-rose-600 px-1.5 py-px text-xs font-semibold text-white">
                      {failedDeliveries}
                    </span>
                  ) : null}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
