import { flushSync } from 'react-dom';
import { SOURCE_APP_META, type ColorMemo, type StoredImage } from '../types/memo';

const BASE_PREFIX = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export function assetUrl(path: string): string {
  return `${BASE_PREFIX}${path.replace(/^\/+/, '')}`;
}

const SAMPLE_JPG_PATTERN = /^\/samples\/([\w-]+)\.jpe?g$/i;

function useCompactSample(): boolean {
  return typeof window !== 'undefined' && window.innerWidth <= 650 && (window.devicePixelRatio || 1) <= 1.5;
}

export function samplePhotoUrl(name: string): string {
  return assetUrl(`samples/${name}${useCompactSample() ? '-640' : ''}.webp`);
}

export function resolveImageUrl(dataUrl: string): string {
  const sampleMatch = SAMPLE_JPG_PATTERN.exec(dataUrl);
  if (sampleMatch) return samplePhotoUrl(sampleMatch[1]);
  return dataUrl.startsWith('/samples/') ? assetUrl(dataUrl) : dataUrl;
}

export function sampleThumbUrl(name: string): string {
  return assetUrl(`samples/${name}-240.webp`);
}

export function memoViewTransitionName(id: string): string {
  return 'memo-' + id.replace(/[^a-zA-Z0-9-]/gu, char => '_' + char.codePointAt(0)!.toString(16) + '_');
}

let displayTransitions: boolean | undefined;

export function canTransitionDisplay(): boolean {
  if (displayTransitions !== undefined) return displayTransitions;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;display:block;transition:display 1s;transition-behavior:allow-discrete';
  document.body.append(probe);
  try {
    void getComputedStyle(probe).display;
    probe.style.display = 'none';
    displayTransitions = getComputedStyle(probe).display !== 'none' &&
      probe.getAnimations().some(animation => 'transitionProperty' in animation && animation.transitionProperty === 'display');
    return displayTransitions;
  } finally {
    probe.remove();
  }
}

export function openModalDialog(dialog: HTMLDialogElement): void {
  if (dialog.open) return;
  dialog.removeAttribute('data-closing');
  dialog.inert = false;
  dialog.returnValue = '';
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
}

function supportsNativeDialogExit(): boolean {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

async function waitForDialogAnimations(dialog: HTMLDialogElement): Promise<void> {
  void getComputedStyle(dialog).opacity;
  void getComputedStyle(dialog, '::backdrop').opacity;
  const animations = dialog.getAnimations({ subtree: true }).filter(animation =>
    animation.effect instanceof KeyframeEffect && animation.effect.target === dialog &&
      animation.effect.getComputedTiming().endTime !== Infinity,
  );
  if (!animations.length) return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled(animations.map(animation => animation.finished)),
      new Promise(resolve => { timeout = setTimeout(resolve, 1500); }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export async function closeTopLayer(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open || dialog.hasAttribute('data-closing')) return;
  const nativeExit = supportsNativeDialogExit();
  dialog.setAttribute('data-closing', '');
  dialog.inert = true;
  if (!nativeExit) await waitForDialogAnimations(dialog);
  if (dialog.open && dialog.hasAttribute('data-closing')) dialog.close();
}

export function attachDialogBehaviors(dialog: HTMLDialogElement, options: { onClose?: () => void; allowDismiss?: () => boolean } = {}): () => void {
  let active = true;
  const requestClose = () => {
    if (dialog.open && !dialog.hasAttribute('data-closing') && options.allowDismiss?.() !== false) void closeTopLayer(dialog);
  };
  const cancel = (event: Event) => {
    event.preventDefault();
    requestClose();
  };
  const closed = async () => {
    dialog.returnValue = '';
    if (dialog.hasAttribute('data-closing') && supportsNativeDialogExit()) {
      // Keep the element mounted while the native top-layer transition finishes.
      await waitForDialogAnimations(dialog);
    }
    if (!active || dialog.open) return;
    dialog.removeAttribute('data-closing');
    dialog.inert = false;
    options.onClose?.();
  };
  dialog.addEventListener('cancel', cancel);
  dialog.addEventListener('close', closed);

  let outsidePointer: number | undefined;
  const isOutside = (event: PointerEvent) => {
    const { top, right, bottom, left } = dialog.getBoundingClientRect();
    return event.target === dialog &&
      (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom);
  };
  const pointerDown = (event: PointerEvent) => {
    if (event.isPrimary) outsidePointer = event.button === 0 && isOutside(event) ? event.pointerId : undefined;
  };
  const pointerUp = (event: PointerEvent) => {
    if (event.pointerId !== outsidePointer) return;
    outsidePointer = undefined;
    if (isOutside(event)) requestClose();
  };
  const pointerCancel = (event: PointerEvent) => {
    if (event.pointerId === outsidePointer) outsidePointer = undefined;
  };
  if (dialog.getAttribute('closedby') === 'any' && !('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('pointerdown', pointerDown);
    dialog.addEventListener('pointerup', pointerUp);
    dialog.addEventListener('pointercancel', pointerCancel);
  }

  return () => {
    active = false;
    dialog.removeEventListener('cancel', cancel);
    dialog.removeEventListener('close', closed);
    dialog.removeEventListener('pointerdown', pointerDown);
    dialog.removeEventListener('pointerup', pointerUp);
    dialog.removeEventListener('pointercancel', pointerCancel);
  };
}

let activeTransition: ViewTransition | undefined;

export function runWithViewTransition(
  fn: () => void,
  focusTarget?: HTMLElement | null,
  captureRoot: boolean | 'layout' = false,
): void {
  const focus = () => focusTarget?.focus({ preventScroll: true });
  const root = document.documentElement;
  if (!document.startViewTransition || !matchMedia('(prefers-reduced-motion: no-preference)').matches || document.hidden) {
    fn();
    focus();
    return;
  }

  activeTransition?.skipTransition();
  root.toggleAttribute('data-theme-switching', captureRoot === true);
  root.toggleAttribute('data-density-switching', captureRoot === 'layout');
  const transition = document.startViewTransition(() => {
    flushSync(fn);
    focus();
  });
  activeTransition = transition;
  void transition.ready.catch(() => {});
  void transition.updateCallbackDone.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    if (activeTransition === transition) {
      activeTransition = undefined;
      root.removeAttribute('data-theme-switching');
      root.removeAttribute('data-density-switching');
    }
  });
}

export function imageFilesFromClipboard(clipboard: DataTransfer): File[] {
  const fromItems = Array.from(clipboard.items).flatMap(item => {
    const file = item.kind === 'file' && item.type.startsWith('image/') ? item.getAsFile() : null;
    return file ? [file] : [];
  });
  return fromItems.length ? fromItems : Array.from(clipboard.files).filter(file => file.type.startsWith('image/'));
}

export function formatMemo(memo: ColorMemo, { paramsOnly = false } = {}): string {
  const groups = memo.groups.map(group => [group.groupName, ...group.params.map(param =>
    param.key + '：' + param.value + (param.hint ? '（' + param.hint + '）' : ''))].join('\n'));
  if (paramsOnly) return groups.join('\n\n');
  return [memo.title, SOURCE_APP_META[memo.sourceApp].label, memo.tags.map(tag => '#' + tag).join(' '),
    ...groups,
    memo.note ? '备注\n' + memo.note : '',
  ].filter(Boolean).join('\n\n');
}

function isCrossOriginUrl(url: string): boolean {
  if (/^(?:data|blob):/i.test(url)) return false;
  try {
    return new URL(url, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

export function loadImage(url: string, crossOrigin?: 'anonymous'): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (crossOrigin && isCrossOriginUrl(url)) image.crossOrigin = crossOrigin;
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取图片，请检查图片格式或重新选择。'));
    image.src = url;
  });
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function encodeCanvas(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成图像，请重试。')), type, quality);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('无法读取图片文件。'));
    reader.readAsDataURL(blob);
  });
}

export async function compressImageFile(file: File, maxEdge = 1600, quality = 0.86): Promise<StoredImage> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    const width = canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('当前浏览器无法压缩图片。');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const blob = await encodeCanvas(canvas, 'image/jpeg', quality);
    return { id: crypto.randomUUID(), dataUrl: await blobToDataUrl(blob), name: file.name || '剪贴板截图', width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function parseParamNumber(value: string): { numeric: number; unit: string; fractional: boolean } | undefined {
  const normalized = value.trim().normalize('NFKC').replace(/^[−–]/, '-');
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:\/(\d+))?\s*(ev|k|%|档|格)?$/i.exec(normalized);
  if (!match) return;

  const numeric = Number(match[1]) / Number(match[2] ?? 1);
  if (Number.isFinite(numeric)) {
    return { numeric, unit: match[3]?.toLowerCase() ?? '', fractional: Boolean(match[2]) || match[1].includes('.') };
  }
}

export function analyzeParamValue(value: string): { polarity: 'positive' | 'negative' | 'neutral'; magnitude: number } {
  const parsed = parseParamNumber(value);
  if (!parsed?.numeric || parsed.unit === 'k') return { polarity: 'neutral', magnitude: 0 };
  const { numeric, unit, fractional } = parsed;
  const absolute = Math.abs(numeric);
  const scale = (unit === 'ev' || fractional) && absolute <= 5 ? 20 : 1;
  return { polarity: numeric > 0 ? 'positive' : 'negative', magnitude: Math.min(100, absolute * scale) };
}
