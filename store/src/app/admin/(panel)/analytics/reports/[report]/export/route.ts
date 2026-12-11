import type { NextRequest } from 'next/server';
import { getT } from '@/i18n/admin/server';
import { requireAdmin } from '@/lib/auth';
import { fromMinor } from '@/lib/money';
import { isReportSlug, type ReportColumn, type ReportRow } from '@/lib/report-tables';
import { MANAGERS } from '@/lib/roles';
import { loadReport } from '../../load-report';

/** Neutralizes spreadsheet formulas in texts (numbers stay numbers, also below zero) and quotes the value for CSV. */
function cell(value: string | number | null | undefined): string {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** A report as a CSV file (opens correctly in Excel, Arabic included): amounts in major units, rates in %. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  await requireAdmin(MANAGERS);
  const { report } = await params;
  if (!isReportSlug(report)) return new Response('Not found', { status: 404 });
  const t = await getT();
  const { table, rows, data, range } = await loadReport(report, Object.fromEntries(request.nextUrl.searchParams), t);
  // Rows with their own currency (countries) get a currency column.
  const ownCurrency = rows.some((row) => row.currency);
  const header = table.columns.map((column) =>
    column.kind === 'money' && !ownCurrency
      ? `${column.label} (${data.currency})`
      : column.kind === 'rate' || column.kind === 'smallRate'
        ? `${column.label} (%)`
        : column.label,
  );
  if (ownCurrency) header.push(t('العملة'));
  const line = (row: ReportRow) => {
    const values = table.columns.map((column: ReportColumn) => {
      const value = row.cells[column.key];
      if (value === null || value === undefined) return '';
      if (typeof value !== 'number') return value;
      if (column.kind === 'money') return fromMinor(value, row.currency ?? data.currency);
      if (column.kind === 'rate' || column.kind === 'smallRate') return Math.round(value * 10000) / 100;
      return value;
    });
    if (ownCurrency) values.push(row.currency ?? data.currency);
    return values.map(cell).join(',');
  };
  const lines = [header.map(cell).join(','), ...rows.map(line)];
  if (table.total) lines.push(line(table.total));
  const csv = `﻿${lines.join('\r\n')}`;
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${report}-${range.from}-${range.to}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
