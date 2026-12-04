import { useEffect, useState } from 'react';
import { loadImage } from '../utils/webPlatform';

interface Bucket {
  r: number;
  g: number;
  b: number;
  count: number;
}

const paletteCache = new Map<string, readonly string[]>();
const pending = new Map<string, Promise<readonly string[] | undefined>>();
const unavailable = new Set<string>();
const lightness = ({ r, g, b }: Bucket) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const chroma = ({ r, g, b }: Bucket) => Math.max(r, g, b) - Math.min(r, g, b);
const distance = (a: Bucket, b: Bucket) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
const hex = ({ r, g, b }: Bucket) => '#' + [r, g, b].map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('').toUpperCase();

function quantize(pixels: Uint8ClampedArray) {
  const bins = new Map<number, Bucket>();
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, a] = pixels.subarray(i, i + 4);
    if (a < 248 || Math.max(r, g, b) < 12 || Math.min(r, g, b) > 246) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key);
    if (bin) { bin.r += r; bin.g += g; bin.b += b; bin.count++; }
    else bins.set(key, { r, g, b, count: 1 });
  }
  const colors = [...bins.values()].map(({ r, g, b, count }) => ({ r: r / count, g: g / count, b: b / count, count }));
  if (colors.length < 5) return undefined;
  const ranked = [...colors].sort((a, b) => b.count - a.count);
  const threshold = Math.max(2, ranked[0].count / 35);
  const common = colors.filter(color => color.count >= threshold);
  const candidates = (common.length >= 5 ? common : colors).sort((a, b) => lightness(a) - lightness(b));
  const chosen = [candidates[0], candidates[candidates.length - 1]];
  const space = (color: Bucket) => Math.min(...chosen.map(other => distance(color, other)));
  const accent = candidates.filter(color => !chosen.includes(color)).sort((a, b) =>
    (chroma(b) + 1) * Math.sqrt(space(b) * Math.log2(b.count + 1)) -
    (chroma(a) + 1) * Math.sqrt(space(a) * Math.log2(a.count + 1)))[0];
  for (let i = 0; i < 2; i++) {
    const score = (color: Bucket) => Math.min(space(color), distance(color, accent)) * Math.log2(color.count + 2);
    const next = candidates.filter(color => color !== accent && !chosen.includes(color)).sort((a, b) => score(b) - score(a))[0];
    chosen.push(next);
  }
  return Object.freeze([...chosen.sort((a, b) => lightness(a) - lightness(b)), accent].map(hex));
}

export function extractCoverPalette(src: string): Promise<readonly string[] | undefined> {
  return cachedPalette('::' + src, src);
}

async function sample(src: string) {
  try {
    const image = await loadImage(src, 'anonymous');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return undefined;
    const scale = 48 / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, (48 - width) / 2, (48 - height) / 2, width, height);
    return quantize(context.getImageData(0, 0, 48, 48).data);
  } catch {
    return undefined;
  }
}

function cachedPalette(key: string, src: string) {
  const cached = paletteCache.get(key);
  if (cached || unavailable.has(key)) return Promise.resolve(cached);
  const existing = pending.get(key);
  if (existing) return existing;
  const promise = sample(src).then(palette => {
    if (palette) paletteCache.set(key, palette);
    else unavailable.add(key);
    pending.delete(key);
    return palette;
  });
  pending.set(key, promise);
  return promise;
}

export function useCoverPalette(imageId: string | undefined, src: string | undefined, fallback: readonly string[]): readonly string[] {
  const key = src ? (imageId ?? '') + '::' + src : undefined;
  const [, setResolved] = useState<readonly string[]>();
  useEffect(() => {
    if (!key || !src) return;
    let active = true;
    void cachedPalette(key, src).then(palette => { if (active) setResolved(palette); });
    return () => { active = false; };
  }, [key, src]);
  return (key && paletteCache.get(key)) || fallback;
}
