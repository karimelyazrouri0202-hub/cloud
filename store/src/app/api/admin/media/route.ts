import { getDb } from '@/db';
import { media } from '@/db/schema';
import { getCurrentAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';

/** Vercel rejects request bodies above 4.5 MB; images are resized in the browser before upload anyway. */
const MAX_BYTES = 4 * 1024 * 1024;

/** Detects the real image type from the file's first bytes (the browser-sent type is not trusted). SVG is refused. */
function sniffImage(bytes: Uint8Array): string | null {
  const at = (offset: number, ...signature: number[]) => signature.every((b, i) => bytes[offset + i] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (at(4, 0x66, 0x74, 0x79, 0x70)) {
    const brand = String.fromCharCode(...bytes.subarray(8, 12));
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
  }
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

/** Uploads one product image (multipart field "file") and returns its public URL. */
export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin || !MANAGERS.includes(admin.role)) {
    return Response.json({ error: 'سجّل الدخول بحساب مدير لرفع الصور' }, { status: 401 });
  }
  if (!sameOrigin(request)) return Response.json({ error: 'طلب مرفوض' }, { status: 403 });

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('file');
  } catch {
    return Response.json({ error: 'لم يصل أي ملف' }, { status: 400 });
  }
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: 'لم يصل أي ملف' }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: 'حجم الصورة أكبر من 4MB' }, { status: 413 });

  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(data);
  if (!mime) {
    return Response.json({ error: 'صيغة غير مدعومة. استعمل JPG أو PNG أو WebP أو GIF أو AVIF' }, { status: 415 });
  }
  const db = await getDb();
  const [row] = await db.insert(media).values({ mime, size: data.byteLength, data }).returning({ id: media.id });
  return Response.json({ url: `/media/${row.id}` });
}
