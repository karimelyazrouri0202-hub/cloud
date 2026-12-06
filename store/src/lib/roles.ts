import type { AdminRole } from '@/db/schema';

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'المالك',
  manager: 'مدير',
  confirmer: 'موظف تأكيد',
};

/** Can manage products, markets, the blacklist and see profit. */
export const MANAGERS: AdminRole[] = ['owner', 'manager'];
export const ALL_ROLES: AdminRole[] = ['owner', 'manager', 'confirmer'];
