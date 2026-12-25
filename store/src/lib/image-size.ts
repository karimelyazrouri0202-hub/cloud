/*
 * Smaller copies of the uploaded images: /media/12?w=160 (made by src/pages/api/media/[id].ts). Images of other
 * websites and of the store's own files are shown as they are.
 */

/** The only widths that exist, in pixels: any other one gives the original, so that nobody can ask for endless copies. */
export const IMAGE_WIDTHS = [160, 480, 800] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];

const UPLOADED = /^\/media\/\d+$/;

/** Address of the image at this width, for small pictures of a known size. */
export function imageAt(src: string, width: ImageWidth): string {
  return UPLOADED.test(src) ? `${src}?w=${width}` : src;
}

/**
 * Lets the browser pick the copy that fits its screen, or the original (1600 pixels at most) on large ones.
 * `sizes` is the width of the image on the page, see PHOTO_SIZES.
 */
export function imageSet(src: string, sizes: string): { srcSet?: string; sizes?: string } {
  if (!UPLOADED.test(src)) return {};
  return { srcSet: [...IMAGE_WIDTHS.map((width) => `${src}?w=${width} ${width}w`), `${src} 1600w`].join(', '), sizes };
}

/** Photo as wide as a phone. A little less than its real width: sharp enough on the best screens, for half the weight. */
export const PHOTO_SIZES = '(min-width: 1024px) 600px, 75vw';
