'use client';

import { useT } from '@/i18n/admin/client';
import { Film, ImagePlus, Link2, Star, X } from 'lucide-react';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Spinner } from '@/components/submit-button';
import { Alert, Button, Input } from '@/components/ui';
import { parseVideo } from '@/lib/product-page';
import { cn, IMAGE_URL_PATTERN } from '@/lib/utils';
import type { T } from '@/i18n/admin/translate';

const MAX_SIDE = 1600;

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Resizes a photo to at most `maxSide` pixels and re-encodes it as WebP (JPEG where the browser cannot encode WebP),
 * so a 6 MB phone picture becomes ~200 KB. GIFs are kept as they are, to keep their animation.
 */
async function prepareImage(file: File, maxSide = MAX_SIDE): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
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

async function send(t: T, url: string, file: Blob, name: string): Promise<string> {
  const body = new FormData();
  body.append('file', file, name);
  const response = await fetch(url, { method: 'POST', body });
  const json = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !json.url) throw new Error(json.error ?? t('تعذر رفع الملف'));
  return json.url;
}

const uploadImage = (t: T) => async (file: File, maxSide?: number) => send(t, '/api/admin/media', await prepareImage(file, maxSide), file.name);
/** Videos are sent as they are: at most 4 MB. */
const uploadVideo = (t: T) => async (file: File): Promise<string> => {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error(
      t('«{name}» حجمه {toFixed}MB. الحد الأقصى للرفع 4MB: قلّل حجمه، أو ارفعه إلى YouTube أو إلى ملفات Shopify والصق رابطه هنا.', { name: file.name, toFixed: (file.size / 1024 / 1024).toFixed(1) }),
    );
  }
  return send(t, '/api/admin/media?kind=video', file, file.name);
};

/** Uploads files at the same time, then hands over each result in the order the files were chosen. */
async function uploadAll(t: T, files: File[], upload: (file: File) => Promise<string>, done: (result: { url: string } | { error: string }) => void) {
  const results = files.map((file) =>
    upload(file).then(
      (url) => ({ url }),
      (e) => ({ error: e instanceof Error ? e.message : t('تعذر رفع الملف') }),
    ),
  );
  for (const result of results) done(await result);
}

const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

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
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].slice(0, Math.max(0, max - value.length));
    if (list.length < files.length) setError(t('الحد الأقصى {max} صورة للمنتج', { max }));
    setUploading((n) => n + list.length);
    await uploadAll(t, list, uploadImage(t), (result) => {
      setUploading((n) => n - 1);
      if ('error' in result) setError(result.error);
      else onChange((prev) => (prev.length < max ? [...prev, result.url] : prev));
    });
    if (inputRef.current) inputRef.current.value = '';
  }

  function addLink(url: string) {
    if (!IMAGE_URL_PATTERN.test(url)) {
      setError(t('الرابط يجب أن يبدأ بـ https://'));
      return false;
    }
    setError(null);
    onChange((prev) => (prev.includes(url) || prev.length >= max ? prev : [...prev, url]));
    return true;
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
                {t('الرئيسية')}
              </span>
            ) : (
              <button
                type="button"
                title={t('اجعلها الصورة الرئيسية')}
                onClick={() => onChange((prev) => [src, ...prev.filter((u) => u !== src)])}
                className="absolute start-1.5 top-1.5 grid size-7 place-items-center rounded-lg bg-white/90 text-zinc-700 shadow-sm hover:text-brand-700"
              >
                <Star className="size-4" />
              </button>
            )}
            <button
              type="button"
              title={t('حذف الصورة')}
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
              {t('رفع صور')}
            </span>
          </button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_TYPES}
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <LinkField placeholder={t('أو الصق رابط صورة https://…')} onAdd={addLink} />
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}

/** Field to paste a link. `onAdd` returns false when the link is refused, to keep it in the field. */
function LinkField({ placeholder, onAdd }: { placeholder: string; onAdd: (url: string) => boolean }) {
  const t = useT();
  const [link, setLink] = useState('');
  const add = () => {
    if (link.trim() && onAdd(link.trim())) setLink('');
  };
  return (
    <div className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <Input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          aria-label={placeholder}
          placeholder={placeholder}
          dir="ltr"
          className="pl-9 rtl:placeholder-shown:[direction:rtl]"
        />
      </div>
      <Button variant="outline" onClick={add} disabled={!link.trim()}>
        {t('إضافة')}
      </Button>
    </div>
  );
}

/**
 * One image: upload it or paste its link. `round`: a small photo shown in a circle, such as a customer's face.
 * `maxSide`: largest side in pixels after upload, larger for images as wide as the screen.
 */
export function ImageField({
  label,
  value,
  onChange,
  round,
  maxSide,
  hint,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  round?: boolean;
  maxSide?: number;
  hint?: string;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      onChange(await uploadImage(t)(file, round ? 400 : maxSide));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('تعذر رفع الصورة'));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium text-zinc-700">{label}</p>
        {hint ? <p className="text-xs text-zinc-500">{hint}</p> : null}
      </div>
      {value ? (
        <div className={cn('relative w-fit', !round && 'overflow-hidden rounded-xl bg-zinc-50 ring-1 ring-zinc-200')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="" className={round ? 'size-24 rounded-full object-cover ring-1 ring-zinc-200' : 'h-32 min-w-24 object-contain'} />
          <button
            type="button"
            title={t('حذف الصورة')}
            onClick={() => onChange('')}
            className={cn(
              'absolute grid size-7 place-items-center bg-white/90 text-zinc-700 shadow-sm hover:text-rose-600',
              round ? '-end-1 top-0 rounded-full ring-1 ring-zinc-200' : 'end-1.5 top-1.5 rounded-lg',
            )}
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <>
          <Button variant="outline" className="w-full border-dashed" disabled={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? <Spinner /> : <ImagePlus className="size-4" />}
            {t('رفع صورة')}
          </Button>
          <LinkField
            placeholder={t('أو الصق رابطها https://…')}
            onAdd={(url) => {
              const valid = IMAGE_URL_PATTERN.test(url);
              setError(valid ? null : t('الرابط يجب أن يبدأ بـ https://'));
              if (valid) onChange(url);
              return valid;
            }}
          />
        </>
      )}
      <input ref={inputRef} type="file" accept={IMAGE_TYPES} className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}

/** Product videos: small files are uploaded, larger ones are added by link. */
export function VideoUploader({ value, onChange, max }: { value: string[]; onChange: (update: (prev: string[]) => string[]) => void; max: number }) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const add = (url: string) => onChange((prev) => (prev.includes(url) || prev.length >= max ? prev : [...prev, url]));

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].slice(0, Math.max(0, max - value.length));
    setUploading((n) => n + list.length);
    await uploadAll(t, list, uploadVideo(t), (result) => {
      setUploading((n) => n - 1);
      if ('error' in result) setError(result.error);
      else add(result.url);
    });
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {value.map((url) => {
          const video = parseVideo(url);
          return (
            <div key={url} className="relative aspect-9/16 overflow-hidden rounded-xl bg-zinc-100 ring-1 ring-zinc-200">
              {video?.kind === 'youtube' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" className="size-full object-cover" />
              ) : (
                <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
              )}
              <button
                type="button"
                title={t('حذف الفيديو')}
                onClick={() => onChange((prev) => prev.filter((u) => u !== url))}
                className="absolute end-1.5 top-1.5 grid size-7 place-items-center rounded-lg bg-white/90 text-zinc-700 shadow-sm hover:text-rose-600"
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`uploading-${i}`} className="grid aspect-9/16 place-items-center rounded-xl bg-zinc-50 ring-1 ring-zinc-200">
            <Spinner className="size-6 text-brand-600" />
          </div>
        ))}
        {value.length + uploading < max ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="grid aspect-9/16 place-items-center rounded-xl border-2 border-dashed border-zinc-300 text-zinc-500 transition hover:border-brand-600 hover:text-brand-700"
          >
            <span className="flex flex-col items-center gap-1.5 px-1 text-center text-xs font-medium">
              <Film className="size-6" />
              {t('رفع فيديو')}
            </span>
          </button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <LinkField
        placeholder={t('أو رابط YouTube أو MP4')}
        onAdd={(url) => {
          const valid = parseVideo(url) !== null;
          setError(valid ? null : t('هذا الرابط لا يعمل هنا. استعمل رابط YouTube أو رابط ملف ينتهي بـ ‎.mp4‎ (روابط TikTok وInstagram وفيسبوك لا تعمل).'));
          if (valid) add(url);
          return valid;
        }}
      />
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}
