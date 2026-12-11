'use client';

import { ExternalLink, LayoutDashboard, LogOut, Menu, Package, Settings, ShoppingCart, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AdminRole } from '@/db/schema';
import { ALL_ROLES, MANAGERS, ROLE_LABELS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { SETTINGS_PATH, settingsFor } from './settings-sections';

const NAV = [
  { href: '/admin', label: 'لوحة التحكم', icon: LayoutDashboard, roles: MANAGERS },
  { href: '/admin/orders', label: 'الطلبات', icon: ShoppingCart, roles: ALL_ROLES, badge: 'new' },
  { href: '/admin/products', label: 'المنتجات', icon: Package, roles: MANAGERS },
];

const linkClass = (active: boolean) =>
  cn(
    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
    active ? 'bg-brand-50 text-brand-800' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
  );
/** A link of the narrow column: its icon alone, its name in the tooltip. */
const COMPACT = 'relative size-11 justify-center px-0 py-0';

function Count({ n, tone, title }: { n: number; tone: 'brand' | 'rose'; title?: string }) {
  return (
    <span
      title={title}
      className={cn('rounded-full px-2 py-0.5 text-xs font-semibold text-white', tone === 'brand' ? 'bg-brand-600' : 'bg-rose-600')}
    >
      {n}
    </span>
  );
}

/** The count of a narrow column's link: a dot on its icon. */
function Dot({ tone }: { tone: 'brand' | 'rose' }) {
  return (
    <span
      aria-hidden
      className={cn('absolute end-1.5 top-1.5 size-2.5 rounded-full ring-2 ring-white', tone === 'brand' ? 'bg-brand-600' : 'bg-rose-600')}
    />
  );
}

export function Sidebar({
  storeName,
  admin,
  newOrders,
  failedDeliveries,
  logoutAction,
}: {
  storeName: string;
  admin: { name: string; role: AdminRole };
  newOrders: number;
  /** Orders that did not reach Google Sheets, COD Services or a webhook. */
  failedDeliveries: number;
  logoutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string) => (href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  const canSettings = MANAGERS.includes(admin.role);
  // In the settings the first column keeps only its icons, so that the column of the settings fits beside it.
  const inSettings = canSettings && isActive(SETTINGS_PATH);
  // Closing the settings goes back to the page that was open before them.
  const [back, setBack] = useState('/admin');
  if (!inSettings && back !== pathname) setBack(pathname);

  const nav = (compact: boolean) => (
    <nav aria-label="القائمة الرئيسية" className={cn('flex flex-1 flex-col gap-1 overflow-y-auto p-3', compact && 'items-center px-2')}>
      {NAV.filter((item) => item.roles.includes(admin.role)).map(({ href, label, icon: Icon, badge }) => {
        const count = badge === 'new' ? newOrders : 0;
        return (
          <Link
            key={href}
            href={href}
            title={compact ? (count > 0 ? `${label}: ${count} جديدة` : label) : undefined}
            aria-current={isActive(href) ? 'page' : undefined}
            className={cn(linkClass(isActive(href)), compact && COMPACT)}
          >
            <Icon className="size-[18px] shrink-0" />
            <span className={compact ? 'sr-only' : 'flex-1'}>{label}</span>
            {count > 0 ? compact ? <Dot tone="brand" /> : <Count n={count} tone="brand" /> : null}
          </Link>
        );
      })}
      <a
        href="/"
        target="_blank"
        title={compact ? 'عرض المتجر' : undefined}
        className={cn(linkClass(false), 'mt-2', compact && COMPACT)}
      >
        <ExternalLink className="size-[18px] shrink-0" />
        <span className={compact ? 'sr-only' : undefined}>عرض المتجر</span>
      </a>
      {canSettings ? (
        <Link
          href={SETTINGS_PATH}
          title={compact ? 'الإعدادات' : undefined}
          aria-current={inSettings ? 'page' : undefined}
          className={cn(linkClass(inSettings), 'mt-auto', compact && COMPACT)}
        >
          <Settings className="size-[18px] shrink-0" />
          <span className={compact ? 'sr-only' : 'flex-1'}>الإعدادات</span>
          {failedDeliveries > 0 ? (
            compact ? <Dot tone="rose" /> : <Count n={failedDeliveries} tone="rose" title="طلبات لم تصل إلى ربط الطلبات" />
          ) : null}
        </Link>
      ) : null}
    </nav>
  );

  const footer = (compact: boolean) => (
    <div className={cn('border-t border-zinc-200 p-3', compact && 'px-2')}>
      <div className={cn('flex items-center gap-1 rounded-xl', compact && 'flex-col')}>
        <Link
          href="/admin/account"
          title={compact ? `${admin.name} · حسابي` : 'حسابي'}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-zinc-100',
            isActive('/admin/account') && 'bg-zinc-100',
            compact && 'flex-none p-1',
          )}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-sm font-semibold text-zinc-700">
            {admin.name.charAt(0)}
          </span>
          {compact ? (
            <span className="sr-only">{admin.name}</span>
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-zinc-900">{admin.name}</span>
              <span className="block text-xs text-zinc-500">{ROLE_LABELS[admin.role]}</span>
            </span>
          )}
        </Link>
        <form action={logoutAction}>
          <button
            type="submit"
            title="تسجيل الخروج"
            className="grid size-9 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-rose-600"
          >
            <LogOut className="size-[18px]" />
          </button>
        </form>
      </div>
    </div>
  );

  const brand = (compact: boolean) => (
    <Link href="/admin" title={compact ? storeName : undefined} className="flex items-center gap-2.5 font-bold text-zinc-900">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm text-white">{storeName.charAt(0)}</span>
      <span className={compact ? 'sr-only' : undefined}>{storeName}</span>
    </Link>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-4 lg:hidden">
        {brand(false)}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="القائمة"
          className="grid size-9 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100"
        >
          <Menu className="size-5" />
        </button>
      </div>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-zinc-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-72 flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4">
              {brand(false)}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
                className="grid size-9 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100"
              >
                <X className="size-5" />
              </button>
            </div>
            {nav(false)}
            {footer(false)}
          </aside>
        </div>
      ) : null}

      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-zinc-200 bg-white lg:flex',
          inSettings ? 'w-[4.5rem]' : 'w-64',
        )}
      >
        <div className={cn('flex h-16 shrink-0 items-center border-b border-zinc-200', inSettings ? 'justify-center' : 'px-5')}>
          {brand(inSettings)}
        </div>
        {nav(inSettings)}
        {footer(inSettings)}
      </aside>

      {/* Desktop column of the settings: one link per section. On phones the settings home page lists them. */}
      {inSettings ? (
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-zinc-200 bg-zinc-50 lg:flex">
          <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 ps-5 pe-3">
            <Link href={SETTINGS_PATH} className="flex items-center gap-2 font-bold text-zinc-900">
              <Settings className="size-[18px] text-zinc-500" />
              الإعدادات
            </Link>
            <Link
              href={back}
              title="إغلاق الإعدادات"
              aria-label="إغلاق الإعدادات"
              className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900"
            >
              <X className="size-[18px]" />
            </Link>
          </div>
          <nav aria-label="أقسام الإعدادات" className="flex-1 space-y-5 overflow-y-auto p-3">
            {settingsFor(admin.role).map((group) => (
              <div key={group.title}>
                <p className="px-3 pb-1.5 text-xs font-semibold text-zinc-400">{group.title}</p>
                <div className="space-y-0.5">
                  {group.sections.map(({ href, label, icon: Icon, badge }) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={isActive(href) ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition',
                        isActive(href)
                          ? 'bg-white text-brand-800 shadow-sm ring-1 ring-zinc-200'
                          : 'text-zinc-600 hover:bg-white hover:text-zinc-900',
                      )}
                    >
                      <Icon className="size-4 shrink-0" />
                      <span className="flex-1 truncate">{label}</span>
                      {badge === 'failed' && failedDeliveries > 0 ? (
                        <Count n={failedDeliveries} tone="rose" title="طلبات لم تصل" />
                      ) : null}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </aside>
      ) : null}
    </>
  );
}
