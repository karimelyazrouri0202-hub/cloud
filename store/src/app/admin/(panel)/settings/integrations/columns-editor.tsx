'use client';

import { ArrowDown, ArrowUp, FileSpreadsheet, Plus, RotateCcw, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { ActionForm } from '@/components/admin/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Alert, Button, Input, Select } from '@/components/ui';
import { useT } from '@/i18n/admin/client';
import {
  columnsFromSheet,
  FIELD_GROUPS,
  MAX_TEXT,
  MAX_TITLE,
  sameColumns,
  type SheetColumn,
  type SheetField,
  type SheetTab,
} from '@/lib/sheet-columns';
import { cn } from '@/lib/utils';
import { readSheetColumnsAction, saveSheetColumnsAction } from './actions';

type Row = SheetColumn & { key: number };
/** `saved`: the columns it was about; once other columns are saved it is not shown any more. */
type Notice = { tone: 'success' | 'warning' | 'error' | 'info'; text: string; saved: string };

let nextKey = 0;
const withKey = (column: SheetColumn): Row => ({ ...column, key: nextKey++ });
/** As the server saves them: without spaces around (else a saved name with a space would look unsaved). */
const toColumns = (rows: Row[]): SheetColumn[] =>
  rows.map((row) =>
    row.field === 'text'
      ? { title: row.title.trim(), field: row.field, text: (row.text ?? '').trim() }
      : { title: row.title.trim(), field: row.field },
  );
const fieldLabel = (field: SheetField) => FIELD_GROUPS.flatMap((group) => group.fields).find((f) => f.field === field)?.label;

/**
 * The columns of a Google Sheet link: the name of each column in row 1 of the file, and what the store writes in it.
 * "Read the columns from the file" fills the names of a platform's sheet as they are written there.
 */
export function ColumnsEditor({
  integrationId,
  connected,
  saved,
  defaults,
  samples,
  autoRead,
}: {
  integrationId: number;
  connected: boolean;
  /** The link's columns as saved (or the kind's). */
  saved: SheetColumn[];
  defaults: SheetColumn[];
  /** What each field writes for an order of the link, shown under each column. */
  samples: Record<SheetField, string>;
  /** Just connected to a sheet that has its own columns: read them at once. */
  autoRead: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const [rows, setRows] = useState<Row[]>(() => saved.map(withKey));
  const [tabs, setTabs] = useState<SheetTab[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [reading, startReading] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const columns = toColumns(rows);
  const dirty = !sameColumns(columns, saved);
  const savedKey = JSON.stringify(saved);

  const update = (key: number, change: Partial<SheetColumn>) =>
    setRows((list) => list.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const move = (index: number, by: -1 | 1) =>
    setRows((list) => {
      const next = [...list];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  const remove = (key: number) => setRows((list) => list.filter((row) => row.key !== key));
  /** A new column without a name takes the name of what it receives. */
  const choose = (row: Row, field: SheetField) => {
    const label = fieldLabel(field);
    const title = row.title.trim() || field === 'none' || field === 'text' || !label ? row.title : t(label);
    update(row.key, { field, title });
  };

  const takeTab = (tab: SheetTab) => {
    const result = columnsFromSheet(columns, tab.columns);
    setRows(result.columns.map(withKey));
    setTabs(null);
    const done = t('قرأت أعمدة ورقة «{tab}» ({n}). راجع ما يكتبه المتجر في كل عمود، ثم اضغط «حفظ الأعمدة».', {
      tab: tab.name,
      n: result.columns.length,
    });
    setNotice(
      result.unknown
        ? { tone: 'warning', text: `${done} ${t('الأعمدة الصفراء لم أعرفها: اختر ما يكتبه المتجر فيها، أو اتركها فارغة.')}`, saved: savedKey }
        : { tone: 'success', text: done, saved: savedKey },
    );
  };

  const read = () => {
    setNotice(null);
    setTabs(null);
    startReading(async () => {
      const result = await readSheetColumnsAction(integrationId);
      if (!result.tabs) {
        setNotice({ tone: 'error', text: result.error ?? t('حدث خطأ غير متوقع.'), saved: savedKey });
        return;
      }
      const filled = result.tabs.filter((tab) => tab.columns.length > 0);
      if (filled.length === 0) setNotice({ tone: 'info', text: t('الملف فارغ: احفظ الأعمدة، ويكتبها المتجر في السطر الأول.'), saved: savedKey });
      else if (filled.length === 1) takeTab(filled[0]);
      else setTabs(filled);
    });
  };

  useEffect(() => {
    if (!autoRead || started.current) return;
    started.current = true;
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    router.replace(pathname, { scroll: false });
    if (connected) read();
  });

  return (
    <div ref={box} className="@container scroll-mt-6">
      <ActionForm action={saveSheetColumnsAction}>
        <input type="hidden" name="id" value={integrationId} />
        <input type="hidden" name="columns" value={JSON.stringify(columns)} />
        <ol className="space-y-2">
          {rows.map((row, i) => {
            const empty = row.field === 'none';
            const example = row.field === 'text' ? row.text?.trim() : samples[row.field];
            return (
              <li key={row.key} className={cn('rounded-xl border p-3', empty ? 'border-amber-300 bg-amber-50/60' : 'border-zinc-200')}>
                <div className="flex items-start gap-2">
                  <div className="grid min-w-0 flex-1 gap-2 @lg:grid-cols-2">
                    <label className="block min-w-0">
                      <span className="mb-1 block text-xs font-medium text-zinc-600">{t('اسم العمود في الملف')}</span>
                      <Input
                        value={row.title}
                        dir="auto"
                        maxLength={MAX_TITLE}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(event) => update(row.key, { title: event.target.value })}
                      />
                    </label>
                    <label className="block min-w-0">
                      <span className="mb-1 block text-xs font-medium text-zinc-600">{t('ما يكتبه المتجر فيه')}</span>
                      <Select value={row.field} onChange={(event) => choose(row, event.target.value as SheetField)}>
                        {FIELD_GROUPS.map((group) => (
                          <optgroup key={group.label} label={t(group.label)}>
                            {group.fields.map((f) => (
                              <option key={f.field} value={f.field}>
                                {t(f.label)}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </Select>
                    </label>
                    {row.field === 'text' ? (
                      <label className="block min-w-0 @lg:col-span-2">
                        <span className="mb-1 block text-xs font-medium text-zinc-600">{t('النص الذي يُكتب في كل طلب')}</span>
                        <Input
                          value={row.text ?? ''}
                          dir="auto"
                          maxLength={MAX_TEXT}
                          onChange={(event) => update(row.key, { text: event.target.value })}
                        />
                      </label>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col pt-5">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-8 px-0"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                      aria-label={t('نقل للأعلى')}
                      title={t('نقل للأعلى')}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-8 px-0"
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, 1)}
                      aria-label={t('نقل للأسفل')}
                      title={t('نقل للأسفل')}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-8 px-0 text-rose-600 hover:bg-rose-50"
                      onClick={() => remove(row.key)}
                      aria-label={t('حذف العمود')}
                      title={t('حذف العمود')}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                </div>
                <p className="mt-2 text-xs text-zinc-500">
                  {empty ? (
                    t('يبقى فارغاً: تملؤه المنصة أو فريقك.')
                  ) : (
                    <>
                      {t('مثال:')}{' '}
                      <span dir="auto" className="font-medium text-zinc-800">
                        {example || t('فارغ في هذا الطلب')}
                      </span>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setRows((list) => [...list, withKey({ title: '', field: 'none' })])}>
            <Plus className="size-4" />
            {t('إضافة عمود')}
          </Button>
          <Button variant="outline" size="sm" onClick={read} disabled={!connected || reading}>
            <FileSpreadsheet className="size-4" />
            {reading ? t('جاري القراءة…') : t('قراءة الأعمدة من الملف')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setRows(defaults.map(withKey));
              setTabs(null);
              setNotice(null);
            }}
          >
            <RotateCcw className="size-4" />
            {t('الأعمدة الافتراضية')}
          </Button>
        </div>
        {!connected ? <p className="mt-2 text-xs text-zinc-500">{t('بعد الربط تستطيع قراءة أعمدة الملف.')}</p> : null}

        {tabs ? (
          <div className="mt-3 rounded-xl border border-zinc-200 p-3">
            <p className="text-sm font-medium text-zinc-800">{t('في الملف أكثر من ورقة. من أي ورقة أقرأ الأعمدة؟')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {tabs.map((tab) => (
                <Button key={tab.name} variant="outline" size="sm" onClick={() => takeTab(tab)}>
                  <span dir="auto">{tab.name}</span>
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        {notice?.saved === savedKey ? (
          <Alert tone={notice.tone} className="mt-3">
            {notice.text}
          </Alert>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <SubmitButton pendingText={t('جاري الحفظ…')}>{t('حفظ الأعمدة')}</SubmitButton>
          {dirty ? <span className="text-xs font-medium text-amber-700">{t('تغييرات غير محفوظة')}</span> : null}
        </div>
      </ActionForm>
    </div>
  );
}
