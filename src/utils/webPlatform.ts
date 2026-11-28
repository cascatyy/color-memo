import { flushSync } from 'react-dom';
import type { StoredImage } from '../types/memo';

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
  dialog.returnValue = '';
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
}

async function waitForDialogAnimations(dialog: HTMLDialogElement): Promise<void> {
  void getComputedStyle(dialog).opacity;
  void getComputedStyle(dialog, '::backdrop').opacity;
  const animations = dialog.getAnimations({ subtree: true }).filter(animation =>
    animation.effect instanceof KeyframeEffect && animation.effect.target === dialog &&
      animation.effect.getComputedTiming().endTime !== Infinity,
  );
  if (!animations.length) return;
  await Promise.race([
    Promise.allSettled(animations.map(animation => animation.finished)),
    new Promise(resolve => setTimeout(resolve, 1500)),
  ]);
}

export async function closeTopLayer(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open || dialog.hasAttribute('data-closing')) return;
  if (window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay()) {
    dialog.close();
    return;
  }

  dialog.setAttribute('data-closing', '');
  await waitForDialogAnimations(dialog);
  if (dialog.open) dialog.close();
}

export function attachDialogBehaviors(dialog: HTMLDialogElement, options: { onClose?: () => void } = {}): () => void {
  let active = true;
  const cancel = (event: Event) => {
    event.preventDefault();
    void closeTopLayer(dialog);
  };
  const closed = async () => {
    dialog.returnValue = '';
    dialog.removeAttribute('data-closing');
    await waitForDialogAnimations(dialog);
    if (active && !dialog.open) options.onClose?.();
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
    if (isOutside(event)) void closeTopLayer(dialog);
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

export function runWithViewTransition(fn: () => void, focusTarget?: HTMLElement | null): void {
  const focus = () => focusTarget?.focus({ preventScroll: true });
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) {
    fn();
    focus();
    return;
  }

  activeTransition?.skipTransition();
  const transition = document.startViewTransition(() => {
    flushSync(fn);
    focus();
  });
  activeTransition = transition;
  void transition.ready.catch(() => {});
  void transition.updateCallbackDone.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    if (activeTransition === transition) activeTransition = undefined;
  });
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取图片，请检查图片格式或重新选择。'));
    image.src = url;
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
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('图片压缩失败。')), 'image/jpeg', quality);
    });
    return { id: crypto.randomUUID(), dataUrl: await blobToDataUrl(blob), name: file.name || '剪贴板截图', width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function analyzeParamValue(value: string): { polarity: 'positive' | 'negative' | 'neutral'; magnitude: number } {
  const normalized = value.trim().replace(/^[−–－]/, '-').replace(/^＋/, '+');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) return { polarity: 'neutral', magnitude: 0 };

  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric === 0) return { polarity: 'neutral', magnitude: 0 };
  const absolute = Math.abs(numeric);
  const scale = normalized.includes('.') && absolute <= 5 ? 20 : 1;
  return { polarity: numeric > 0 ? 'positive' : 'negative', magnitude: Math.min(100, absolute * scale) };
}
