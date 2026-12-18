/** What the commands that work on the online database share: their questions, and its address. */
import { createInterface } from 'node:readline/promises';
import { withPassword } from '../src/db/connection';

/** A mistake the user can fix: shown alone, without the program's details. */
export class Stop extends Error {}

/** Asks for a secret: a * is shown for each character. */
export function askSecret(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Stop('Run this command in a terminal: it asks for the password.');
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  return new Promise((resolve) => {
    let value = '';
    const finish = () => {
      stdin.off('data', read);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const read = (text: string) => {
      // Some terminals put marks around a pasted text.
      for (const char of text.replace(/\x1b\[20[01]~/g, '')) {
        if (char === '\r' || char === '\n') {
          finish();
          return resolve(value.trim());
        }
        if (char === '\x03') {
          finish();
          process.exit(130);
        }
        if (char === '\x7f' || char === '\b') {
          if (value) stdout.write('\b \b');
          value = value.slice(0, -1);
        } else if (char === '\x16') {
          // Ctrl+V reached this program instead of pasting.
          stdout.write(`\n(To paste here, click the right mouse button.)\n${question}${'*'.repeat(value.length)}`);
        } else if (char >= ' ') {
          value += char;
          stdout.write('*');
        }
      }
    };
    stdin.on('data', read);
  });
}

export async function ask(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C closes the question without an answer.
  const cancelled = new Promise<never>((_, reject) => lines.once('close', () => reject(new Stop('Nothing was changed.'))));
  try {
    return (await Promise.race([lines.question(question), cancelled])).trim();
  } finally {
    cancelled.catch(() => {});
    lines.close();
  }
}

/** The address of the online database, with its password. */
export async function onlineAddress(): Promise<string> {
  const given = (process.argv[2]?.trim() || (await ask('Address of the online database: '))).replace(/^["']|["']$/g, '');
  if (!/^postgres(ql)?:\/\//.test(given)) throw new Stop('This is not the address of a database: it must start with postgresql://');
  if (/@db\.[a-z0-9]+\.supabase\.co[:/]/.test(given)) {
    throw new Stop('This address only works on IPv6 networks. In Supabase, open "Connect" and copy the "Transaction pooler" address.');
  }
  const marked = withPassword(given, 'x') !== given;
  const address = marked ? withPassword(given, process.env.DATABASE_PASSWORD?.trim() || (await askSecret('Password of the database: '))) : given;
  if (!URL.canParse(address)) throw new Stop('This address cannot be read. Copy it again from Supabase, without changing [YOUR-PASSWORD].');
  return address;
}

/** What went wrong while connecting, in plain words. */
export function connectionProblem(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const text = cause instanceof Error ? cause.message : String(cause);
  if (/password authentication failed/i.test(text)) {
    return 'The password is wrong. Check it before you try again: after several mistakes, Supabase may block this computer for a while.';
  }
  if (/tenant|user .*not found/i.test(text)) return 'Supabase does not know this address. Copy it again from "Connect".';
  return `The online database does not answer: ${text}`;
}
