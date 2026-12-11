import { getDb } from '@/db';
import { media } from '@/db/schema';
import { getCurrentAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import { getT } from '@/i18n/admin/server';

/** Vercel rejects request bodies above 4.5 MB; images are resized in the browser before upload anyway. */
const MAX_BYTES = 4 * 1024 * 1024;

const starts = (bytes: Uint8Array, offset: number, ...signature: number[]) => signature.every((b, i) => bytes[offset + i] === b);
const letters = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

/** Detects the real image type from the file's first bytes (the browser-sent type is not trusted). SVG is refused. */
function sniffImage(bytes: Uint8Array): string | null {
  if (starts(bytes, 0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(bytes, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(bytes, 0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(bytes, 0, 0x52, 0x49, 0x46, 0x46) && letters(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (/^ftypavi[fs]$/.test(letters(bytes, 4, 12))) return 'image/avif';
  return null;
}

/** MP4 (iPhone .mov files have the same structure) or WebM. */
function sniffVideo(bytes: Uint8Array): string | null {
  if (letters(bytes, 4, 8) === 'ftyp' && !/^(avi[fs]|hei|hev|mif|msf|crx)/.test(letters(bytes, 8, 12))) return 'video/mp4';
  if (starts(bytes, 0, 0x1a, 0x45, 0xdf, 0xa3) && letters(bytes, 0, 64).includes('webm')) return 'video/webm';
  return null;
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true; // Same-origin fetches from older browsers may omit it; the session cookie is SameSite=Lax.
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Uploads one product image, or a short video with ?kind=video (multipart field "file"), and returns its public URL. */
export async function POST(request: Request) {
  const t = await getT();
  const admin = await getCurrentAdmin();
  if (!admin || !MANAGERS.includes(admin.role)) {
    return Response.json({ error: t('سجّل الدخول بحساب مدير لرفع الملفات') }, { status: 401 });
  }
  if (!sameOrigin(request)) return Response.json({ error: t('طلب مرفوض') }, { status: 403 });
  const video = new URL(request.url).searchParams.get('kind') === 'video';

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('file');
  } catch {
    return Response.json({ error: t('لم يصل أي ملف') }, { status: 400 });
  }
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: t('لم يصل أي ملف') }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: t('حجم الملف أكبر من 4MB') }, { status: 413 });

  const data = Buffer.from(await file.arrayBuffer());
  const mime = video ? sniffVideo(data) : sniffImage(data);
  if (!mime) {
    const error = video ? t('هذا ليس فيديو MP4 أو WebM') : t('صيغة غير مدعومة. استعمل JPG أو PNG أو WebP أو GIF أو AVIF');
    return Response.json({ error }, { status: 415 });
  }
  const db = await getDb();
  const [row] = await db.insert(media).values({ mime, size: data.byteLength, data }).returning({ id: media.id });
  return Response.json({ url: `/media/${row.id}` });
}
