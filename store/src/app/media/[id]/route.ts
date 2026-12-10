import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { media } from '@/db/schema';

/** "bytes=0-1" → [0, 1]. Null without a valid range: the whole file is sent. iPhones only play videos that can be sent in parts. */
function parseRange(header: string | null, size: number): [start: number, end: number] | null {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? [start, end] : null;
}

/** Serves the product images and videos uploaded from the admin panel (stored in the database). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number.parseInt((await params).id, 10);
  if (!Number.isSafeInteger(id) || id < 1) return new Response('Not found', { status: 404 });
  const db = await getDb();
  const [file] = await db.select().from(media).where(eq(media.id, id)).limit(1);
  if (!file) return new Response('Not found', { status: 404 });

  const range = parseRange(request.headers.get('range'), file.size);
  const data = new Uint8Array(range ? file.data.subarray(range[0], range[1] + 1) : file.data);
  return new Response(data, {
    status: range ? 206 : 200,
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(data.byteLength),
      'Accept-Ranges': 'bytes',
      ...(range && { 'Content-Range': `bytes ${range[0]}-${range[1]}/${file.size}` }),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
