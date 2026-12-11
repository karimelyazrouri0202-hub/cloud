import { cookies, headers } from 'next/headers';
import { getPrimaryDomain } from './domains';

/**
 * Public origin of the store, e.g. https://mystore.com: the primary domain once connected («الدومين»), else
 * NEXT_PUBLIC_SITE_URL, otherwise the request host.
 */
export async function getSiteOrigin(): Promise<string> {
  const primary = await getPrimaryDomain();
  if (primary) return `https://${primary}`;
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '');
  if (configured) return configured;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (/^(localhost|127\.)/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** Client IP, user agent, geo country (when the host provides it) and Meta cookies of the current request. */
export async function getRequestInfo() {
  const h = await headers();
  const c = await cookies();
  const forwarded = h.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
  const geo = (h.get('x-vercel-ip-country') || h.get('cf-ipcountry') || '').toUpperCase();
  return {
    ip,
    userAgent: h.get('user-agent')?.slice(0, 400) ?? null,
    country: /^[A-Z]{2}$/.test(geo) ? geo : null,
    fbp: c.get('_fbp')?.value ?? null,
    fbc: c.get('_fbc')?.value ?? null,
  };
}
