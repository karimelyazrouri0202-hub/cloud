'use client';

import { Ban, Cable, Earth, ExternalLink, LayoutDashboard, LogOut, Menu, Package, PanelsTopLeft, ShoppingCart, Target, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AdminRole } from '@/db/schema';
import { ALL_ROLES, MANAGERS, ROLE_LABELS } from '@/lib/roles';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/admin', label: 'لوحة التحكم', icon: LayoutDashboard, roles: MANAGERS },
  { href: '/admin/orders', label: 'الطلبات', icon: ShoppingCart, roles: ALL_ROLES, badge: 'new' },
  { href: '/admin/products', label: 'المنتجات', icon: Package, roles: MANAGERS },
  { href: '/admin/home', label: 'الصفحة الرئيسية', icon: PanelsTopLeft, roles: MANAGERS },
  { href: '/admin/markets', label: 'الأسواق والشحن', icon: Earth, roles: MANAGERS },
  { href: '/admin/integrations', label: 'ربط الطلبات', icon: Cable, roles: MANAGERS, badge: 'failed' },
  { href: '/admin/pixels', label: 'البكسل والتتبع', icon: Target, roles: MANAGERS },
  { href: '/admin/blacklist', label: 'القائمة السوداء', icon: Ban, roles: MANAGERS },
  { href: '/admin/team', label: 'الفريق', icon: Users, roles: ['owner'] as AdminRole[] },
];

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

  const isActive = (href: string) => (href === '/admin' ? pathname === href : pathname.startsWith(href));

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 p-3">
      {NAV.filter((item) => item.roles.includes(admin.role)).map(({ href, label, icon: Icon, badge }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
            isActive(href) ? 'bg-brand-50 text-brand-800' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
          )}
        >
          <Icon className="size-[18px]" />
          <span className="flex-1">{label}</span>
          {badge === 'new' && newOrders > 0 ? (
            <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">{newOrders}</span>
          ) : null}
          {badge === 'failed' && failedDeliveries > 0 ? (
            <span title="طلبات لم تصل" className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">
              {failedDeliveries}
            </span>
          ) : null}
        </Link>
      ))}
      <a
        href="/"
        target="_blank"
        className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
      >
        <ExternalLink className="size-[18px]" />
        عرض المتجر
      </a>
    </nav>
  );

  const footer = (
    <div className="border-t border-zinc-200 p-3">
      <div className="flex items-center gap-1 rounded-xl">
        <Link
          href="/admin/account"
          title="حسابي"
          className={cn(
            'flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-zinc-100',
            isActive('/admin/account') && 'bg-zinc-100',
          )}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-sm font-semibold text-zinc-700">
            {admin.name.charAt(0)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-zinc-900">{admin.name}</span>
            <span className="block text-xs text-zinc-500">{ROLE_LABELS[admin.role]}</span>
          </span>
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

  const brand = (
    <Link href="/admin" className="flex items-center gap-2.5 font-bold text-zinc-900">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-sm text-white">{storeName.charAt(0)}</span>
      {storeName}
    </Link>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-4 lg:hidden">
        {brand}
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
              {brand}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
                className="grid size-9 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100"
              >
                <X className="size-5" />
              </button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      ) : null}

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-zinc-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-zinc-200 px-5">{brand}</div>
        {nav}
        {footer}
      </aside>
    </>
  );
}
