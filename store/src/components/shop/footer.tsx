import { Mail, Phone } from 'lucide-react';
import Link from 'next/link';
import { WhatsAppIcon } from '@/components/icons';
import type { Locale, Messages } from '@/i18n';
import { tr } from '@/i18n/format';
import { storeConfig } from '@/lib/config';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { StoreLogo } from './header';

export function Footer({ locale, t }: { locale: Locale; t: Messages }) {
  const { contact } = storeConfig;
  const policies = ['shipping', 'returns', 'privacy'] as const;
  return (
    <footer id="contact" className="mt-20 border-t border-zinc-200 bg-zinc-50">
      <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-3">
          <StoreLogo locale={locale} />
          <p className="max-w-sm text-sm leading-relaxed text-zinc-600">{t.footer.about}</p>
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
        <div>
          <h3 className="mb-3 text-sm font-semibold text-zinc-900">{t.footer.contact}</h3>
          <ul className="space-y-2.5 text-sm text-zinc-600">
            <li>
              <a
                href={whatsappUrl(contact.whatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-medium text-emerald-700 hover:text-emerald-800"
              >
                <WhatsAppIcon className="size-4" />
                <span dir="ltr">{formatPhone(contact.whatsapp)}</span>
              </a>
            </li>
            <li>
              <a href={`tel:${contact.phone}`} className="inline-flex items-center gap-2 hover:text-zinc-900">
                <Phone className="size-4" />
                <span dir="ltr">{formatPhone(contact.phone)}</span>
              </a>
            </li>
            <li>
              <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 hover:text-zinc-900">
                <Mail className="size-4" />
                {contact.email}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-zinc-200 py-5 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} {tr(storeConfig.name, locale)} — {t.footer.rights}
      </div>
    </footer>
  );
}
