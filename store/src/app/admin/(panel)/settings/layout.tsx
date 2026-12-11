import type { ReactNode } from 'react';
import { SettingsBack } from './settings-back';

/** Sections of «الإعدادات». Their column is in the sidebar (components/admin/sidebar.tsx), beside the first one. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsBack />
      {children}
    </>
  );
}
