import type { AdminRole } from '@/db/schema';
import { msg } from '@/i18n/admin/msg';

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: msg('المالك'),
  manager: msg('مدير'),
  confirmer: msg('موظف تأكيد'),
};

/** Can manage products, markets, the blacklist and see profit. */
export const MANAGERS: AdminRole[] = ['owner', 'manager'];
export const ALL_ROLES: AdminRole[] = ['owner', 'manager', 'confirmer'];
