import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { media } from '@/db/schema';

/** Serves product images uploaded from the admin panel (stored in the database). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number.parseInt((await params).id, 10);
  if (!Number.isSafeInteger(id) || id < 1) return new Response('Not found', { status: 404 });
  const db = await getDb();
  const [file] = await db.select().from(media).where(eq(media.id, id)).limit(1);
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(file.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
