import crypto from 'node:crypto';
import { and, eq, gt, lt, ne } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb } from '@/db';
import { admins, sessions, type AdminRole } from '@/db/schema';
import { ADMIN_LOCALE_COOKIE, isAdminLocale } from '@/i18n/admin/config';
import { verifyPassword } from './password';

/** Cookie of a signed-in team member's session. */
export const ADMIN_COOKIE = 'cod_admin';
const COOKIE = ADMIN_COOKIE;
const SESSION_DAYS = 30;

export type CurrentAdmin = { id: number; name: string; email: string; role: AdminRole; locale: string };

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/* Simple in-memory brute-force protection for the login form (per IP). */
const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

export function isLoginBlocked(ip: string): boolean {
  const entry = attempts.get(ip);
  return !!entry && entry.resetAt > Date.now() && entry.count >= MAX_ATTEMPTS;
}

function recordFailedLogin(ip: string) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
}

/** Checks credentials and opens a session. Returns false on wrong email/password. */
export async function login(email: string, password: string, ip: string): Promise<boolean> {
  const db = await getDb();
  const [admin] = await db
    .select()
    .from(admins)
    .where(eq(admins.email, email.trim().toLowerCase()))
    .limit(1);
  const valid = !!admin && admin.active && (await verifyPassword(password, admin.passwordHash));
  if (!valid) {
    recordFailedLogin(ip);
    return false;
  }
  attempts.delete(ip);

  // The language chosen on the login page is the member's latest choice: the panel opens in it.
  const chosen = (await cookies()).get(ADMIN_LOCALE_COOKIE)?.value;
  if (isAdminLocale(chosen) && chosen !== admin.locale) await db.update(admins).set({ locale: chosen }).where(eq(admins.id, admin.id));

  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ id: sha256(token), adminId: admin.id, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
  return true;
}

export async function logout() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  }
  store.delete(COOKIE);
}

/** Signs an admin out of every device (after a password change, a reset or a deactivation). */
export async function revokeSessions(adminId: number, { keepCurrent = false } = {}) {
  const db = await getDb();
  const token = keepCurrent ? (await cookies()).get(COOKIE)?.value : undefined;
  await db
    .delete(sessions)
    .where(token ? and(eq(sessions.adminId, adminId), ne(sessions.id, sha256(token))) : eq(sessions.adminId, adminId));
}

/** The signed-in admin, or null. Cached for the duration of one request. */
export const getCurrentAdmin = cache(async (): Promise<CurrentAdmin | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: admins.id, name: admins.name, email: admins.email, role: admins.role, locale: admins.locale })
    .from(sessions)
    .innerJoin(admins, eq(sessions.adminId, admins.id))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date()), eq(admins.active, true)))
    .limit(1);
  return row ?? null;
});

/**
 * Use at the top of every admin page, server action and route handler.
 * Redirects to the login page when signed out, and to the dashboard when the role is not allowed.
 */
export async function requireAdmin(roles?: AdminRole[]): Promise<CurrentAdmin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect('/admin/login');
  // The orders page is open to every role, so it is a safe landing place.
  if (roles && !roles.includes(admin.role)) redirect('/admin/orders');
  return admin;
}

export { MANAGERS } from './roles';
