import { recheckPrimaryDomain } from '@/lib/domains';
import { refreshOldRates } from '@/lib/fx';
import { sendDueDeliveries } from '@/lib/integrations';
import { pullCourierStatuses } from '@/lib/status-sync';

/**
 * Called every minute by Vercel (see vercel.json) for what the store otherwise does after showing a page: the orders
 * that wait for the thank-you page offer or for another try, the exchange rates and the check of the primary domain.
 * Anyone can open it, like the store's pages: it only does what is due. With CRON_SECRET set, only Vercel can.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  await sendDueDeliveries();
  // After sending, so an order confirmed by the company in the same minute is already here to be moved.
  await pullCourierStatuses();
  await Promise.all([refreshOldRates(), recheckPrimaryDomain()]);
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
