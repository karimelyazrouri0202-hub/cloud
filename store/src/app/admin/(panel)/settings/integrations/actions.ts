'use server';

import crypto from 'node:crypto';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ActionState } from '@/components/admin/action-form';
import { pickedCountries } from '@/components/admin/choice-list';
import { getDb } from '@/db';
import { integrations, type Integration } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { isKind, KINDS, parseIntegrationUrl } from '@/lib/integration-kinds';
import { checkIntegration, columnsProblem, readSheetTabs, resendFailed } from '@/lib/integrations';
import {
  columnKey,
  defaultColumns,
  isAnchor,
  MAX_COLUMNS,
  MAX_TEXT,
  MAX_TITLE,
  sameColumns,
  SHEET_FIELDS,
  type SheetColumn,
  type SheetTab,
} from '@/lib/sheet-columns';
import { MANAGERS } from '@/lib/roles';
import { pullCourierStatuses } from '@/lib/status-sync';
import { listOf } from '@/i18n/admin/format';
import { msg } from '@/i18n/admin/msg';
import { getT } from '@/i18n/admin/server';
import { storedText } from '@/i18n/admin/stored';

const NOT_FOUND = msg('الربط غير موجود.');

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
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return { error: t(NOT_FOUND) };
  const parsed = parseIntegrationUrl(integration.kind, String(formData.get('url') ?? ''));
  if ('error' in parsed) return { error: t(parsed.error) };

  const db = await getDb();
  const [taken] = await db
    .select({ id: integrations.id })
    .from(integrations)
    .where(and(eq(integrations.url, parsed.url), ne(integrations.id, integration.id)))
    .limit(1);
  if (taken) return { error: t('هذا الرابط مستعمل في ربط آخر.') };

  let sheetUrl: string | null = null;
  let otherColumns = false;
  if (KINDS[integration.kind].sheet) {
    const candidate = { ...integration, url: parsed.url };
    // A platform's sheet, with its own columns: the link is saved, and the admin matches the columns next.
    // Without this, the script would start the store's columns in an empty tab of that file.
    const file = await readSheetTabs(candidate);
    // Old code in the file: fine with the kind's own columns, but columns set in the store need the new code.
    if (!file.ok && (!file.oldCode || candidate.columns)) return { error: storedText(t, file.error) };
    if (file.ok && columnsProblem(candidate, file.tabs)) {
      otherColumns = true;
      sheetUrl = file.sheetUrl;
    } else {
      const result = await checkIntegration(candidate);
      if (!result.ok && !result.tabs) return { error: storedText(t, result.error) };
      otherColumns = !result.ok;
      sheetUrl = result.sheetUrl ?? null;
    }
  }
  await db.update(integrations).set({ url: parsed.url, sheetUrl }).where(eq(integrations.id, integration.id));
  refresh(integration.id);
  if (otherColumns) redirect(`/admin/settings/integrations/${integration.id}?columns=read`);
  return { success: t('تم الربط. الطلبات الجديدة تصل تلقائياً.') };
}

const columnsSchema = z
  .array(
    z.object({
      title: z.string().max(MAX_TITLE * 2),
      field: z.enum(SHEET_FIELDS),
      text: z.string().max(MAX_TEXT * 2).optional(),
    }),
  )
  .max(MAX_COLUMNS);

/**
 * Saves a sheet link's columns. Once the link is connected they are saved only if its file has them all, so that
 * a name written differently never stops the orders.
 */
export async function saveSheetColumnsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration || !KINDS[integration.kind].sheet) return { error: t(NOT_FOUND) };
  let raw: unknown = null;
  try {
    raw = JSON.parse(String(formData.get('columns') ?? ''));
  } catch {
    // Checked below.
  }
  const parsed = columnsSchema.safeParse(raw);
  if (!parsed.success) return { error: t('الأعمدة غير صحيحة. حدّث الصفحة وأعد المحاولة.') };

  const columns: SheetColumn[] = [];
  const seen = new Set<string>();
  for (const [i, column] of parsed.data.entries()) {
    const title = column.title.trim().slice(0, MAX_TITLE);
    if (!title) return { error: t('اكتب اسم العمود رقم {n}.', { n: i + 1 }) };
    if (seen.has(columnKey(title))) return { error: t('العمود «{title}» مكتوب مرتين.', { title }) };
    seen.add(columnKey(title));
    if (column.field !== 'text') {
      columns.push({ title, field: column.field });
      continue;
    }
    const text = (column.text ?? '').trim().slice(0, MAX_TEXT);
    if (!text) return { error: t('اكتب النص الثابت للعمود «{title}».', { title }) };
    columns.push({ title, field: 'text', text });
  }
  if (!columns.some(isAnchor)) {
    return { error: t('أضف عموداً يُملأ في كل طلب، مثل رقم الطلب أو الهاتف: به يجد المتجر آخر طلب في الملف.') };
  }
  // The kind's own columns are kept as they always were (see sheetLayout in lib/integrations.ts).
  const saved = sameColumns(columns, defaultColumns(integration.kind)) ? null : columns;

  let success = t('تم الحفظ. تُكتب هذه الأعمدة في الملف عند الربط.');
  let sheetUrl = integration.sheetUrl;
  if (integration.url) {
    const candidate = { ...integration, columns: saved };
    const file = await readSheetTabs(candidate);
    // Old code cannot show the file's tabs, and would start these columns in an empty tab: it is updated first.
    if (!file.ok && file.oldCode && saved) return { error: `${t('لم تُحفظ الأعمدة.')} ${storedText(t, file.error)}` };
    const problem = file.ok ? columnsProblem(candidate, file.tabs) : null;
    if (problem) return { error: `${t('لم تُحفظ الأعمدة.')} ${storedText(t, problem)}` };
    const result = await checkIntegration(candidate);
    if (!result.ok) return { error: `${t('لم تُحفظ الأعمدة.')} ${storedText(t, result.error)}` };
    sheetUrl = result.sheetUrl ?? sheetUrl;
    success = t('تم الحفظ. الطلبات تُكتب في ورقة «{tab}» تحت هذه الأعمدة.', { tab: result.tab ?? '' });
    if (result.missing.length) {
      success += ` ${t('هذه الأعمدة غير موجودة في الملف، فلا تُكتب: {columns}.', { columns: listOf(t.locale, result.missing) })}`;
    }
  }
  const db = await getDb();
  await db.update(integrations).set({ columns: saved, sheetUrl }).where(eq(integrations.id, integration.id));
  refresh(integration.id);
  return { success };
}

/** The tabs of a connected sheet and the names of their columns, for the columns editor. */
export async function readSheetColumnsAction(id: number): Promise<{ tabs?: SheetTab[]; error?: string }> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  if (!Number.isSafeInteger(id) || id < 1) return { error: t(NOT_FOUND) };
  const db = await getDb();
  const [integration] = await db.select().from(integrations).where(eq(integrations.id, id)).limit(1);
  if (!integration?.url || !KINDS[integration.kind].sheet) return { error: t(NOT_FOUND) };
  const result = await readSheetTabs(integration);
  if (!result.ok) return { error: storedText(t, result.error) };
  return { tabs: result.tabs };
}

export async function testIntegrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration?.url) return { error: t(NOT_FOUND) };
  const result = await checkIntegration(integration);
  if (!result.ok) return { error: storedText(t, result.error) };
  if (!KINDS[integration.kind].sheet) return { success: t('وصل الطلب التجريبي إلى المنصة.') };
  const works = t('الاتصال يعمل. الطلبات تُضاف في ورقة «{tab}».', { tab: result.tab ?? '' });
  if (!result.missing.length) return { success: works };
  return { success: `${works} ${t('هذه الأعمدة غير موجودة في الملف، فلا تُكتب: {columns}.', { columns: listOf(t.locale, result.missing) })}` };
}

export async function updateIntegrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return { error: t(NOT_FOUND) };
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
  return { success: t('تم الحفظ.') };
}

/**
 * Saves where the store asks what the delivery company did, and asks once straight away so the admin sees it work.
 * An empty address switches the asking off; the statuses already written stay.
 */
export async function saveStatusUrlAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return { error: t(NOT_FOUND) };
  const url = String(formData.get('statusUrl') ?? '').trim();
  if (url && !/^https:\/\/[^\s]+$/.test(url)) return { error: t('اكتب رابطاً يبدأ بـ https://') };
  const db = await getDb();
  // A new address starts from the beginning of the company's history, so nothing already known is missed.
  const fresh = url !== (integration.statusUrl ?? '');
  await db
    .update(integrations)
    .set({ statusUrl: url || null, ...(fresh ? { statusSince: null, statusLast: null } : {}) })
    .where(eq(integrations.id, integration.id));
  if (!url) {
    refresh(integration.id);
    return { success: t('توقّف جلب الحالات. حالات الطلبات تبقى كما هي.') };
  }
  await pullCourierStatuses(integration.id);
  const [after] = await db.select({ last: integrations.statusLast }).from(integrations).where(eq(integrations.id, integration.id)).limit(1);
  refresh(integration.id);
  if (after?.last?.error) return { error: t('لم يرد الرابط: {error}', { error: after.last.error }) };
  return { success: t('تم. حالات وصلت: {read}، طلبات تغيّرت: {changed}.', { read: after?.last?.read ?? 0, changed: after?.last?.changed ?? 0 }) };
}

/** The admin's "ask now" button: the same question the every-minute task asks. */
export async function pullStatusesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration?.statusUrl) return { error: t(NOT_FOUND) };
  await pullCourierStatuses(integration.id);
  const db = await getDb();
  const [after] = await db.select({ last: integrations.statusLast }).from(integrations).where(eq(integrations.id, integration.id)).limit(1);
  refresh(integration.id);
  if (after?.last?.error) return { error: t('لم يرد الرابط: {error}', { error: after.last.error }) };
  return { success: t('تم. حالات وصلت: {read}، طلبات تغيّرت: {changed}.', { read: after?.last?.read ?? 0, changed: after?.last?.changed ?? 0 }) };
}

export async function resendFailedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const integration = await findIntegration(formData);
  if (!integration) return { error: t(NOT_FOUND) };
  const { sent, error } = await resendFailed(integration.id);
  refresh(integration.id);
  if (error) return { error: sent ? t('وصل {sent}، والباقي لم يصل: {error}', { sent, error: storedText(t, error) }) : storedText(t, error) };
  return { success: t('الطلبات التي وصلت الآن: {sent}', { sent }) };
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
