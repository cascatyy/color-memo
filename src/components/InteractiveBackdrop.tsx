import { useLayoutEffect, useRef } from 'react';

const GRID = 42;
const FIELD_RADIUS = 265;
const RIPPLE_DURATION = 660;
const REST = 0.04;
const TAU = Math.PI * 2;

interface Point {
  x: number;
  y: number;
  crosshair: boolean;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
}

function addMark(path: Path2D, x: number, y: number, crosshair: boolean) {
  if (crosshair) {
    path.moveTo(x - 3.5, y);
    path.lineTo(x + 3.5, y);
    path.moveTo(x, y - 3.5);
    path.lineTo(x, y + 3.5);
  } else {
    path.moveTo(x + 1.15, y);
    path.arc(x, y, 1.15, 0, TAU);
  }
}

export function InteractiveBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const surface = ref.current;
    const drawingContext = surface?.getContext('2d');
    if (!surface || !drawingContext) return;
    const canvas = surface;
    const context = drawingContext;

    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const motionAllowed = () => !reduced.matches && !document.hidden;
    const points: Point[] = [];
    const ripples: { x: number; y: number; started: number }[] = [];
    const cursor = { x: 0, y: 0, targetX: 0, targetY: 0, glow: 0, lastMove: -Infinity };
    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastFrame = 0;
    let staticDots = new Path2D();
    let staticCrosshairs = new Path2D();
    let quietDots = new Path2D();
    let ink = 'rgb(47 41 34 / 13%)';
    let vermilion = '#E63B2E';

    function drawLattice(dots: Path2D, crosshairs?: Path2D) {
      context.fillStyle = ink;
      context.fill(dots);
      if (crosshairs) {
        context.strokeStyle = ink;
        context.lineWidth = 1;
        context.stroke(crosshairs);
      }
    }

    function drawStatic() {
      context.clearRect(0, 0, width, height);
      if (motionAllowed()) drawLattice(staticDots, staticCrosshairs);
      else drawLattice(quietDots);
    }

    function frame(now: number) {
      rafId = 0;
      if (!motionAllowed()) {
        resetMotion();
        return;
      }
      const step = lastFrame ? Math.min(1.5, (now - lastFrame) / (1000 / 60)) : 1;
      lastFrame = now;
      // Let the lens fade back to the paper when the pointer comes to rest.
      const engaged = now - cursor.lastMove < 360;
      const follow = 1 - 0.76 ** step;
      cursor.x += (cursor.targetX - cursor.x) * follow;
      cursor.y += (cursor.targetY - cursor.y) * follow;
      cursor.glow += (Number(engaged) - cursor.glow) * (1 - 0.84 ** step);
      if (!engaged && cursor.glow < 0.003) cursor.glow = 0;

      context.clearRect(0, 0, width, height);
      if (cursor.glow) {
        const aura = context.createRadialGradient(cursor.x, cursor.y, 0, cursor.x, cursor.y, FIELD_RADIUS);
        aura.addColorStop(0, `${vermilion}26`);
        aura.addColorStop(0.45, `${vermilion}0c`);
        aura.addColorStop(1, `${vermilion}00`);
        context.globalAlpha = cursor.glow;
        context.fillStyle = aura;
        context.fillRect(cursor.x - FIELD_RADIUS, cursor.y - FIELD_RADIUS, FIELD_RADIUS * 2, FIELD_RADIUS * 2);
        context.strokeStyle = vermilion;
        context.globalAlpha = cursor.glow * 0.22;
        context.beginPath();
        context.arc(cursor.x, cursor.y, 28 + 6 * (1 - cursor.glow), 0, TAU);
        context.stroke();
        context.globalAlpha = 1;
      }

      const dots = new Path2D();
      const crosshairs = new Path2D();
      const filaments = new Path2D();
      const highlights: { mark: Path2D; crosshair: boolean; opacity: number }[] = [];
      const damping = 0.78 ** step;
      let moving = false;
      for (const point of points) {
        const x = point.x - cursor.x;
        const y = point.y - cursor.y;
        const distance = cursor.glow ? Math.hypot(x, y) : FIELD_RADIUS;
        const weight = cursor.glow * Math.max(0, 1 - distance / FIELD_RADIUS) ** 2;
        const force = 16 * weight / Math.max(22, distance);
        const targetX = (x - 0.24 * y) * force;
        const targetY = (y + 0.24 * x) * force;

        point.vx = (point.vx + (targetX - point.dx) * 0.12 * step) * damping;
        point.vy = (point.vy + (targetY - point.dy) * 0.12 * step) * damping;
        point.dx += point.vx * step;
        point.dy += point.vy * step;
        if (point.dx ** 2 + point.dy ** 2 >= REST ** 2 || point.vx ** 2 + point.vy ** 2 >= REST ** 2) {
          moving = true;
        } else if (!cursor.glow) {
          point.dx = point.dy = point.vx = point.vy = 0;
        }

        const drawX = point.x + point.dx;
        const drawY = point.y + point.dy;
        addMark(point.crosshair ? crosshairs : dots, drawX, drawY, point.crosshair);
        if (weight > 0.015) {
          const mark = new Path2D();
          addMark(mark, drawX, drawY, point.crosshair);
          highlights.push({ mark, crosshair: point.crosshair, opacity: Math.min(0.85, weight * 0.88) });
          if (point.crosshair && distance > 32 && distance < 155) {
            filaments.moveTo(cursor.x + (drawX - cursor.x) * 0.22, cursor.y + (drawY - cursor.y) * 0.22);
            filaments.lineTo(drawX, drawY);
          }
        }
      }
      drawLattice(dots, crosshairs);
      context.fillStyle = context.strokeStyle = vermilion;
      if (cursor.glow > 0.04) {
        context.globalAlpha = cursor.glow * 0.16;
        context.stroke(filaments);
      }
      for (const { mark, crosshair, opacity } of highlights) {
        context.globalAlpha = opacity;
        if (crosshair) context.stroke(mark);
        else context.fill(mark);
      }

      while (ripples.length && now - ripples[0].started >= RIPPLE_DURATION) ripples.shift();
      for (const ripple of ripples) {
        const progress = Math.max(0, (now - ripple.started) / RIPPLE_DURATION);
        const radius = 8 + 122 * (1 - (1 - progress) ** 2);
        context.globalAlpha = 0.46 * (1 - progress) ** 2;
        context.beginPath();
        context.arc(ripple.x, ripple.y, radius, 0, TAU);
        context.stroke();
      }
      context.globalAlpha = 1;

      if (engaged || cursor.glow || moving || ripples.length) wake();
      else {
        lastFrame = 0;
        drawStatic();
      }
    }

    function wake() {
      if (!rafId && motionAllowed()) rafId = requestAnimationFrame(frame);
    }

    function resetMotion() {
      cancelAnimationFrame(rafId);
      rafId = lastFrame = 0;
      cursor.glow = 0;
      cursor.lastMove = -Infinity;
      ripples.length = 0;
      for (const point of points) point.dx = point.dy = point.vx = point.vy = 0;
      drawStatic();
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      points.length = 0;
      staticDots = new Path2D();
      staticCrosshairs = new Path2D();
      quietDots = new Path2D();
      for (let row = 0, y = GRID / 2; y < height; row++, y += GRID) {
        for (let column = 0, x = GRID / 2; x < width; column++, x += GRID) {
          const crosshair = row % 3 === 0 && column % 3 === 0;
          points.push({ x, y, crosshair, dx: 0, dy: 0, vx: 0, vy: 0 });
          addMark(crosshair ? staticCrosshairs : staticDots, x, y, crosshair);
          addMark(quietDots, x, y, false);
        }
      }
      drawStatic();
    }

    function syncTheme() {
      const dark = root.dataset.theme === 'dark';
      ink = dark ? 'rgb(244 228 218 / 15%)' : 'rgb(47 41 34 / 13%)';
      vermilion = dark ? '#FF5242' : '#E63B2E';
      drawStatic();
    }

    function pointerMove(event: PointerEvent) {
      if (!event.isPrimary || event.pointerType === 'touch' || !motionAllowed() || document.querySelector('dialog[open]')) return;
      cursor.targetX = event.clientX;
      cursor.targetY = event.clientY;
      if (!cursor.glow) {
        cursor.x = cursor.targetX;
        cursor.y = cursor.targetY;
      }
      cursor.lastMove = performance.now();
      wake();
    }

    function pointerDown(event: PointerEvent) {
      if (!motionAllowed() || document.querySelector('dialog[open]')) return;
      ripples.push({ x: event.clientX, y: event.clientY, started: performance.now() });
      wake();
    }

    function pointerLeave() {
      cursor.lastMove = -Infinity;
    }

    const passive = { passive: true };
    const capturePointer = { passive: true, capture: true };
    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    syncTheme();
    resize();
    window.addEventListener('resize', resize, passive);
    window.addEventListener('pointermove', pointerMove, passive);
    window.addEventListener('pointerdown', pointerDown, capturePointer);
    window.addEventListener('pointerleave', pointerLeave, passive);
    root.addEventListener('pointerleave', pointerLeave, passive);
    window.addEventListener('pointercancel', pointerLeave, passive);
    window.addEventListener('blur', pointerLeave);
    reduced.addEventListener('change', resetMotion);
    document.addEventListener('visibilitychange', resetMotion);

    return () => {
      cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointerleave', pointerLeave);
      root.removeEventListener('pointerleave', pointerLeave);
      window.removeEventListener('pointercancel', pointerLeave);
      window.removeEventListener('blur', pointerLeave);
      reduced.removeEventListener('change', resetMotion);
      document.removeEventListener('visibilitychange', resetMotion);
    };
  }, []);

  return <canvas ref={ref} className="optical-backdrop" aria-hidden="true" />;
}
