'use server';

import crypto from 'node:crypto';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/components/admin/action-form';
import { pickedCountries } from '@/components/admin/choice-list';
import { getDb } from '@/db';
import { integrations, type Integration } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { isKind, KINDS, parseIntegrationUrl } from '@/lib/integration-kinds';
import { checkIntegration, resendFailed } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';

const NOT_FOUND = { error: 'الربط غير موجود.' };

async function findIntegration(formData: FormData): Promise<Integration | null> {
  const id = Number(formData.get('id'));
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const db = await getDb();
  const [row] = await db.select().from(integrations).where(eq(integrations.id, id)).limit(1);
  return row ?? null;
}

function refresh(id: number) {
  revalidatePath('/admin/settings/integrations');
  revalidatePath(`/admin/settings/integrations/${id}`);
}

/** Starts a setup and opens its steps. A setup that was started and not finished is opened again. */
export async function createIntegrationAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const kind = formData.get('kind');
  if (!isKind(kind)) redirect('/admin/settings/integrations');
  const db = await getDb();
  let [row] = await db
    .select({ id: integrations.id })
    .from(integrations)
    .where(and(eq(integrations.kind, kind), isNull(integrations.url)))
    .limit(1);
  if (!row) {
    [row] = await db
      .insert(integrations)
      .values({ kind, secret: crypto.randomBytes(24).toString('base64url'), countries: KINDS[kind].countries })
      .returning({ id: integrations.id });
  }
  revalidatePath('/admin/settings/integrations');
  redirect(`/admin/settings/integrations/${row.id}`);
}

/** Saves the address. A sheet is saved only once its script answers. */
export async function connectIntegrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return NOT_FOUND;
  const parsed = parseIntegrationUrl(integration.kind, String(formData.get('url') ?? ''));
  if ('error' in parsed) return parsed;

  const db = await getDb();
  const [taken] = await db
    .select({ id: integrations.id })
    .from(integrations)
    .where(and(eq(integrations.url, parsed.url), ne(integrations.id, integration.id)))
    .limit(1);
  if (taken) return { error: 'هذا الرابط مستعمل في ربط آخر.' };

  let sheetUrl: string | null = null;
  if (KINDS[integration.kind].sheet) {
    const result = await checkIntegration({ ...integration, url: parsed.url });
    if (!result.ok) return { error: result.error };
    sheetUrl = result.sheetUrl;
  }
  await db.update(integrations).set({ url: parsed.url, sheetUrl }).where(eq(integrations.id, integration.id));
  refresh(integration.id);
  return { success: 'تم الربط. الطلبات الجديدة تصل تلقائياً.' };
}

export async function testIntegrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration?.url) return NOT_FOUND;
  const result = await checkIntegration(integration);
  if (!result.ok) return { error: result.error };
  if (!KINDS[integration.kind].sheet) return { success: 'وصل الطلب التجريبي إلى المنصة.' };
  const missing = result.missing.length ? ` هذه الأعمدة غير موجودة في الملف، فلا تُكتب: ${result.missing.join('، ')}.` : '';
  return { success: `الاتصال يعمل. الطلبات تُضاف في ورقة «${result.tab}».${missing}` };
}

export async function updateIntegrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return NOT_FOUND;
  const picked = pickedCountries(formData);
  const db = await getDb();
  await db
    .update(integrations)
    .set({
      name: String(formData.get('name') ?? '').trim().slice(0, 60) || null,
      sendOn: formData.get('sendOn') === 'confirmed' ? 'confirmed' : 'new',
      // COD Services never gets "every country": its call center would phone customers it cannot deliver to.
      countries: picked.length ? picked : KINDS[integration.kind].countries,
      active: formData.get('active') === 'on',
    })
    .where(eq(integrations.id, integration.id));
  refresh(integration.id);
  return { success: 'تم الحفظ.' };
}

export async function resendFailedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return NOT_FOUND;
  const { sent, error } = await resendFailed(integration.id);
  refresh(integration.id);
  if (error) return { error: sent ? `وصل ${sent}، والباقي لم يصل: ${error}` : error };
  return { success: `الطلبات التي وصلت الآن: ${sent}` };
}

export async function toggleIntegrationAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return;
  const db = await getDb();
  await db.update(integrations).set({ active: !integration.active }).where(eq(integrations.id, integration.id));
  refresh(integration.id);
}

export async function deleteIntegrationAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (integration) {
    const db = await getDb();
    await db.delete(integrations).where(eq(integrations.id, integration.id));
  }
  revalidatePath('/admin/settings/integrations');
  redirect('/admin/settings/integrations');
}
