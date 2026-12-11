import type { T } from '@/i18n/admin/translate';
import { hrefOf, linkParams } from '@/lib/analytics-links';
import { buildReport, REPORTS, sortRows, type ReportSlug } from '@/lib/report-tables';
import { dashboardChoices, getAnalytics, parseCompare, parseDateRange, parseFilter } from '@/lib/reports';

export type ReportSearch = {
  range?: string;
  from?: string;
  to?: string;
  compare?: string;
  country?: string;
  product?: string;
  sort?: string;
  dir?: string;
};

/** Numbers and table of a report for the choices of its link (shared by its page and its download). */
export async function loadReport(slug: ReportSlug, search: ReportSearch, t: T) {
  const info = REPORTS[slug];
  const range = parseDateRange(search);
  const compare = parseCompare(search.compare);
  const choices = await dashboardChoices(t.locale);
  const chosen = parseFilter(search, choices);
  const filter = { country: info.country ? chosen.country : null, productId: info.product ? chosen.productId : null };
  const data = await getAnalytics(range, filter, choices, { compare, locale: t.locale });
  const keep = linkParams(range, compare, filter);
  const table = buildReport(slug, { t, data, choices, analyticsHref: (extra) => hrefOf('/admin/analytics', { ...keep, ...extra }) });
  const sort = search.sort && table.columns.some((column) => column.key === search.sort) ? search.sort : null;
  const direction: 'asc' | 'desc' = search.dir === 'asc' ? 'asc' : 'desc';
  const rows = sortRows(table.rows, sort ?? table.defaultSort, sort ? direction : 'desc', t.locale);
  return { info, range, compare, choices, filter, data, keep, table, rows, sort, direction };
}
