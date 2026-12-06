'use client';

import { ImagePlus, Link2, Star, X } from 'lucide-react';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Spinner } from '@/components/submit-button';
import { Alert, Button, Input } from '@/components/ui';
import { cn, IMAGE_URL_PATTERN } from '@/lib/utils';

const MAX_SIDE = 1600;

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Resizes a photo to at most 1600px and re-encodes it as WebP (JPEG where the browser cannot encode WebP),
 * so a 6 MB phone picture becomes ~200 KB. GIFs are kept as they are, to keep their animation.
 */
async function prepareImage(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let blob = await canvasToBlob(canvas, 'image/webp', 0.85);
    if (!blob || blob.type !== 'image/webp') {
      // JPEG has no transparency: paint a white background first.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
    }
    bitmap.close();
    return blob && (blob.size < file.size || scale < 1) ? blob : file;
  } catch {
    return file;
  }
}

async function upload(file: File): Promise<string> {
  const blob = await prepareImage(file);
  const body = new FormData();
  body.append('file', blob, file.name);
  const response = await fetch('/api/admin/media', { method: 'POST', body });
  const json = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !json.url) throw new Error(json.error ?? 'تعذر رفع الصورة');
  return json.url;
}

/** Product images: upload from the device or add a link. The first image is the main one. */
export function ImageUploader({
  value,
  onChange,
  max = 12,
}: {
  value: string[];
  onChange: Dispatch<SetStateAction<string[]>>;
  max?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState('');

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].slice(0, Math.max(0, max - value.length));
    if (list.length < files.length) setError(`الحد الأقصى ${max} صورة للمنتج`);
    setUploading((n) => n + list.length);
    await Promise.all(
      list.map(async (file) => {
        try {
          const url = await upload(file);
          onChange((prev) => (prev.length < max ? [...prev, url] : prev));
        } catch (e) {
          setError(e instanceof Error ? e.message : 'تعذر رفع الصورة');
        } finally {
          setUploading((n) => n - 1);
        }
      }),
    );
    if (inputRef.current) inputRef.current.value = '';
  }

  function addLink() {
    const url = link.trim();
    if (!IMAGE_URL_PATTERN.test(url)) {
      setError('الرابط يجب أن يبدأ بـ https://');
      return;
    }
    setError(null);
    onChange((prev) => (prev.includes(url) || prev.length >= max ? prev : [...prev, url]));
    setLink('');
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {value.map((src, i) => (
          <div
            key={src}
            className={cn(
              'group relative aspect-square overflow-hidden rounded-xl bg-zinc-50 ring-1 ring-zinc-200',
              i === 0 && 'ring-2 ring-brand-600',
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className="size-full object-cover" />
            {i === 0 ? (
              <span className="absolute start-1.5 top-1.5 rounded-md bg-brand-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                الرئيسية
              </span>
            ) : (
              <button
                type="button"
                title="اجعلها الصورة الرئيسية"
                onClick={() => onChange((prev) => [src, ...prev.filter((u) => u !== src)])}
                className="absolute start-1.5 top-1.5 grid size-7 place-items-center rounded-lg bg-white/90 text-zinc-700 shadow-sm hover:text-brand-700"
              >
                <Star className="size-4" />
              </button>
            )}
            <button
              type="button"
              title="حذف الصورة"
              onClick={() => onChange((prev) => prev.filter((u) => u !== src))}
              className="absolute end-1.5 top-1.5 grid size-7 place-items-center rounded-lg bg-white/90 text-zinc-700 shadow-sm hover:text-rose-600"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`uploading-${i}`} className="grid aspect-square place-items-center rounded-xl bg-zinc-50 ring-1 ring-zinc-200">
            <Spinner className="size-6 text-brand-600" />
          </div>
        ))}
        {value.length + uploading < max ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="grid aspect-square place-items-center rounded-xl border-2 border-dashed border-zinc-300 text-zinc-500 transition hover:border-brand-600 hover:text-brand-700"
          >
            <span className="flex flex-col items-center gap-1.5 text-xs font-medium">
              <ImagePlus className="size-6" />
              رفع صور
            </span>
          </button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addLink();
              }
            }}
            placeholder="أو الصق رابط صورة https://…"
            dir="ltr"
            className="ps-9"
          />
        </div>
        <Button variant="outline" onClick={addLink} disabled={!link.trim()}>
          إضافة
        </Button>
      </div>
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}
