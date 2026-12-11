'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { dashboardChoices, reportCurrencies } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { saveSetting } from '@/lib/settings';
import { REPORTS_KEY } from '@/lib/store-settings';

/** Saves the currency of the numbers of the home page and the analytics, for the whole team ('' = automatic). */
export async function setReportCurrencyAction(currency: string): Promise<void> {
  await requireAdmin(MANAGERS);
  const choices = await dashboardChoices();
  await saveSetting(REPORTS_KEY, { currency: currency && reportCurrencies(choices).includes(currency) ? currency : '' });
  revalidatePath('/admin', 'layout');
}
