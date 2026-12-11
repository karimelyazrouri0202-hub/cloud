import { Badge } from '@/components/ui';
import type { OrderStatus } from '@/db/schema';
import { getT } from '@/i18n/admin/server';
import { STATUS_META } from '@/lib/status';
import { cn } from '@/lib/utils';

/** The status of an order, in the panel's language (server pages only). */
export async function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = await getT();
  const meta = STATUS_META[status];
  return (
    <Badge className={cn(meta.className, className)}>
      <span className={cn('size-1.5 rounded-full', meta.dot)} aria-hidden />
      {t(meta.label)}
    </Badge>
  );
}
