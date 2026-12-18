/**
 * Forgotten password of the online admin panel: gives the owner's account a new one.
 *
 *   npm run admin:password    (npm.cmd in PowerShell)
 *
 * It asks for the address and the password of the online database (see copy-online.ts), then twice for the new password
 * of the admin panel. The passwords are not shown and not saved on this computer.
 */
import { createPool } from '../src/db/connection';
import { ask, askSecret, connectionProblem, onlineAddress, Stop } from './online';

/** Same rule as the admin panel (settings/team/actions.ts). */
const MIN_PASSWORD = 10;

async function newPassword(): Promise<string> {
  for (;;) {
    const password = await askSecret(`New password of the admin panel (${MIN_PASSWORD} characters or more): `);
    if (password.length < MIN_PASSWORD) {
      console.log(`Too short: ${password.length} character(s). Try again.`);
      continue;
    }
    if ((await askSecret('Write it again: ')) === password) return password;
    console.log('The two passwords are different. Try again.');
  }
}

async function main() {
  const { ownerEmails, setOwnerPassword } = await import('../src/db/owner-password');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = await createPool(await onlineAddress(), { max: 1 });
  try {
    console.log('Connecting to the online database...');
    await pool.query('select 1').catch((error: unknown) => {
      throw new Stop(connectionProblem(error));
    });
    const db = drizzle(pool) as unknown as Parameters<typeof ownerEmails>[0];

    const emails = await ownerEmails(db);
    if (emails.length === 0) throw new Stop('The online store has no owner account.');
    console.log(`Owner account: ${emails.join(', ')}`);
    const email = emails.length === 1 ? emails[0] : (await ask('Which one? Write its email: ')).toLowerCase();
    if (!emails.includes(email)) throw new Stop('There is no owner with this email. Nothing was changed.');

    if (!(await setOwnerPassword(db, email, await newPassword()))) throw new Stop('Nothing was changed.');
    console.log(`Done. Sign in at /admin with ${email} and the new password.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Stop) console.error(error.message);
  else console.error(error);
  process.exit(1);
});
