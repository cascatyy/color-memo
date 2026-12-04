import type { ColorMemo, StoredImage } from '../types/memo';
import { blobToDataUrl, encodeCanvas, parseParamNumber } from '../utils/webPlatform';

const neutral = {
  exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  warmth: 0, tint: 0, saturation: 0, vibrance: 0, clarity: 0, grain: 0, vignette: 0,
};
type Control = keyof typeof neutral;

export type GradingProfile = typeof neutral & { applied: string[]; skipped: string[] };

const controls: Record<string, Control> = {
  曝光: 'exposure', 曝光度: 'exposure', 曝光补偿: 'exposure', exposure: 'exposure',
  亮度: 'brightness', 鲜明度: 'brightness', 光感: 'brightness', brightness: 'brightness', brilliance: 'brightness',
  对比度: 'contrast', 反差: 'contrast', contrast: 'contrast',
  高光: 'highlights', 高光色调: 'highlights', highlights: 'highlights',
  阴影: 'shadows', 阴影色调: 'shadows', shadows: 'shadows',
  白色: 'whites', 白色色阶: 'whites', 白色色调: 'whites', whites: 'whites',
  黑色: 'blacks', 黑色色阶: 'blacks', 黑点: 'blacks', blacks: 'blacks', 'black point': 'blacks',
  色温: 'warmth', 白平衡: 'warmth', 暖色调: 'warmth', warmth: 'warmth', temperature: 'warmth',
  色调: 'tint', 色偏: 'tint', tint: 'tint',
  饱和度: 'saturation', 色彩: 'saturation', saturation: 'saturation',
  自然饱和度: 'vibrance', 鲜艳度: 'vibrance', vibrance: 'vibrance',
  清晰度: 'clarity', 结构: 'clarity', clarity: 'clarity', definition: 'clarity',
  颗粒: 'grain', 颗粒效果: 'grain', grain: 'grain',
  晕影: 'vignette', 暗角: 'vignette', 裁剪后晕影: 'vignette', vignette: 'vignette',
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function extractGradingProfile(memo: ColorMemo): GradingProfile {
  const profile: GradingProfile = { ...neutral, applied: [], skipped: [] };
  const app = memo.sourceApp;
  const rawEditor = app === 'lightroom' || app === 'ps_acr';
  for (const group of memo.groups) {
    const complex = /HSL|混色器|色彩分级|^(?:RGB\s*)?曲线$/i.test(group.groupName);
    for (const { key, value } of group.params) {
      const name = key.normalize('NFKC').trim().toLowerCase().replace(/[（(].*[)）]$/, '').trim();
      const control = !complex && Object.hasOwn(controls, name) ? controls[name] : undefined;
      const parsed = parseParamNumber(value);
      const fujiGrain = app === 'fujifilm' && control === 'grain'
        ? /强|strong/i.test(value) ? 0.65 : /弱|weak/i.test(value) ? 0.3 : /关|off/i.test(value) ? 0 : undefined
        : undefined;
      if (!control || (!parsed && fujiGrain === undefined) ||
          (parsed?.unit === 'k' && (control !== 'warmth' || parsed.numeric < 1500 || parsed.numeric > 50000)) ||
          (name === '白平衡' && parsed?.unit !== 'k')) {
        profile.skipped.push(key);
        continue;
      }
      const numeric = parsed?.numeric ?? 0;
      let amount = numeric / 100;
      if (control === 'exposure') {
        amount = parsed?.unit === 'ev' || name === '曝光补偿' ||
          (parsed?.unit !== '%' && (rawEditor || app === 'fujifilm' || (app === 'other' && parsed?.fractional && Math.abs(numeric) <= 5)))
          ? numeric : numeric / 50;
      } else if (control === 'warmth' && parsed?.unit === 'k') {
        amount = (1 / 5500 - 1 / numeric) * 7200;
      } else if (name === '黑点' || name === 'black point' || (control === 'vignette' && rawEditor)) {
        amount = -amount;
      } else if (app === 'fujifilm' && ['高光色调', '阴影色调', '色彩', '清晰度'].includes(name)) {
        amount = numeric / (control === 'clarity' ? 5 : 4);
        if (control === 'highlights' || control === 'shadows') amount = -amount;
      }
      const limit = control === 'exposure' ? 4 : 1;
      profile[control] = clamp(profile[control] + (fujiGrain ?? amount), -limit, limit);
      profile.applied.push(key);
    }
  }
  return profile;
}

function drawSource(source: HTMLImageElement, canvas: HTMLCanvasElement, maxEdge: number, { grade = false, alpha = false } = {}) {
  const scale = Math.min(1, maxEdge / Math.max(source.naturalWidth, source.naturalHeight));
  const width = Math.max(1, Math.round(source.naturalWidth * scale));
  const height = Math.max(1, Math.round(source.naturalHeight * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d', { alpha, willReadFrequently: grade });
  if (!context) throw new Error('当前浏览器无法生成试色图。');
  if (alpha) context.clearRect(0, 0, width, height);
  else {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(source, 0, 0, width, height);
  return context;
}

function toneLookup(profile: GradingProfile, strength: number) {
  const gain = 2 ** (profile.exposure * strength);
  return Float32Array.from({ length: 256 }, (_, channel) => {
    const t = channel / 255;
    const linear = t <= 0.04045 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4;
    const exposed = linear * gain;
    const s = exposed <= 0.0031308 ? exposed * 12.92 : 1.055 * exposed ** (1 / 2.4) - 0.055;
    const toe = 1 - t;
    const endpoints = (profile.blacks * toe ** 3 + profile.whites * t ** 3) * 0.22;
    const shape = (profile.shadows * toe ** 2 + profile.highlights * t ** 2) * t * toe * 1.15;
    const midtone = (profile.brightness + profile.contrast * (2 * t - 1)) * t * toe * 0.85;
    return 255 * (s + (endpoints + shape + midtone) * strength);
  });
}

function render(source: HTMLImageElement, canvas: HTMLCanvasElement, profile: GradingProfile, intensity: number, maxEdge: number, alpha = false) {
  const context = drawSource(source, canvas, maxEdge, { grade: true, alpha });
  const strength = clamp(intensity, 0, 150) / 100;
  if (!strength || !Object.keys(neutral).some(key => profile[key as Control] !== 0)) return;
  const { width, height } = canvas;
  const frame = context.getImageData(0, 0, width, height);
  const data = frame.data;
  const tone = toneLookup(profile, strength);
  const warmth = profile.warmth * strength * 32;
  const tint = profile.tint * strength * 20;
  const vibrance = profile.vibrance * strength * 0.85;
  const saturation = profile.saturation * strength;
  const grain = Math.max(0, profile.grain) * strength * 20;
  const vignette = profile.vignette * strength * 0.5;
  const clarity = profile.clarity * strength;
  const luminance = clarity ? new Uint8Array(width * height) : undefined;
  if (luminance) {
    for (let p = 0, i = 0; p < luminance.length; p++, i += 4) {
      luminance[p] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
  }
  const radius = Math.max(1, Math.round(Math.max(width, height) / 130));
  for (let y = 0, i = 0; y < height; y++) {
    const row = y * width;
    const top = Math.max(0, y - radius) * width;
    const bottom = Math.min(height - 1, y + radius) * width;
    const dy = (2 * (y + 0.5) / height - 1) ** 2;
    for (let x = 0; x < width; x++, i += 4) {
      let r = tone[data[i]], g = tone[data[i + 1]], b = tone[data[i + 2]];
      const range = Math.max(r, g, b) - Math.min(r, g, b);
      const sat = 1 + saturation + vibrance * Math.max(0, 1 - range / 255);
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const balance = clamp(luma / 128, 0, 1);
      r = luma + (r - luma) * sat + (warmth + tint * 0.45) * balance;
      g = luma + (g - luma) * sat - tint * balance;
      b = luma + (b - luma) * sat + (-warmth + tint * 0.45) * balance;
      let detail = 0;
      if (luminance) {
        const average = (luminance[top + x] + luminance[bottom + x] +
          luminance[row + Math.max(0, x - radius)] + luminance[row + Math.min(width - 1, x + radius)]) / 4;
        detail = (luminance[row + x] - average) * clarity * 0.65;
      }
      const radial = Math.max(0, ((2 * (x + 0.5) / width - 1) ** 2 + dy - 0.25) / 1.75);
      const falloff = 1 - vignette * radial * radial;
      const noise = grain ? (((Math.imul((x + 1) ^ Math.imul(y + 1, 374761393), 668265263) >>> 16) & 255) / 255 - 0.5) * grain : 0;
      data[i] = r * falloff + detail + noise;
      data[i + 1] = g * falloff + detail + noise;
      data[i + 2] = b * falloff + detail + noise;
    }
  }
  context.putImageData(frame, 0, 0);
}

export function renderGradedCanvas(source: HTMLImageElement, target: HTMLCanvasElement, profile: GradingProfile, intensity: number): void {
  render(source, target, profile, intensity, 960, true);
}

export async function createGradedJpeg(source: HTMLImageElement, profile: GradingProfile, intensity: number, saved?: HTMLImageElement): Promise<Blob> {
  const canvas = document.createElement('canvas');
  if (saved) drawSource(saved, canvas, 1200);
  else render(source, canvas, profile, intensity, 1200);
  return encodeCanvas(canvas, 'image/jpeg', 0.84);
}

export async function createProofImages(source: HTMLImageElement, profile: GradingProfile, intensity: number): Promise<{ original: StoredImage; graded: StoredImage }> {
  const original = document.createElement('canvas');
  const graded = document.createElement('canvas');
  drawSource(source, original, 1200);
  render(source, graded, profile, intensity, 1200);
  const store = async (canvas: HTMLCanvasElement, name: string): Promise<StoredImage> => ({
    id: crypto.randomUUID(), name, width: canvas.width, height: canvas.height,
    dataUrl: await blobToDataUrl(await encodeCanvas(canvas, 'image/jpeg', 0.84)),
  });
  const [before, after] = await Promise.all([store(original, '原图.jpg'), store(graded, '试色.jpg')]);
  return { original: before, graded: after };
}
