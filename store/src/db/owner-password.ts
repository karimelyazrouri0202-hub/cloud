import { and, asc, eq } from 'drizzle-orm';
import { hashPassword } from '../lib/password';
import type { DB } from './index';
import { admins, sessions } from './schema';

/** Emails of the owners who can sign in, the oldest account first. */
export async function ownerEmails(db: DB): Promise<string[]> {
  const rows = await db
    .select({ email: admins.email })
    .from(admins)
    .where(and(eq(admins.role, 'owner'), eq(admins.active, true)))
    .orderBy(asc(admins.id));
  return rows.map((row) => row.email);
}

/** Gives an owner a new password and signs them out everywhere. False when there is no such owner. */
export async function setOwnerPassword(db: DB, email: string, password: string): Promise<boolean> {
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .update(admins)
      .set({ passwordHash })
      .where(and(eq(admins.email, email), eq(admins.role, 'owner'), eq(admins.active, true)))
      .returning({ id: admins.id });
    if (!owner) return false;
    await tx.delete(sessions).where(eq(sessions.adminId, owner.id));
    return true;
  });
}
