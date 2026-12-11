import type { CompareKey, DashboardFilter, DateRange } from './reports';

/** Query of a link; empty choices are left out. */
export function queryOf(params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  return search.toString();
}

export function hrefOf(path: string, params: Record<string, string | null | undefined>): string {
  const query = queryOf(params);
  return query ? `${path}?${query}` : path;
}

/** The choices of an analytics link, to keep them in the other links of the page. */
export function linkParams(range: DateRange, compare: CompareKey, filter: DashboardFilter): Record<string, string | null> {
  return {
    ...(range.key === 'custom' ? { from: range.from, to: range.to } : { range: range.key }),
    compare: compare === 'previous' ? null : compare,
    country: filter.country,
    product: filter.productId === null ? null : String(filter.productId),
  };
}
