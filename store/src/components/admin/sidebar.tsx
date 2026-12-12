'use client';

import {
  ChartColumn,
  Eye,
  House,
  Inbox,
  LogOut,
  Menu,
  Search,
  Settings,
  Store,
  Tag,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { AdminRole } from '@/db/schema';
import { useT } from '@/i18n/admin/client';
import { ALL_ROLES, MANAGERS, ROLE_LABELS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { LanguageMenu } from './language-menu';
import { SETTINGS_PATH } from './settings-sections';
import { msg } from '@/i18n/admin/msg';

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: AdminRole[];
  /** 'new': number of new orders. */
  badge?: 'new';
  /** Pages of the section, shown under it while it is open. */
  children?: { href: string; label: string }[];
};

/** Sections of the panel, in the order of Shopify's menu. */
const NAV: NavItem[] = [
  { href: '/admin', label: msg('الرئيسية'), icon: House, roles: ALL_ROLES },
  { href: '/admin/orders', label: msg('الطلبات'), icon: Inbox, roles: ALL_ROLES, badge: 'new' },
  { href: '/admin/products', label: msg('المنتجات'), icon: Tag, roles: MANAGERS },
  { href: '/admin/customers', label: msg('العملاء'), icon: UserRound, roles: MANAGERS },
  {
    href: '/admin/analytics',
    label: msg('التحليلات'),
    icon: ChartColumn,
    roles: MANAGERS,
    children: [
      { href: '/admin/analytics/reports', label: msg('التقارير') },
      { href: '/admin/analytics/live', label: msg('العرض المباشر') },
    ],
  },
];

/** Where the products are sold, like Shopify's «Sales channels». */
const CHANNELS: NavItem[] = [{ href: '/admin/online-store', label: msg('المتجر الإلكتروني'), icon: Store, roles: MANAGERS }];

/** Last page opened outside the settings (sessionStorage): closing the settings goes back to it. */
export const BEFORE_SETTINGS_KEY = 'admin:before-settings';

const rowClass = (selected: boolean) =>
  cn(
    'group flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-sm font-medium transition',
    selected ? 'bg-white/[0.13] text-white' : 'text-neutral-300 hover:bg-white/[0.06] hover:text-white',
  );
const iconClass = (selected: boolean) =>
  cn('size-[18px] shrink-0', selected ? 'text-white' : 'text-neutral-400 group-hover:text-neutral-200');
/** A link of the narrow column (in the settings): its icon alone, its name in the tooltip. */
const COMPACT = 'relative size-10 justify-center px-0 py-0';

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
  const t = useT();
  const pathname = usePathname() ?? '';
  const [open, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string) => (href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  const canSettings = MANAGERS.includes(admin.role);
  // In the settings the menu keeps only its icons, so that the column of the settings fits beside it.
  const inSettings = canSettings && isActive(SETTINGS_PATH);

  useEffect(() => {
    if (!inSettings) sessionStorage.setItem(BEFORE_SETTINGS_KEY, `${pathname}${window.location.search}`);
  }, [inSettings, pathname]);

  // Ctrl K (⌘K on a Mac) goes to the search, as in Shopify.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!search.current?.offsetParent) setOpen(true);
        requestAnimationFrame(() => search.current?.focus());
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const searchBox = (
    <Form action="/admin/orders" role="search" className="relative px-3 pb-2">
      <Search className="pointer-events-none absolute start-5.5 top-1/2 size-4 -translate-y-[calc(50%+4px)] text-neutral-400" />
      <input
        ref={search}
        name="q"
        type="search"
        placeholder={t('بحث في الطلبات')}
        aria-label={t('بحث في الطلبات: رقم الطلب، الهاتف أو الاسم')}
        className="h-9 w-full rounded-lg border border-white/10 bg-white/[0.07] ps-8 pe-14 text-sm text-white placeholder:text-neutral-400 focus:border-white/30 focus:bg-white/10 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd
        aria-hidden
        className="pointer-events-none absolute end-5 top-1/2 -translate-y-[calc(50%+4px)] rounded border border-white/15 px-1.5 font-sans text-[11px] text-neutral-400"
      >
        <span dir="ltr">Ctrl K</span>
      </kbd>
    </Form>
  );

  const link = (item: NavItem, compact: boolean) => {
    const { href, icon: Icon, badge, children } = item;
    const label = t(item.label);
    const open = isActive(href);
    const childActive = children?.some((child) => isActive(child.href)) ?? false;
    const selected = open && !childActive;
    const count = badge === 'new' ? newOrders : 0;
    return (
      <li key={href}>
        <div className="relative">
          <Link
            href={href}
            title={compact ? (count > 0 ? t('{label}: {n} جديدة', { label, n: count }) : label) : undefined}
            aria-current={pathname === href ? 'page' : undefined}
            className={cn(rowClass(selected), compact && COMPACT, open && childActive && 'text-white')}
          >
            <Icon className={iconClass(selected || (open && childActive))} />
            <span className={compact ? 'sr-only' : 'flex-1 truncate'}>{label}</span>
            {count > 0 ? (
              compact ? (
                <span aria-hidden className="absolute end-1.5 top-1.5 size-2 rounded-full bg-white ring-2 ring-neutral-900" />
              ) : (
                <span className="rounded-md bg-white/[0.15] px-1.5 py-px text-xs font-semibold text-white tabular-nums">{count}</span>
              )
            ) : null}
          </Link>
          {href === '/admin/online-store' && !compact ? (
            <a
              href="/"
              target="_blank"
              rel="noopener"
              title={t('عرض المتجر')}
              aria-label={t('عرض المتجر')}
              className="absolute end-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-neutral-500 hover:bg-white/10 hover:text-white"
            >
              <Eye className="size-4" />
            </a>
          ) : null}
        </div>
        {children && open && !compact ? (
          <ul className="mt-0.5 space-y-0.5">
            {children.map((child) => (
              <li key={child.href}>
                <Link
                  href={child.href}
                  aria-current={isActive(child.href) ? 'page' : undefined}
                  className={cn(rowClass(isActive(child.href)), 'ps-[2.35rem] font-normal')}
                >
                  {t(child.label)}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </li>
    );
  };

  const nav = (compact: boolean) => {
    const items = NAV.filter((item) => item.roles.includes(admin.role));
    const channels = CHANNELS.filter((item) => item.roles.includes(admin.role));
    return (
      <nav aria-label={t('القائمة الرئيسية')} className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3', compact && 'items-center px-2')}>
        <ul className={cn('space-y-0.5', compact && 'flex flex-col items-center')}>{items.map((item) => link(item, compact))}</ul>
        {channels.length > 0 ? (
          <>
            {compact ? (
              <span className="my-3 h-px w-6 bg-white/10" aria-hidden />
            ) : (
              <p className="px-2.5 pt-5 pb-1.5 text-xs font-semibold text-neutral-500">{t('قنوات البيع')}</p>
            )}
            <ul className={cn('space-y-0.5', compact && 'flex flex-col items-center')}>{channels.map((item) => link(item, compact))}</ul>
          </>
        ) : null}
        {canSettings ? (
          <Link
            href={SETTINGS_PATH}
            title={compact ? t('الإعدادات') : undefined}
            aria-current={inSettings ? 'page' : undefined}
            className={cn(rowClass(inSettings), 'mt-auto', compact && COMPACT)}
          >
            <Settings className={iconClass(inSettings)} />
            <span className={compact ? 'sr-only' : 'flex-1'}>{t('الإعدادات')}</span>
            {failedDeliveries > 0 ? (
              compact ? (
                <span aria-hidden className="absolute end-1.5 top-1.5 size-2 rounded-full bg-rose-500 ring-2 ring-neutral-900" />
              ) : (
                <span
                  title={t('طلبات لم تصل إلى ربط الطلبات')}
                  className="rounded-md bg-rose-500 px-1.5 py-px text-xs font-semibold text-white tabular-nums"
                >
                  {failedDeliveries}
                </span>
              )
            ) : null}
          </Link>
        ) : null}
      </nav>
    );
  };

  const footer = (compact: boolean) => (
    <div className={cn('border-t border-white/10 p-2', compact && 'px-1.5')}>
      <div className={cn('flex items-center gap-0.5', compact && 'flex-col')}>
        <Link
          href="/admin/account"
          title={compact ? `${admin.name} · ${t('حسابي')}` : t('حسابي')}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.06]',
            isActive('/admin/account') && 'bg-white/[0.13]',
            compact && 'flex-none p-1',
          )}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm font-semibold text-white">
            {admin.name.charAt(0)}
          </span>
          {compact ? (
            <span className="sr-only">{admin.name}</span>
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{admin.name}</span>
              <span className="block truncate text-xs text-neutral-400">{t(ROLE_LABELS[admin.role])}</span>
            </span>
          )}
        </Link>
        <LanguageMenu tone="dark" compact up />
        <form action={logoutAction}>
          <button
            type="submit"
            title={t('تسجيل الخروج')}
            aria-label={t('تسجيل الخروج')}
            className="grid size-9 place-items-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-[18px] rtl:-scale-x-100" />
          </button>
        </form>
      </div>
    </div>
  );

  const brand = (compact: boolean) => (
    <Link href="/admin" title={compact ? storeName : undefined} className="flex min-w-0 items-center gap-2.5 font-semibold text-white">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-sm font-bold text-neutral-900">
        {storeName.charAt(0)}
      </span>
      <span className={compact ? 'sr-only' : 'truncate'}>{storeName}</span>
    </Link>
  );

  return (
    <>
      {/* Phones: a dark bar with the menu button */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 bg-neutral-900 px-4 lg:hidden">
        {brand(false)}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('القائمة')}
          aria-expanded={open}
          className="grid size-9 place-items-center rounded-lg text-neutral-300 hover:bg-white/10 hover:text-white"
        >
          <Menu className="size-5" />
        </button>
      </div>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-72 flex-col bg-neutral-900 shadow-xl">
            <div className="flex h-14 shrink-0 items-center justify-between gap-3 px-4">
              {brand(false)}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t('إغلاق')}
                className="grid size-9 place-items-center rounded-lg text-neutral-300 hover:bg-white/10 hover:text-white"
              >
                <X className="size-5" />
              </button>
            </div>
            {searchBox}
            {nav(false)}
            {footer(false)}
          </aside>
        </div>
      ) : null}

      {/* Computers: the dark menu of the frame. z-30: the language list of the narrow menu (in the settings) opens
          over the settings column instead of under it. */}
      <aside
        className={cn(
          'sticky top-0 z-30 hidden h-dvh shrink-0 flex-col bg-neutral-900 lg:flex',
          inSettings ? 'w-[4.25rem]' : 'w-60',
        )}
      >
        <div className={cn('flex h-14 shrink-0 items-center', inSettings ? 'justify-center' : 'px-4')}>{brand(inSettings)}</div>
        {inSettings ? null : searchBox}
        {nav(inSettings)}
        {footer(inSettings)}
      </aside>
    </>
  );
}
