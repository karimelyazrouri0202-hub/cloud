import { eq } from 'drizzle-orm';
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/db';
import { media } from '@/db/schema';
import { IMAGE_WIDTHS } from '@/lib/image-size';

type StoredFile = { mime: string; data: Uint8Array };

// Files are 4 MB at most (api/admin/media), which is also where Next starts to warn about the size of an answer.
export const config = { api: { responseLimit: false } };

/** "bytes=0-1" → [0, 1]. Null without a valid range: the whole file is sent. iPhones only play videos that can be sent in parts. */
function parseRange(header: string | undefined, size: number): [start: number, end: number] | null {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? [start, end] : null;
}

async function fromDatabase(id: number): Promise<StoredFile | null> {
  const db = await getDb();
  const [file] = await db.select({ mime: media.mime, data: media.data }).from(media).where(eq(media.id, id)).limit(1);
  return file ?? null;
}

/**
 * The whole file from its public address: Vercel's network keeps a copy of it, while the database counts every byte it
 * sends (5 GB a month on Supabase's free plan). Null when it cannot be reached there.
 */
async function fromNetwork(host: string | undefined, id: number): Promise<StoredFile | null> {
  try {
    const response = await fetch(`https://${host}/media/${id}`, { signal: AbortSignal.timeout(10_000) });
    const mime = response.headers.get('content-type') ?? '';
    if (response.status !== 200 || !/^(image|video)\//.test(mime)) return null;
    return { mime, data: new Uint8Array(await response.arrayBuffer()) };
  } catch {
    return null;
  }
}

/**
 * Copy of an image at most `width` pixels wide (/media/12?w=160). Null when the original has to be sent: it is not
 * larger, it moves (GIF), or the copy would weigh more.
 */
async function smaller(file: StoredFile, width: number): Promise<StoredFile | null> {
  const { default: sharp } = await import('sharp');
  const image = sharp(file.data);
  const { width: own = 0, pages = 1 } = await image.metadata();
  if (pages > 1 || own <= width) return null;
  // autoOrient: phone photos keep their rotation beside the picture, and the copy does not have it.
  const data = await image.autoOrient().resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  return data.byteLength < file.data.byteLength ? { mime: 'image/webp', data: new Uint8Array(data) } : null;
}

/**
 * Serves the product images and videos uploaded from the admin panel (stored in the database), at /media/12
 * (next.config.ts). It is under `pages` because Next removes the size of the file from the answers of `app`: without
 * it, Vercel's network sends its whole copy to a browser that asks for a part, and iPhones do not play the video.
 */
export default async function handler(request: NextApiRequest, response: NextApiResponse) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    return response.status(405).end();
  }
  const id = /^\d{1,9}$/.test(String(request.query.id)) ? Number(request.query.id) : 0;

  // Browsers ask for videos in parts. Vercel's network keeps whole files only: asking it for the whole file here gives
  // it its copy, and it then answers most of the next requests for a part without this function.
  const part = request.headers.range;
  // The smaller copies of an image are made from that same whole file.
  const width = IMAGE_WIDTHS.find((w) => String(w) === request.query.w);
  const original = id
    ? (((part || width) && process.env.VERCEL ? await fromNetwork(request.headers.host, id) : null) ?? (await fromDatabase(id)))
    : null;
  if (!original) return response.status(404).end('Not found');

  let file = original;
  let failed = false;
  if (width && original.mime.startsWith('image/')) {
    try {
      file = (await smaller(original, width)) ?? original;
    } catch (error) {
      failed = true;
      console.error(`image ${id} not made smaller`, error);
    }
  }

  const size = file.data.byteLength;
  const range = parseRange(part, size);
  const data = range ? file.data.subarray(range[0], range[1] + 1) : file.data;
  response.writeHead(range ? 206 : 200, {
    'Content-Type': file.mime,
    'Content-Length': data.byteLength,
    'Accept-Ranges': 'bytes',
    ...(range && { 'Content-Range': `bytes ${range[0]}-${range[1]}/${size}` }),
    // A file never changes: kept for a year by the browser (max-age) and by the hosting's network (s-maxage).
    // The original sent in place of a copy that failed is not: the copy is tried again.
    'Cache-Control': failed ? 'public, max-age=60' : 'public, max-age=31536000, s-maxage=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  });
  response.end(data);
}
