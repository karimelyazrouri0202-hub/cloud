import { count, eq } from 'drizzle-orm';
import type { ReactNode } from 'react';
import { Sidebar } from '@/components/admin/sidebar';
import { getDb } from '@/db';
import { orders } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { logoutAction } from '../actions';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(orders).where(eq(orders.status, 'new'));
  return (
    <div className="lg:flex">
      <Sidebar
        storeName={storeConfig.name.ar}
        admin={{ name: admin.name, role: admin.role }}
        newOrders={n}
        logoutAction={logoutAction}
      />
      <div className="min-w-0 flex-1">
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
