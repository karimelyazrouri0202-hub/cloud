import { getT } from '@/i18n/admin/server';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { settingsFor } from '@/components/admin/settings-sections';
import { PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/auth';
import { failedDeliveries } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الإعدادات') };
}

/** The list of the settings, one card per section: the way in on phones, and a summary on computers. */
export default async function SettingsPage() {
  const t = await getT();
  const admin = await requireAdmin(MANAGERS);
  const failed = [...(await failedDeliveries()).values()].reduce((sum, n) => sum + n, 0);
  return (
    <>
      <PageHeader title={t('الإعدادات')} description={t('كل إعدادات متجرك في مكان واحد، وكل قسم في صفحته.')} />
      <div className="space-y-8">
        {settingsFor(admin.role).map((group, i) => (
          <section key={group.title} aria-labelledby={`settings-group-${i}`}>
            <h2 id={`settings-group-${i}`} className="mb-3 text-sm font-semibold text-zinc-500">
              {t(group.title)}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {group.sections.map(({ href, label, about, icon: Icon, badge }) => (
                <Link
                  key={href}
                  href={href}
                  className="group flex items-start gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-zinc-300 hover:shadow"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700 transition group-hover:bg-brand-50 group-hover:text-brand-700">
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-zinc-900">
                      {t(label)}
                      {badge === 'failed' && failed > 0 ? (
                        <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">{t('{failed} لم تصل', { failed })}</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-zinc-500">{t(about)}</span>
                  </span>
                  <ChevronLeft className="mt-3 size-4 shrink-0 text-zinc-400 transition group-hover:text-zinc-600 ltr:rotate-180 ltr:group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
