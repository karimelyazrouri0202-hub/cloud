import type { NextRequest } from 'next/server';
import { ADMIN_COOKIE } from '@/lib/auth';
import { getRequestInfo } from '@/lib/request';
import { recordVisit } from '@/lib/visits';

const DONE = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

/**
 * A page of the store was seen (sent by the visitor's browser, see VisitTracker). Pages seen by a signed-in team
 * member, by programs, or sent from another website are not counted.
 */
export async function POST(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || request.cookies.has(ADMIN_COOKIE)) return DONE();
  if (Number(request.headers.get('content-length')) > 4000) return DONE();
  const text = await request.text();
  if (text.length > 4000) return DONE();
  let body: { country?: unknown; path?: unknown; search?: unknown; referrer?: unknown } | null;
  try {
    body = JSON.parse(text);
  } catch {
    return DONE();
  }
  if (!body || typeof body !== 'object') return DONE();
  const country = typeof body.country === 'string' && /^[A-Z]{2}$/.test(body.country) ? body.country : null;
  const { ip, userAgent } = await getRequestInfo();
  await recordVisit({
    ip,
    userAgent,
    storeHost: request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '',
    country,
    path: typeof body.path === 'string' ? body.path.slice(0, 300) : '',
    search: typeof body.search === 'string' ? body.search.slice(0, 1000) : '',
    referrer: typeof body.referrer === 'string' ? body.referrer.slice(0, 1000) : '',
  }).catch((error: unknown) => console.error('visit not counted', error));
  return DONE();
}
