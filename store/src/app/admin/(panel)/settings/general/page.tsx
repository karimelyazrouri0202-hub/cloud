import type { Metadata } from 'next';
import { PageHeader } from '@/components/admin/ui';
import { getMessages } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { currencyName } from '@/lib/countries';
import { getActiveMarkets } from '@/lib/markets';
import { MANAGERS } from '@/lib/roles';
import { getStoreInfo } from '@/lib/settings';
import { textLocales } from '../text-locales';
import { StoreForm } from './store-form';
import { getT } from '@/i18n/admin/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('معلومات المتجر') };
}

export default async function StoreSettingsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const [store, markets] = await Promise.all([getStoreInfo(), getActiveMarkets()]);
  const base = storeConfig.baseCurrency;
  return (
    <>
      <PageHeader title={t('معلومات المتجر')} description={t('الاسم والشعار واللون وطرق التواصل، كما يراها الزبون في كل صفحات المتجر.')} />
      <StoreForm
        initial={store}
        languages={textLocales(markets, store)}
        readyAbout={getMessages('ar').footer.about}
        fixed={{ currency: `${currencyName(base, t.locale)} (${base})`, timeZone: storeConfig.timeZone }}
      />
    </>
  );
}
