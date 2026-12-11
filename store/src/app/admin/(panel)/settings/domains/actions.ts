'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { getT } from '@/i18n/admin/server';
import { requireAdmin } from '@/lib/auth';
import { checkDomain, cleanDomain, loadDomains, MAX_DOMAINS, showDomain, updateDomains } from '@/lib/domains';

const PAGE = '/admin/settings/domains';
/** Only the owner changes the domains: they decide where every visitor of the store goes. */
const OWNER = ['owner' as const];

const hostOf = (formData: FormData) => cleanDomain(String(formData.get('domain') ?? ''));

export async function addDomainAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(OWNER);
  const host = hostOf(formData);
  if (!host) return { error: t('اكتب دوميناً صحيحاً، مثلاً mystore.com أو www.mystore.com.') };
  const { domains } = await loadDomains();
  if (domains.some((d) => d.host === host)) return { error: t('هذا الدومين مضاف من قبل.') };
  if (domains.length >= MAX_DOMAINS) return { error: t('لا يمكن إضافة أكثر من {max} دومينات.', { max: MAX_DOMAINS }) };
  await updateDomains((list) => [
    ...list,
    { host, primary: false, status: 'pending', problem: null, seen: [], addedAt: new Date().toISOString(), checkedAt: null, connectedAt: null },
  ]);
  // First check at once: a domain whose records are ready connects now.
  const checked = await checkDomain(host);
  revalidatePath(PAGE);
  const domain = showDomain(host);
  return checked?.status === 'connected'
    ? { success: t('تم ربط {domain}: متجرك يفتح عليه الآن.', { domain }) }
    : { success: t('أضيف {domain}. اتبع خطوات الربط أسفله، ثم اضغط «تحقق الآن».', { domain }) };
}

export async function checkDomainAction(formData: FormData): Promise<void> {
  await requireAdmin(OWNER);
  const host = hostOf(formData);
  if (host && (await loadDomains()).domains.some((d) => d.host === host)) await checkDomain(host);
  revalidatePath(PAGE);
}

/** The primary domain receives the visitors of every other address: only a connected domain can be it. */
export async function makePrimaryAction(formData: FormData): Promise<void> {
  await requireAdmin(OWNER);
  const host = hostOf(formData);
  await updateDomains((list) => {
    if (!list.some((d) => d.host === host && d.status === 'connected')) return list;
    return list.map((d) => ({ ...d, primary: d.host === host }));
  });
  revalidatePath(PAGE);
}

export async function removeDomainAction(formData: FormData): Promise<void> {
  await requireAdmin(OWNER);
  const host = hostOf(formData);
  await updateDomains((list) => {
    const rest = list.filter((d) => d.host !== host);
    // The primary domain removed: another connected one takes its place, if there is one.
    if (!rest.some((d) => d.primary)) {
      const next = rest.find((d) => d.status === 'connected');
      if (next) next.primary = true;
    }
    return rest;
  });
  revalidatePath(PAGE);
}
