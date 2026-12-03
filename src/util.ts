import type { Image } from './api';

/** Smallest image that is at least `min` pixels wide (Spotify lists largest first). */
export function pickImage(images: Image[] | null | undefined, min = 64): string | undefined {
  if (!images?.length) return undefined;
  const fits = images.filter((i) => (i.width ?? 0) >= min);
  return (fits[fits.length - 1] ?? images[0]).url;
}

export function formatTime(ms: number | null | undefined): string {
  if (!ms || ms < 0) return '0:00';
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
