import type { ReactNode } from 'react';
import { SettingsNav } from '@/components/admin/settings-nav';
import { requireAdmin } from '@/lib/auth';
import { failedDeliveries } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';
import { SettingsBack } from './settings-back';

/** Sections of «الإعدادات»: their column on computers, and the page of the open section beside it. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin(MANAGERS);
  const failed = [...(await failedDeliveries()).values()].reduce((sum, n) => sum + n, 0);
  return (
    <div className="lg:flex lg:min-h-full">
      <SettingsNav role={admin.role} failedDeliveries={failed} />
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
          <SettingsBack />
          {children}
        </div>
      </div>
    </div>
  );
}
