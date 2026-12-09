// DPR-aware thumbnail sizing: grid cards decode a cached width bucket rather than a full 4K screenshot.
// Pure, so the main process, renderer, and tests agree on the exact bucket names.

export const THUMB_BUCKETS = [256, 512, 1024] as const;
export type ThumbBucket = (typeof THUMB_BUCKETS)[number];

/** Picks the smallest cached width bucket that stays sharp at the card's CSS width and display DPR. */
export function thumbBucket(cssWidth: number, dpr = 1): ThumbBucket {
  const need = Math.max(1, cssWidth) * Math.max(1, Math.min(3, dpr));
  for (const b of THUMB_BUCKETS) if (b >= need) return b;
  return THUMB_BUCKETS[THUMB_BUCKETS.length - 1];
}

/** Parses a ?w= query parameter into an allowed bucket, or null when the original should be served. */
export function parseThumbBucket(raw: string | null): ThumbBucket | null {
  if (!raw) return null;
  const n = Number(raw);
  return (THUMB_BUCKETS as readonly number[]).includes(n) ? (n as ThumbBucket) : null;
}

/** Only static raster images are resized into cached thumbnails; GIFs stay animated and SVGs stay vector. */
export function isThumbable(file: string): boolean {
  return /\.(png|jpe?g|webp)$/i.test(file);
}
