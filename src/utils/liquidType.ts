import { useCallback, useEffect, useId, useRef } from 'react';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Optical darkroom liquid typography refraction (SVG feTurbulence + feDisplacementMap).
 * Zero WebGL contexts; activates only on pointer movement or explicit pulse and settles
 * cleanly to zero idle rAF with the SVG filter removed at rest.
 */
export function useLiquidType<T extends HTMLElement>() {
  const targetRef = useRef<T>(null);
  const rawId = useId();
  const filterId = 'liquid-type-' + rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const triggerRef = useRef<(impulse?: number) => void>(undefined);

  useEffect(() => {
    const element = targetRef.current;
    if (!element) return;

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const coarse = matchMedia('(pointer: coarse)');
    if (reduced.matches || coarse.matches) return;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none;overflow:hidden';

    const defs = document.createElementNS(SVG_NS, 'defs');
    const filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = filterId;
    filter.setAttribute('x', '-10%');
    filter.setAttribute('y', '-20%');
    filter.setAttribute('width', '120%');
    filter.setAttribute('height', '140%');

    const turb = document.createElementNS(SVG_NS, 'feTurbulence');
    turb.setAttribute('type', 'fractalNoise');
    turb.setAttribute('baseFrequency', '0.015 0.036');
    turb.setAttribute('numOctaves', '2');
    turb.setAttribute('seed', '7');
    turb.setAttribute('result', 'noise');

    const disp = document.createElementNS(SVG_NS, 'feDisplacementMap');
    disp.setAttribute('in', 'SourceGraphic');
    disp.setAttribute('in2', 'noise');
    disp.setAttribute('scale', '0');
    disp.setAttribute('xChannelSelector', 'R');
    disp.setAttribute('yChannelSelector', 'G');

    filter.append(turb, disp);
    defs.append(filter);
    svg.append(defs);
    document.body.append(svg);

    let rafId = 0;
    let lastTime = 0;
    let phase = 0;
    let energy = 0;
    let current = 0;
    let prevX = 0;
    let prevY = 0;
    let tracking = false;
    let filterApplied = false;

    const clearFilter = () => {
      if (filterApplied) {
        element.style.filter = '';
        filterApplied = false;
      }
      disp.setAttribute('scale', '0');
    };

    const stop = () => {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
      energy = 0;
      current = 0;
      tracking = false;
      clearFilter();
    };

    const frame = (now: number) => {
      rafId = 0;
      if (reduced.matches || document.hidden) {
        stop();
        return;
      }
      const dt = lastTime ? Math.min(48, now - lastTime) : 16.67;
      lastTime = now;
      const step = dt / 16.67;

      energy *= 0.89 ** step;
      current += (energy - current) * (1 - 0.72 ** step);
      phase += 0.055 * step;

      if (current < 0.06 && energy < 0.06) {
        current = 0;
        energy = 0;
        lastTime = 0;
        clearFilter();
        return;
      }

      if (!filterApplied) {
        element.style.filter = `url(#${filterId})`;
        filterApplied = true;
      }
      const fx = 0.012 + Math.sin(phase * 0.9) * 0.004 + current * 0.0005;
      const fy = 0.032 + Math.cos(phase * 1.15) * 0.008;
      turb.setAttribute('baseFrequency', `${fx.toFixed(4)} ${fy.toFixed(4)}`);
      disp.setAttribute('scale', current.toFixed(2));
      rafId = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (!rafId && !reduced.matches && !document.hidden) {
        rafId = requestAnimationFrame(frame);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || reduced.matches) return;
      if (!tracking) {
        tracking = true;
        prevX = event.clientX;
        prevY = event.clientY;
        energy = Math.max(energy, 7.5);
        wake();
        return;
      }
      const speed = Math.hypot(event.clientX - prevX, event.clientY - prevY);
      prevX = event.clientX;
      prevY = event.clientY;
      energy = Math.min(18, Math.max(energy, 4 + speed * 0.42));
      wake();
    };

    const onPointerLeave = () => {
      tracking = false;
    };

    const onMotionChange = () => {
      if (reduced.matches) stop();
    };

    triggerRef.current = (impulse = 11.5) => {
      if (reduced.matches || coarse.matches || document.hidden) return;
      energy = Math.min(18, Math.max(energy, impulse));
      wake();
    };

    element.addEventListener('pointermove', onPointerMove, { passive: true });
    element.addEventListener('pointerleave', onPointerLeave);
    reduced.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onMotionChange);

    return () => {
      triggerRef.current = undefined;
      stop();
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerleave', onPointerLeave);
      reduced.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onMotionChange);
      svg.remove();
    };
  }, [filterId]);

  const pulse = useCallback((impulse?: number) => {
    triggerRef.current?.(impulse);
  }, []);

  return { ref: targetRef, pulse };
}
