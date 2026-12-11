import { loadDomains } from '@/lib/domains';

/**
 * Answers with this store's id: the check of «الدومين» opens this page on a domain to know that the domain reaches
 * this very store, and not another website or another copy of the store.
 */
export async function GET() {
  const { storeId } = await loadDomains();
  return Response.json({ store: storeId }, { headers: { 'Cache-Control': 'no-store' } });
}
