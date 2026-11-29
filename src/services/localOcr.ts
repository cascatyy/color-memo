import { parseNoteLocally } from './socialNoteParser';
import type { ExtractedMemo, StoredImage } from '../types/memo';
import { assetUrl, loadImage, resolveImageUrl } from '../utils/webPlatform';

export interface LocalOcrProgress {
  phase: 'engine' | 'model' | 'preprocess' | 'recognize';
  message: string;
  percent: number;
  currentImage?: number;
  totalImages?: number;
}

export interface LocalOcrBatchResult {
  extracted: ExtractedMemo;
  rawText: string;
  perImageText: { imageId: string; name: string; text: string }[];
  failedImages: string[];
  fromOfflineCache: boolean;
}

type TesseractWorker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;

let warmWorker: TesseractWorker | undefined;
let warmIdleTimer: ReturnType<typeof setTimeout> | undefined;
let activeProgressCallback: ((status: string, progress: number) => void) | undefined;
let modelCachedInSession = false;

const IDLE_RELEASE_MS = 180_000;

function scheduleIdleRelease() {
  if (warmIdleTimer) clearTimeout(warmIdleTimer);
  warmIdleTimer = setTimeout(() => {
    const worker = warmWorker;
    warmWorker = undefined;
    void worker?.terminate().catch(() => {});
  }, IDLE_RELEASE_MS);
}

async function releaseWorkerNow() {
  if (warmIdleTimer) {
    clearTimeout(warmIdleTimer);
    warmIdleTimer = undefined;
  }
  const worker = warmWorker;
  warmWorker = undefined;
  if (worker) await worker.terminate().catch(() => {});
}

/**
 * Prepares a color-grading screenshot for Tesseract LSTM:
 * 1. Upscales small/medium screenshots ~2x so thin 1-2px minus signs (-) and decimal dots (.) become crisp.
 * 2. Detects dark-mode photo editor UIs (Lightroom, iPhone Photos, Xingtu, Fujifilm Q-menu) via median luminance
 *    and automatically inverts them into dark-ink-on-white-paper.
 * 3. Applies gentle percentile contrast stretching + 28px white quiet border.
 */
async function preprocessScreenshotForOcr(dataUrl: string): Promise<HTMLCanvasElement> {
  const image = await loadImage(dataUrl);
  const srcW = Math.max(1, image.naturalWidth);
  const srcH = Math.max(1, image.naturalHeight);
  const longest = Math.max(srcW, srcH);
  const scale = longest < 1400 ? Math.min(2.2, 2200 / longest) : Math.min(1.25, 2400 / longest);
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  const pad = 28;

  const canvas = document.createElement('canvas');
  canvas.width = width + pad * 2;
  canvas.height = height + pad * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('当前浏览器无法创建本机图像画布。');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, pad, pad, width, height);

  const imgData = ctx.getImageData(pad, pad, width, height);
  const { data } = imgData;
  const hist = new Uint32Array(256);
  const totalPixels = width * height;
  const lumBuffer = new Uint8Array(totalPixels);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    lumBuffer[p] = lum;
    hist[lum]++;
  }

  const percentile = (ratio: number) => {
    const target = totalPixels * ratio;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };

  const median = percentile(0.5);
  const invert = median < 118;

  if (invert) {
    hist.fill(0);
    for (let p = 0; p < totalPixels; p++) {
      const inv = 255 - lumBuffer[p];
      lumBuffer[p] = inv;
      hist[inv]++;
    }
  }

  const low = Math.min(65, percentile(0.0015));
  const high = Math.max(low + 90, percentile(0.6));
  const span = high - low;

  for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
    const normalized = Math.max(0, Math.min(1, (lumBuffer[p] - low) / span));
    // Deepen mid-dark strokes slightly so thin '-' signs and '.' dots stay bold on white paper
    const enhanced = normalized > 0.92 ? 255 : Math.round((normalized ** 1.18) * 255);
    data[i] = enhanced;
    data[i + 1] = enhanced;
    data[i + 2] = enhanced;
    data[i + 3] = 255;
  }

  ctx.putImageData(imgData, pad, pad);
  return canvas;
}

const KNOWN_PARAM_CUE = /(?:曝光补偿|自然饱和度|白平衡偏移|蓝色彩效果|高\s*ISO\s*降噪|白色色阶|黑色色阶|高光色调|阴影色调|色彩效果|颗粒效果|胶片模拟|动态范围|鲜明度|对比度|饱和度|清晰度|去朦胧|白平衡|曝光度|曝光|光感|高光|阴影|亮度|黑点|色温|色调|色彩|色相|明度|结构|纹理|锐度|锐化|降噪|晕影|暗角|颗粒|褪色|[RBHSL])\s*[:=]?\s*$/iu;

/**
 * Repairs common Chinese + English OCR confusables on photo-editing UI screenshots
 * while strictly preserving genuine minus signs, decimals, and compound shifts (e.g. -0.35 EV, R+2 B-4).
 */
export function cleanOcrTranscript(raw: string): string {
  return raw
    .normalize('NFKC')
    .split(/\r?\n/)
    .map(line => {
      let s = line.trim();
      if (!s) return '';
      // Remove stray quote marks Tesseract inserts across wide column gaps (e.g. '色温 +18 ”结构 -8')
      s = s.replace(/[“”‟″"`´]+(?=\s*[\u4e00-\u9fffA-Za-z])/gu, ' ');
      // Collapse OCR spaces inserted between adjacent CJK characters (e.g. "高 光 -28" -> "高光 -28")
      s = s.replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/gu, '$1');
      s = s.replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/gu, '$1');
      // Repair common chi_sim glyph confusions on photo-editing UI labels
      s = s.replace(/自然[物饱][和合]度/gu, '自然饱和度');
      s = s.replace(/(?<!自然)(?:物和度|饱合度)/gu, '饱和度');
      s = s.replace(/[栖检楼]色(?=\s*[:：]?\s*(?:hsl|色相|饱和|明度|[hsl]\b))/giu, '橙色');
      // Convert dash-like Unicode glyphs right before numbers into ASCII '-'
      s = s.replace(/[—–−―﹣－~∼][ \t]*(?=\d|\.\d)/g, '-');
      // Convert OCR-misread Chinese '一' (U+4E00) acting as a minus sign after parameter names/separators/channels
      s = s.replace(
        /((?:[:=\s]|[RBHSL]|曝光|鲜明度|光感|高光|阴影|对比度|亮度|黑点|色阶|色温|色调|饱和度|清晰度|纹理|去朦胧|结构|锐度|锐化|颗粒|晕影|暗角|色相|明度|色彩|补偿))[ \t]*一[ \t]*(?=\d+(?:\.\d+)?(?![个张点些样致般步次下直起定片组套条]))/giu,
        '$1-',
      );
      if (KNOWN_PARAM_CUE.test(s.split(/一\s*\d/)[0] ?? '')) {
        s = s.replace(/一[ \t]*(?=\d+(?:\.\d+)?(?:\s*(?:ev|k|%|档|格))?(?:\s|$))/giu, '-');
      }
      // Fix OCR 'O'/'o' misread for leading zero in decimals like "-O.35 EV" or "+o.5"
      s = s.replace(/(?<=[+-]|\s|:)[Oo]\.(\d+)/g, '0.$1');
      // Fix comma misread for decimal dot in EV/decimal adjustments like "-0,35 EV"
      s = s.replace(/([+-]?\d+),(\d+)(?=\s*(?:ev\b|档|格)|\b)/gi, '$1.$2');
      // Tighten space between +/- sign and digits ("- 0.35" -> "-0.35", "R + 2 B - 4" -> "R+2 B-4")
      s = s.replace(/\b([RBHSL])[ \t]*([+-])[ \t]*(\d)/gi, '$1$2$3');
      s = s.replace(/(^|[:=\s])([+-])[ \t]+(\d)/g, '$1$2$3');
      // Normalize Fujifilm DR spacing ("DR 400" -> "DR400")
      s = s.replace(/\bDR[ \t]+(100|200|400)\b/gi, 'DR$1');
      return s;
    })
    .filter(Boolean)
    .join('\n');
}

async function ensureWorker(onProgress?: (info: LocalOcrProgress) => void): Promise<TesseractWorker> {
  if (warmWorker) {
    modelCachedInSession = true;
    scheduleIdleRelease();
    return warmWorker;
  }

  onProgress?.({ phase: 'engine', message: '正在加载本机 OCR 引擎…', percent: 6 });
  const { createWorker, OEM, PSM } = await import('tesseract.js');

  const origin = window.location.origin;
  activeProgressCallback = (status: string, progress: number) => {
    const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
    if (status.includes('traineddata')) {
      onProgress?.({
        phase: 'model',
        message: modelCachedInSession
          ? `正在读取本机缓存字库（${pct}%）…`
          : `正在准备中英文字库（${pct}% · 缓存后可断网复用）…`,
        percent: 10 + Math.round(pct * 0.25),
      });
    } else if (status.includes('core') || status.includes('initializing')) {
      onProgress?.({
        phase: 'engine',
        message: '正在初始化 WebAssembly 识别核心…',
        percent: 8 + Math.round(pct * 0.15),
      });
    }
  };

  const worker = await createWorker(['chi_sim', 'eng'], OEM.LSTM_ONLY, {
    workerPath: new URL(assetUrl('ocr/worker.min.js'), origin).href,
    workerBlobURL: false,
    corePath: new URL(assetUrl('ocr/core'), origin).href,
    langPath: new URL(assetUrl('ocr/lang'), origin).href,
    cacheMethod: 'write',
    gzip: true,
    errorHandler: () => {},
    logger: message => {
      if (typeof message?.status === 'string' && typeof message?.progress === 'number') {
        activeProgressCallback?.(message.status, message.progress);
      }
    },
  });

  await worker.setParameters({
    tessedit_pageseg_mode: PSM.AUTO,
    preserve_interword_spaces: '1',
  });

  activeProgressCallback = undefined;
  warmWorker = worker;
  scheduleIdleRelease();
  return worker;
}

export async function extractParamsViaLocalOcr(
  images: StoredImage[],
  options: {
    signal?: AbortSignal;
    onProgress?: (info: LocalOcrProgress) => void;
  } = {},
): Promise<LocalOcrBatchResult> {
  const { signal, onProgress } = options;
  const targets = images.filter(img => img.kind !== 'palette');
  if (!targets.length) {
    throw new Error('请先添加至少一张教程截图。');
  }

  const throwIfAborted = () => {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
  };

  const hadWarmCache = modelCachedInSession;
  let worker: TesseractWorker;

  const onAbort = () => {
    activeProgressCallback = undefined;
    setTimeout(() => { void releaseWorkerNow(); }, 0);
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    throwIfAborted();
    worker = await ensureWorker(onProgress);
    throwIfAborted();
    modelCachedInSession = true;

    const perImageText: { imageId: string; name: string; text: string }[] = [];
    const failedImages: string[] = [];

    for (let index = 0; index < targets.length; index++) {
      throwIfAborted();
      const target = targets[index];
      const basePercent = 35 + Math.round((index / targets.length) * 60);

      onProgress?.({
        phase: 'preprocess',
        message: `正在增强第 ${index + 1} / ${targets.length} 张截图对比度…`,
        percent: basePercent,
        currentImage: index + 1,
        totalImages: targets.length,
      });

      let processedCanvas: HTMLCanvasElement;
      try {
        processedCanvas = await preprocessScreenshotForOcr(resolveImageUrl(target.dataUrl));
      } catch {
        failedImages.push(target.name || `第 ${index + 1} 张图片`);
        continue;
      }

      throwIfAborted();
      activeProgressCallback = (status: string, progress: number) => {
        if (status === 'recognizing text') {
          onProgress?.({
            phase: 'recognize',
            message: `正在本机识别第 ${index + 1} / ${targets.length} 张截图文字（${Math.round(progress * 100)}%）…`,
            percent: Math.min(98, basePercent + Math.round((progress * 60) / targets.length)),
            currentImage: index + 1,
            totalImages: targets.length,
          });
        }
      };

      try {
        const { PSM } = await import('tesseract.js');
        const pngDataUrl = processedCanvas.toDataURL('image/png');
        throwIfAborted();
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' });
        throwIfAborted();
        const pass1 = await worker.recognize(pngDataUrl);
        throwIfAborted();
        let cleaned = cleanOcrTranscript(pass1.data.text ?? '');
        const pass1Count = cleaned ? parseNoteLocally(cleaned).groups.reduce((sum, g) => sum + g.params.length, 0) : 0;

        // If PSM.AUTO found text blocks (not a pure scenery photo) yet missed sparse UI parameter rows, run PSM.SINGLE_BLOCK
        if (cleaned && pass1Count < 4) {
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
          throwIfAborted();
          const pass2 = await worker.recognize(pngDataUrl);
          throwIfAborted();
          const cleaned2 = cleanOcrTranscript(pass2.data.text ?? '');
          const pass2Count = cleaned2 ? parseNoteLocally(cleaned2).groups.reduce((sum, g) => sum + g.params.length, 0) : 0;
          if (pass2Count > pass1Count) {
            cleaned = cleaned2;
          } else if (cleaned2 && cleaned2 !== cleaned) {
            cleaned = `${cleaned}\n${cleaned2}`;
          }
        }

        if (cleaned) {
          perImageText.push({ imageId: target.id, name: target.name, text: cleaned });
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        failedImages.push(target.name || `第 ${index + 1} 张图片`);
      } finally {
        activeProgressCallback = undefined;
      }
    }

    scheduleIdleRelease();

    if (!perImageText.length && failedImages.length === targets.length) {
      throw new Error(`无法读取截图（${failedImages.join('、')}），请更换清晰图片或手动输入参数。`);
    }

    const rawText = perImageText.map(item => item.text).join('\n');
    const extracted = parseNoteLocally(rawText);

    return {
      extracted,
      rawText,
      perImageText,
      failedImages,
      fromOfflineCache: hadWarmCache,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    activeProgressCallback = undefined;
  }
}
