import { count, eq } from 'drizzle-orm';
import type { ReactNode } from 'react';
import { PanelMain } from '@/components/admin/panel-main';
import { Sidebar } from '@/components/admin/sidebar';
import { getDb } from '@/db';
import { orders } from '@/db/schema';
import { getAdminLocale } from '@/i18n/admin/server';
import { tr } from '@/i18n/format';
import { requireAdmin } from '@/lib/auth';
import { failedDeliveries, scheduleDeliveryRetries } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';
import { getStoreInfo } from '@/lib/settings';
import { logoutAction } from '../actions';

/**
 * The frame of the panel, as in Shopify: a dark menu, and the page in a light panel beside it. On computers the
 * panel scrolls by itself, so the menu and the frame stay in place.
 */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  scheduleDeliveryRetries();
  const db = await getDb();
  const [[{ n }], failed, store, locale] = await Promise.all([
    db.select({ n: count() }).from(orders).where(eq(orders.status, 'new')),
    MANAGERS.includes(admin.role) ? failedDeliveries() : new Map<number, number>(),
    getStoreInfo(),
    getAdminLocale(),
  ]);
  return (
    <div className="min-h-dvh bg-neutral-900 lg:flex">
      <Sidebar
        storeName={tr(store.name, locale)}
        admin={{ name: admin.name, role: admin.role }}
        newOrders={n}
        failedDeliveries={[...failed.values()].reduce((sum, count) => sum + count, 0)}
        logoutAction={logoutAction}
      />
      <div className="min-w-0 flex-1 lg:py-2 lg:pe-2">
        <div
          id="admin-scroll"
          // relative: hidden texts for screen readers (sr-only, absolute) stay inside this scroll box, or the whole page scrolls.
          className="relative min-h-[calc(100dvh-3.5rem)] bg-zinc-50 lg:h-[calc(100dvh-1rem)] lg:min-h-0 lg:overflow-y-auto lg:rounded-xl"
        >
          <PanelMain>{children}</PanelMain>
        </div>
      </div>
    </div>
  );
}
