import { Mail, Phone } from 'lucide-react';
import Link from 'next/link';
import { WhatsAppIcon } from '@/components/icons';
import { SOCIAL_NAMES, SocialIcon } from '@/components/social-icons';
import type { Locale, Messages } from '@/i18n';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { SOCIAL_NETWORKS, type SocialNetwork } from '@/lib/store-settings';
import { StoreLogo, type StoreBrand } from './header';

/** What the footer shows of the store («الإعدادات» → «معلومات المتجر»). Empty contact details are left out. */
export type FooterStore = StoreBrand & {
  about: string;
  whatsapp: string;
  phone: string;
  email: string;
  social: Record<SocialNetwork, string>;
};

export function Footer({ locale, t, store }: { locale: Locale; t: Messages; store: FooterStore }) {
  const policies = ['shipping', 'returns', 'privacy'] as const;
  const social = SOCIAL_NETWORKS.filter((network) => store.social[network]);
  const hasContact = Boolean(store.whatsapp || store.phone || store.email);
  return (
    <footer id="contact" className="mt-20 border-t border-zinc-200 bg-zinc-50">
      <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-3">
          <StoreLogo store={store} />
          <p className="max-w-sm text-sm leading-relaxed text-zinc-600">{store.about}</p>
          {social.length > 0 ? (
            <ul className="flex flex-wrap gap-2 pt-1">
              {social.map((network) => (
                <li key={network}>
                  <a
                    href={store.social[network]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={SOCIAL_NAMES[network]}
                    title={SOCIAL_NAMES[network]}
                    className="grid size-9 place-items-center rounded-full bg-white text-zinc-600 ring-1 ring-zinc-200 transition hover:text-brand-700 hover:ring-brand-300"
                  >
                    <SocialIcon network={network} className="size-[18px]" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold text-zinc-900">{t.footer.help}</h3>
          <ul className="space-y-2 text-sm text-zinc-600">
            {policies.map((p) => (
              <li key={p}>
                <Link href={`/${locale}/policies/${p}`} className="hover:text-zinc-900">
                  {t.policies[p].title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {hasContact ? (
          <div>
            <h3 className="mb-3 text-sm font-semibold text-zinc-900">{t.footer.contact}</h3>
            <ul className="space-y-2.5 text-sm text-zinc-600">
              {store.whatsapp ? (
                <li>
                  <a
                    href={whatsappUrl(store.whatsapp)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    <WhatsAppIcon className="size-4" />
                    <span dir="ltr">{formatPhone(store.whatsapp)}</span>
                  </a>
                </li>
              ) : null}
              {store.phone ? (
                <li>
                  <a href={`tel:${store.phone}`} className="inline-flex items-center gap-2 hover:text-zinc-900">
                    <Phone className="size-4" />
                    <span dir="ltr">{formatPhone(store.phone)}</span>
                  </a>
                </li>
              ) : null}
              {store.email ? (
                <li>
                  <a href={`mailto:${store.email}`} className="inline-flex items-center gap-2 hover:text-zinc-900">
                    <Mail className="size-4" />
                    {store.email}
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="border-t border-zinc-200 py-5 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} {store.name} — {t.footer.rights}
      </div>
    </footer>
  );
}
