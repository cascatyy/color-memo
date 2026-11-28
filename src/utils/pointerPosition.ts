import { useEffect, useRef, type PointerEvent } from 'react';

const finePointer = '(any-hover: hover) and (any-pointer: fine)';
const reduceMotion = '(prefers-reduced-motion: reduce)';

export function usePointerPosition<T extends HTMLElement>(
  update: (element: T, x: number, y: number) => void,
  reset?: (element: T) => void,
  allowReducedMotion = false,
) {
  const tracking = useRef<{ rect?: DOMRect; stop: () => void }>(null);
  const queries = useRef<{ pointer: MediaQueryList; motion: MediaQueryList }>(null);

  useEffect(() => () => tracking.current?.stop(), []);

  function onPointerMove(event: PointerEvent<T>) {
    if (!event.isPrimary || event.pointerType === 'touch') return;
    const { pointer, motion } = queries.current ??= {
      pointer: matchMedia(finePointer), motion: matchMedia(reduceMotion),
    };
    if (!pointer.matches || (!allowReducedMotion && motion.matches)) return;

    const element = event.currentTarget;
    if (!tracking.current) {
      const invalidate = () => { if (tracking.current) tracking.current.rect = undefined; };
      const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(invalidate);
      const stop = () => {
        tracking.current = null;
        observer?.disconnect();
        window.removeEventListener('scroll', invalidate, true);
        window.removeEventListener('resize', invalidate);
        window.removeEventListener('blur', stop);
        pointer.removeEventListener('change', stop);
        if (!allowReducedMotion) motion.removeEventListener('change', stop);
        reset?.(element);
      };
      tracking.current = { stop };
      observer?.observe(element);
      window.addEventListener('scroll', invalidate, { passive: true, capture: true });
      window.addEventListener('resize', invalidate, { passive: true });
      window.addEventListener('blur', stop);
      pointer.addEventListener('change', stop);
      if (!allowReducedMotion) motion.addEventListener('change', stop);
    }

    const rect = tracking.current.rect ??= element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    update(element, x, y);
  }

  const stop = () => tracking.current?.stop();
  return { onPointerMove, onPointerLeave: stop, onPointerCancel: stop };
}

export function useSpotlight() {
  return usePointerPosition((element, x, y) => {
    element.style.setProperty('--mouse-x', `${x * 100}%`);
    element.style.setProperty('--mouse-y', `${y * 100}%`);
    element.setAttribute('data-spotlighting', '');
  }, element => element.removeAttribute('data-spotlighting'), true);
}
