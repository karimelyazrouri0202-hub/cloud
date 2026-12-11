import { ChevronLeft, FileChartColumn } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getT } from '@/i18n/admin/server';
import { hrefOf, linkParams } from '@/lib/analytics-links';
import { requireAdmin } from '@/lib/auth';
import { REPORT_GROUPS, REPORTS, type ReportSlug } from '@/lib/report-tables';
import { parseCompare, parseDateRange } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('التقارير') };
}

type Search = { range?: string; from?: string; to?: string; compare?: string; country?: string; product?: string };

/** The list of reports, by subject, as Shopify's «Rapports». */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin(MANAGERS);
  const t = await getT();
  const params = await searchParams;
  // The choices of the analytics stay when a report is opened.
  const keep = {
    ...linkParams(parseDateRange(params), parseCompare(params.compare), { country: null, productId: null }),
    country: params.country,
    product: params.product,
  };
  const slugs = Object.keys(REPORTS) as ReportSlug[];

  return (
    <div className="mx-auto max-w-5xl">
      <nav aria-label={t('مسار الصفحة')} className="mb-1 text-sm">
        <Link href={hrefOf('/admin/analytics', keep)} className="text-zinc-500 hover:text-zinc-900">
          {t('التحليلات')}
        </Link>
      </nav>
      <h1 className="mb-1 flex items-center gap-2 text-xl font-bold tracking-tight text-zinc-900">
        <FileChartColumn className="size-5 text-zinc-500" aria-hidden />
        {t('التقارير')}
      </h1>
      <p className="mb-6 text-sm text-zinc-500">{t('كل تقرير جدول يمكنك ترتيبه وتحميله، بالفترة والدولة والمنتج الذي تختاره.')}</p>

      <div className="space-y-6">
        {(Object.keys(REPORT_GROUPS) as (keyof typeof REPORT_GROUPS)[]).map((group) => (
          <section key={group} aria-labelledby={`group-${group}`}>
            <h2 id={`group-${group}`} className="mb-2 text-sm font-semibold text-zinc-900">
              {t(REPORT_GROUPS[group])}
            </h2>
            <ul className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]">
              {slugs
                .filter((slug) => REPORTS[slug].group === group)
                .map((slug, i) => (
                  <li key={slug} className={i > 0 ? 'border-t border-zinc-100' : undefined}>
                    <Link
                      href={hrefOf(`/admin/analytics/reports/${slug}`, keep)}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-zinc-900">{t(REPORTS[slug].title)}</span>
                        <span className="block text-xs text-zinc-500">{t(REPORTS[slug].description)}</span>
                      </span>
                      <ChevronLeft className="size-4 shrink-0 text-zinc-400 ltr:rotate-180" aria-hidden />
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))}
        <section aria-labelledby="group-customers">
          <h2 id="group-customers" className="mb-2 text-sm font-semibold text-zinc-900">
            {t('العملاء')}
          </h2>
          <Link
            href="/admin/customers"
            className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-[0_1px_0_rgb(0_0_0/0.04)] hover:bg-zinc-50"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-zinc-900">{t('العملاء')}</span>
              <span className="block text-xs text-zinc-500">{t('كل زبون: طلباته، وما سُلِّم منها وما رجع، وما دفعه، وآخر طلب.')}</span>
            </span>
            <ChevronLeft className="size-4 shrink-0 text-zinc-400 ltr:rotate-180" aria-hidden />
          </Link>
        </section>
      </div>
    </div>
  );
}
