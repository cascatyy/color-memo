import { useLayoutEffect, useRef } from 'react';

const GRID = 42;
const FIELD_RADIUS = 285;
const RIPPLE_DURATION = 1750;
const TRAIL_DURATION = 540;
const MAX_TRAIL = 34;
const MAX_RIBBONS = 56;
const RIBBON_HISTORY = 22;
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

interface Ripple {
  x: number;
  y: number;
  started: number;
  duration: number;
  maxRadius: number;
  alpha: number;
  push: number;
  color: string;
  gen: number;
  reflectedLeft: boolean;
  reflectedRight: boolean;
  reflectedTop: boolean;
  reflectedBottom: boolean;
}

interface BouncePulse {
  x: number;
  y: number;
  nx: number;
  ny: number;
  started: number;
  color: string;
}

interface TrailNode {
  x: number;
  y: number;
  born: number;
  speed: number;
}

interface BouncingRibbon {
  x: number;
  y: number;
  vx: number;
  vy: number;
  swayFreq: number;
  swayAmp: number;
  swayPhase: number;
  started: number;
  life: number;
  color: string;
  width: number;
  droplet: boolean;
  bounces: number;
  history: { x: number; y: number }[];
}

interface Palette {
  ink: string;
  axis: string;
  vermilion: string;
  amber: string;
  silver: string;
  bloomAlpha: number;
}

function addMark(path: Path2D, x: number, y: number, crosshair: boolean, scale = 1) {
  if (crosshair) {
    const arm = 3.5 * scale;
    path.moveTo(x - arm, y);
    path.lineTo(x + arm, y);
    path.moveTo(x, y - arm);
    path.lineTo(x, y + arm);
  } else {
    const r = 1.15 * scale;
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, TAU);
  }
}

export function InteractiveBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const surface = ref.current;
    const drawingContext = surface?.getContext('2d');
    if (!surface || !drawingContext) return;
    const canvas = surface;
    const ctx = drawingContext;

    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const motionAllowed = () => !reduced.matches && !document.hidden;

    const points: Point[] = [];
    const ripples: Ripple[] = [];
    const bouncePulses: BouncePulse[] = [];
    const trail: TrailNode[] = [];
    const ribbons: BouncingRibbon[] = [];

    const cursor = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      vx: 0,
      vy: 0,
      speed: 0,
      glow: 0,
      angle: 0,
      phase: 0,
      lastMove: -Infinity,
    };

    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastFrame = 0;
    let lastScrollY = window.scrollY;
    let staticDots = new Path2D();
    let staticCrosshairs = new Path2D();
    let quietDots = new Path2D();

    let palette: Palette = {
      ink: 'rgb(47 41 34 / 13%)',
      axis: 'rgb(47 41 34 / 24%)',
      vermilion: '#D42F22',
      amber: '#C87928',
      silver: '#6E6459',
      bloomAlpha: 0.16,
    };

    // Restrained 2-color Leica editorial spectrum (Vermilion + Film Amber + Archival Ink)
    const spectrum = () => [palette.vermilion, palette.amber, palette.vermilion, palette.silver];

    function drawLattice(dots: Path2D, crosshairs?: Path2D) {
      ctx.fillStyle = palette.ink;
      ctx.fill(dots);
      if (crosshairs) {
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 1;
        ctx.stroke(crosshairs);
      }
    }

    function drawStatic() {
      ctx.clearRect(0, 0, width, height);
      if (motionAllowed()) drawLattice(staticDots, staticCrosshairs);
      else drawLattice(quietDots);
    }

    function spawnWallPulse(x: number, y: number, nx: number, ny: number, color: string, now: number) {
      if (bouncePulses.length > 36) bouncePulses.shift();
      bouncePulses.push({ x, y, nx, ny, started: now, color });
    }

    // 1. Rotating Vectorscope / Polar Coordinate System around cursor
    function drawRotatingCoordinateSystem() {
      if (cursor.glow <= 0.015) return;
      const g = cursor.glow;
      const breath = Math.min(18, cursor.speed * 0.65);
      const rInner = 30 + breath * 0.35;
      const rOuter = 64 + breath * 0.9;
      const axisLen = 96 + breath * 1.4;

      ctx.save();
      ctx.translate(cursor.x, cursor.y);

      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, FIELD_RADIUS * 0.85);
      grad.addColorStop(0, palette.vermilion);
      grad.addColorStop(0.38, `${palette.amber}55`);
      grad.addColorStop(1, `${palette.amber}00`);
      ctx.globalAlpha = g * palette.bloomAlpha;
      ctx.fillStyle = grad;
      ctx.fillRect(-FIELD_RADIUS, -FIELD_RADIUS, FIELD_RADIUS * 2, FIELD_RADIUS * 2);

      // Rotating orthogonal coordinate axes with calibrated ticks
      ctx.save();
      ctx.rotate(cursor.angle);
      ctx.strokeStyle = palette.axis;
      ctx.lineWidth = 1;
      ctx.globalAlpha = g * 0.65;
      ctx.beginPath();
      ctx.moveTo(-axisLen, 0);
      ctx.lineTo(-10, 0);
      ctx.moveTo(10, 0);
      ctx.lineTo(axisLen, 0);
      ctx.moveTo(0, -axisLen);
      ctx.lineTo(0, -10);
      ctx.moveTo(0, 10);
      ctx.lineTo(0, axisLen);
      for (const d of [28, 46, 64, 82]) {
        const t = d === 64 ? 4.5 : 2.5;
        ctx.moveTo(d, -t); ctx.lineTo(d, t);
        ctx.moveTo(-d, -t); ctx.lineTo(-d, t);
        ctx.moveTo(-t, d); ctx.lineTo(t, d);
        ctx.moveTo(-t, -d); ctx.lineTo(t, -d);
      }
      ctx.stroke();

      ctx.strokeStyle = palette.vermilion;
      ctx.globalAlpha = g * 0.42;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, rInner, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Counter-rotating spectral vectorscope arcs
      ctx.save();
      ctx.rotate(-cursor.angle * 0.68);
      const colors = spectrum();
      ctx.lineWidth = 1.35;
      for (let q = 0; q < 4; q++) {
        const start = q * (Math.PI * 0.5) + 0.16;
        const end = start + 1.05;
        ctx.strokeStyle = colors[q];
        ctx.globalAlpha = g * 0.66;
        ctx.beginPath();
        ctx.arc(0, 0, rOuter, start, end);
        ctx.stroke();

        const tipX = Math.cos(end) * rOuter;
        const tipY = Math.sin(end) * rOuter;
        ctx.fillStyle = colors[q];
        ctx.globalAlpha = g * 0.88;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 2.3, 0, TAU);
        ctx.fill();
      }

      ctx.rotate(Math.PI * 0.25);
      ctx.strokeStyle = palette.axis;
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = g * 0.3;
      ctx.beginPath();
      ctx.moveTo(-rOuter - 12, 0); ctx.lineTo(-rInner - 4, 0);
      ctx.moveTo(rInner + 4, 0); ctx.lineTo(rOuter + 12, 0);
      ctx.moveTo(0, -rOuter - 12); ctx.lineTo(0, -rInner - 4);
      ctx.moveTo(0, rInner + 4); ctx.lineTo(0, rOuter + 12);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // 2. Intersecting R / Y / C Harmonic Bezier Tone Curves + Curved Anchor Intersections
    function drawIntersectingCurves(
      now: number,
      anchors: { x: number; y: number; weight: number }[],
    ) {
      while (trail.length && now - trail[0].born > TRAIL_DURATION) trail.shift();

      if (trail.length >= 3) {
        const channels: { color: string; amp: number; freq: number; phase: number; width: number }[] = [
          { color: palette.vermilion, amp: 14, freq: 0.38, phase: 0, width: 1.6 },
          { color: palette.amber, amp: 12, freq: 0.34, phase: 2.09, width: 1.3 },
          { color: palette.silver, amp: 15, freq: 0.42, phase: 4.18, width: 1.1 },
        ];

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (const ch of channels) {
          const pts: { x: number; y: number; life: number }[] = [];
          for (let i = 0; i < trail.length; i++) {
            const node = trail[i];
            const prev = trail[Math.max(0, i - 1)];
            const next = trail[Math.min(trail.length - 1, i + 1)];
            const tx = next.x - prev.x;
            const ty = next.y - prev.y;
            const len = Math.hypot(tx, ty) || 1;
            const nx = -ty / len;
            const ny = tx / len;
            const life = Math.max(0, 1 - (now - node.born) / TRAIL_DURATION);
            const progress = i / (trail.length - 1);
            const env = Math.sin(progress * Math.PI) * life;
            const wave =
              Math.sin(i * ch.freq - cursor.phase * 2.4 + ch.phase) *
              ch.amp *
              env *
              (0.65 + Math.min(0.85, node.speed * 0.025));
            pts.push({ x: node.x + nx * wave, y: node.y + ny * wave, life });
          }

          ctx.strokeStyle = ch.color;
          for (let i = 1; i < pts.length - 1; i++) {
            const p0 = pts[i - 1];
            const p1 = pts[i];
            const p2 = pts[i + 1];
            const mx1 = (p0.x + p1.x) * 0.5;
            const my1 = (p0.y + p1.y) * 0.5;
            const mx2 = (p1.x + p2.x) * 0.5;
            const my2 = (p1.y + p2.y) * 0.5;
            ctx.globalAlpha = p1.life * p1.life * 0.72;
            ctx.lineWidth = Math.max(0.55, ch.width * p1.life);
            ctx.beginPath();
            ctx.moveTo(mx1, my1);
            ctx.quadraticCurveTo(p1.x, p1.y, mx2, my2);
            ctx.stroke();
          }
        }
      }

      if (cursor.glow > 0.04 && anchors.length) {
        const colors = spectrum();
        ctx.lineWidth = 1.05;
        for (let i = 0; i < anchors.length; i++) {
          const a = anchors[i];
          const dx = a.x - cursor.x;
          const dy = a.y - cursor.y;
          const midX = (cursor.x + a.x) * 0.5;
          const midY = (cursor.y + a.y) * 0.5;
          const bow = 0.28 * Math.sin(cursor.angle + i * 1.15);
          const cx = midX - dy * bow;
          const cy = midY + dx * bow;

          ctx.strokeStyle = colors[i % colors.length];
          ctx.globalAlpha = cursor.glow * Math.min(0.42, a.weight * 0.58);
          ctx.beginPath();
          ctx.moveTo(cursor.x + dx * 0.16, cursor.y + dy * 0.16);
          ctx.quadraticCurveTo(cx, cy, a.x, a.y);
          ctx.stroke();

          for (let j = i + 1; j < anchors.length; j++) {
            const b = anchors[j];
            if (Math.hypot(a.x - b.x, a.y - b.y) < GRID * 3.8) {
              const pmx = (a.x + b.x) * 0.5;
              const pmy = (a.y + b.y) * 0.5;
              const ctrlX = pmx + (cursor.x - pmx) * 0.32;
              const ctrlY = pmy + (cursor.y - pmy) * 0.32;
              ctx.strokeStyle = colors[(i + j) % colors.length];
              ctx.globalAlpha = cursor.glow * Math.min(0.28, (a.weight + b.weight) * 0.22);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.quadraticCurveTo(ctrlX, ctrlY, b.x, b.y);
              ctx.stroke();
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // 3. Multi-Line Chromatic Click Eruption with Elastic Viewport Boundary Rebound!
    function stepAndDrawBouncingRibbons(now: number, step: number) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const drag = 0.992 ** step;

      for (let i = ribbons.length - 1; i >= 0; i--) {
        const r = ribbons[i];
        const age = (now - r.started) / r.life;
        if (age < 0) continue;
        if (age >= 1) {
          ribbons.splice(i, 1);
          continue;
        }

        // Gentle perpendicular harmonic curve sway so flight paths weave gracefully
        const speed = Math.hypot(r.vx, r.vy) || 1;
        const sway = Math.sin(age * r.swayFreq + r.swayPhase) * r.swayAmp * step;
        const nx = -r.vy / speed;
        const ny = r.vx / speed;
        r.vx = (r.vx + nx * sway) * drag;
        r.vy = (r.vy + ny * sway) * drag;

        r.x += r.vx * step;
        r.y += r.vy * step;

        // Elastic rebound off left / right / top / bottom viewport walls!
        const restitution = 0.9;
        let hitX = false;
        let hitY = false;

        if (r.x <= 2) {
          r.x = 4 - r.x;
          r.vx = Math.abs(r.vx) * restitution;
          r.bounces++;
          hitX = true;
          spawnWallPulse(2, r.y, 1, 0, r.color, now);
        } else if (r.x >= width - 2) {
          r.x = 2 * (width - 2) - r.x;
          r.vx = -Math.abs(r.vx) * restitution;
          r.bounces++;
          hitX = true;
          spawnWallPulse(width - 2, r.y, -1, 0, r.color, now);
        }

        if (r.y <= 2) {
          r.y = 4 - r.y;
          r.vy = Math.abs(r.vy) * restitution;
          r.bounces++;
          hitY = true;
          spawnWallPulse(r.x, 2, 0, 1, r.color, now);
        } else if (r.y >= height - 2) {
          r.y = 2 * (height - 2) - r.y;
          r.vy = -Math.abs(r.vy) * restitution;
          r.bounces++;
          hitY = true;
          spawnWallPulse(r.x, height - 2, 0, -1, r.color, now);
        }

        // Record crisp corner vertex at bounce so the rebound angle reads unmistakably sharp & elastic
        if (hitX || hitY) {
          r.history.push({ x: Math.max(1, Math.min(width - 1, r.x)), y: Math.max(1, Math.min(height - 1, r.y)) });
          if (r.history.length > RIBBON_HISTORY) r.history.shift();
        }

        r.history.push({ x: r.x, y: r.y });
        if (r.history.length > RIBBON_HISTORY) r.history.shift();

        const fade = (1 - age) ** 1.35;
        const pts = r.history;
        if (pts.length < 2) continue;

        ctx.strokeStyle = r.color;
        for (let k = 1; k < pts.length; k++) {
          const frac = k / (pts.length - 1);
          const p0 = pts[k - 1];
          const p1 = pts[k];
          ctx.globalAlpha = fade * frac * frac * 0.88;
          ctx.lineWidth = Math.max(0.55, r.width * frac * (1 - age * 0.35));
          ctx.beginPath();
          if (k > 1) {
            const prev = pts[k - 2];
            const mx0 = (prev.x + p0.x) * 0.5;
            const my0 = (prev.y + p0.y) * 0.5;
            const mx1 = (p0.x + p1.x) * 0.5;
            const my1 = (p0.y + p1.y) * 0.5;
            ctx.moveTo(mx0, my0);
            ctx.quadraticCurveTo(p0.x, p0.y, mx1, my1);
          } else {
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
          }
          ctx.stroke();
        }

        // Crisp glowing tip droplet
        if (r.droplet) {
          ctx.fillStyle = r.color;
          ctx.globalAlpha = fade * 0.94;
          ctx.beginPath();
          ctx.arc(r.x, r.y, Math.max(1.2, r.width * 1.1 * (1 - age * 0.4)), 0, TAU);
          ctx.fill();
        }
      }

      // Wall collision rebound wave arcs (inward semi-circle bounce flash at impact edge)
      const PULSE_LIFE = 460;
      for (let i = bouncePulses.length - 1; i >= 0; i--) {
        const p = bouncePulses[i];
        const t = (now - p.started) / PULSE_LIFE;
        if (t >= 1) {
          bouncePulses.splice(i, 1);
          continue;
        }
        const eased = 1 - (1 - t) ** 2.4;
        const fade = (1 - t) ** 1.8;
        const radius = 6 + 44 * eased;
        const baseAngle = Math.atan2(p.ny, p.nx);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.35 * (1 - t * 0.5);
        ctx.globalAlpha = fade * 0.72;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, baseAngle - Math.PI * 0.48, baseAngle + Math.PI * 0.48);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function frame(now: number) {
      rafId = 0;
      if (!motionAllowed()) {
        resetMotion();
        return;
      }
      const step = lastFrame ? Math.min(1.5, (now - lastFrame) / (1000 / 60)) : 1;
      lastFrame = now;

      const engaged = now - cursor.lastMove < 760;
      const follow = 1 - 0.76 ** step;
      const prevX = cursor.x;
      const prevY = cursor.y;
      cursor.x += (cursor.targetX - cursor.x) * follow;
      cursor.y += (cursor.targetY - cursor.y) * follow;

      const instVx = (cursor.x - prevX) / Math.max(0.25, step);
      const instVy = (cursor.y - prevY) / Math.max(0.25, step);
      cursor.vx += (instVx - cursor.vx) * (1 - 0.72 ** step);
      cursor.vy += (instVy - cursor.vy) * (1 - 0.72 ** step);
      cursor.speed = Math.hypot(cursor.vx, cursor.vy);

      cursor.glow += (Number(engaged) - cursor.glow) * (1 - 0.85 ** step);
      if (!engaged && cursor.glow < 0.003) cursor.glow = 0;

      cursor.angle += (0.009 + Math.min(0.085, cursor.speed * 0.0036)) * step * Math.max(0.2, cursor.glow);
      cursor.phase += 0.045 * step;

      // Mirror-source wave reflection off viewport edges (authentic back-and-forth colliding waves!)
      for (let i = ripples.length - 1; i >= 0; i--) {
        if (now - ripples[i].started >= ripples[i].duration) ripples.splice(i, 1);
      }

      const spawnedReflections: Ripple[] = [];
      const activeRipples: { x: number; y: number; radius: number; alpha: number; push: number; color: string; gen: number }[] = [];

      for (const ripple of ripples) {
        const progress = (now - ripple.started) / ripple.duration;
        if (progress < 0) continue;
        // Linear-ish wave propagation speed feels much more authentic for wall reflections
        const eased = 1 - (1 - progress) ** 1.45;
        const fade = (1 - progress) ** 1.55;
        const radius = 8 + ripple.maxRadius * eased;

        activeRipples.push({
          x: ripple.x,
          y: ripple.y,
          radius,
          alpha: ripple.alpha * fade,
          push: ripple.push * fade,
          color: ripple.color,
          gen: ripple.gen,
        });

        // Spawn exact physics mirror-source reflected wave when wavefront strikes any viewport edge!
        if (ripple.gen < 2 && ripples.length + spawnedReflections.length < 24) {
          const nextAlpha = ripple.alpha * 0.62;
          const nextPush = ripple.push * 0.68;
          if (!ripple.reflectedLeft && ripple.x >= 0 && ripple.x - radius <= 0) {
            ripple.reflectedLeft = true;
            spawnedReflections.push({
              ...ripple,
              x: -ripple.x,
              alpha: nextAlpha,
              push: nextPush,
              gen: ripple.gen + 1,
              reflectedLeft: true,
              reflectedRight: false,
              reflectedTop: true,
              reflectedBottom: true,
            });
          }
          if (!ripple.reflectedRight && ripple.x <= width && ripple.x + radius >= width) {
            ripple.reflectedRight = true;
            spawnedReflections.push({
              ...ripple,
              x: 2 * width - ripple.x,
              alpha: nextAlpha,
              push: nextPush,
              gen: ripple.gen + 1,
              reflectedLeft: false,
              reflectedRight: true,
              reflectedTop: true,
              reflectedBottom: true,
            });
          }
          if (!ripple.reflectedTop && ripple.y >= 0 && ripple.y - radius <= 0) {
            ripple.reflectedTop = true;
            spawnedReflections.push({
              ...ripple,
              y: -ripple.y,
              alpha: nextAlpha * 0.85,
              push: nextPush * 0.8,
              gen: ripple.gen + 1,
              reflectedLeft: true,
              reflectedRight: true,
              reflectedTop: true,
              reflectedBottom: false,
            });
          }
          if (!ripple.reflectedBottom && ripple.y <= height && ripple.y + radius >= height) {
            ripple.reflectedBottom = true;
            spawnedReflections.push({
              ...ripple,
              y: 2 * height - ripple.y,
              alpha: nextAlpha * 0.85,
              push: nextPush * 0.8,
              gen: ripple.gen + 1,
              reflectedLeft: true,
              reflectedRight: true,
              reflectedTop: false,
              reflectedBottom: true,
            });
          }
        }
      }

      for (const refl of spawnedReflections) ripples.push(refl);

      ctx.clearRect(0, 0, width, height);

      // Layer 1: Rotating Polar Coordinate System
      drawRotatingCoordinateSystem();

      // Layer 2: Clean Dotted Archival Lattice responding to cursor + colliding reflected waves
      const dots = new Path2D();
      const crosshairs = new Path2D();
      const activeAnchors: { x: number; y: number; weight: number }[] = [];
      const highlights: { mark: Path2D; crosshair: boolean; opacity: number; color: string }[] = [];
      const colors = spectrum();

      const damping = 0.8 ** step;
      let moving = false;

      for (const point of points) {
        const x = point.x - cursor.x;
        const y = point.y - cursor.y;
        const distance = cursor.glow ? Math.hypot(x, y) : FIELD_RADIUS;
        const weight = cursor.glow * Math.max(0, 1 - distance / FIELD_RADIUS) ** 2;

        const force = (20 + Math.min(12, cursor.speed * 0.45)) * weight / Math.max(24, distance);
        let targetX = (x - 0.3 * y) * force;
        let targetY = (y + 0.3 * x) * force;

        let rippleHit = 0;
        let rippleColor = palette.vermilion;
        for (const r of activeRipples) {
          if (r.push <= 0.1) continue;
          const rx = point.x - r.x;
          const ry = point.y - r.y;
          const rDist = Math.hypot(rx, ry);
          const band = Math.abs(rDist - r.radius);
          if (band < 38 && rDist > 1) {
            const kick = (1 - band / 38) * r.push;
            targetX += (rx / rDist) * kick;
            targetY += (ry / rDist) * kick;
            const hit = (1 - band / 38) * Math.min(1, r.alpha * 2.1);
            if (hit > rippleHit) {
              rippleHit = hit;
              rippleColor = r.color;
            }
          }
        }

        point.vx = (point.vx + (targetX - point.dx) * 0.13 * step) * damping;
        point.vy = (point.vy + (targetY - point.dy) * 0.13 * step) * damping;
        point.dx += point.vx * step;
        point.dy += point.vy * step;

        if (point.dx ** 2 + point.dy ** 2 >= REST ** 2 || point.vx ** 2 + point.vy ** 2 >= REST ** 2) {
          moving = true;
        } else if (!cursor.glow && !activeRipples.length) {
          point.dx = point.dy = point.vx = point.vy = 0;
        }

        const drawX = point.x + point.dx;
        const drawY = point.y + point.dy;
        const energy = Math.max(weight, rippleHit * 0.9);
        const scale = 1 + energy * (point.crosshair ? 0.52 : 0.96);

        addMark(point.crosshair ? crosshairs : dots, drawX, drawY, point.crosshair, scale);

        if (energy > 0.025) {
          const color = rippleHit > weight ? rippleColor : palette.vermilion;
          const mark = new Path2D();
          addMark(mark, drawX, drawY, point.crosshair, scale);
          highlights.push({ mark, crosshair: point.crosshair, opacity: Math.min(0.84, energy * 0.88), color });
          if (point.crosshair && cursor.glow > 0.04 && distance > 30 && distance < 195) {
            activeAnchors.push({ x: drawX, y: drawY, weight });
          }
        }
      }

      drawLattice(dots, crosshairs);

      // Layer 3: Intersecting Chromatic Curves (braided trail + curved anchor web)
      drawIntersectingCurves(now, activeAnchors);

      // Highlighted lattice marks
      ctx.lineWidth = 1.15;
      for (const { mark, crosshair, opacity, color } of highlights) {
        ctx.globalAlpha = opacity;
        if (crosshair) {
          ctx.strokeStyle = color;
          ctx.stroke(mark);
        } else {
          ctx.fillStyle = color;
          ctx.fill(mark);
        }
      }

      // Layer 4: Primary & Wall-Reflected Colliding Wave Ripples
      for (const ripple of activeRipples) {
        ctx.strokeStyle = ripple.color;
        ctx.lineWidth = ripple.gen === 0 ? 1.35 : ripple.gen === 1 ? 1.1 : 0.85;
        ctx.globalAlpha = ripple.alpha;
        ctx.beginPath();
        ctx.arc(ripple.x, ripple.y, ripple.radius, 0, TAU);
        ctx.stroke();
      }

      // Layer 5: Elastic Boundary-Rebounding Chromatic Light Ribbons
      stepAndDrawBouncingRibbons(now, step);

      ctx.globalAlpha = 1;

      if (engaged || cursor.glow || moving || ripples.length || trail.length || ribbons.length || bouncePulses.length) {
        wake();
      } else {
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
      cursor.vx = cursor.vy = cursor.speed = 0;
      cursor.lastMove = -Infinity;
      ripples.length = 0;
      bouncePulses.length = 0;
      trail.length = 0;
      ribbons.length = 0;
      for (const point of points) point.dx = point.dy = point.vx = point.vy = 0;
      drawStatic();
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
      palette = dark
        ? {
            ink: 'rgb(244 228 218 / 15%)',
            axis: 'rgb(244 228 218 / 26%)',
            vermilion: '#FF5242',
            amber: '#F2B463',
            silver: '#C8BFB2',
            bloomAlpha: 0.2,
          }
        : {
            ink: 'rgb(47 41 34 / 13%)',
            axis: 'rgb(47 41 34 / 24%)',
            vermilion: '#D42F22',
            amber: '#C87928',
            silver: '#6E6459',
            bloomAlpha: 0.14,
          };
      drawStatic();
    }

    function pointerMove(event: PointerEvent) {
      if (!event.isPrimary || event.pointerType === 'touch' || !motionAllowed() || document.querySelector('dialog[open]')) {
        return;
      }
      const now = performance.now();
      const prevX = cursor.targetX;
      const prevY = cursor.targetY;
      cursor.targetX = event.clientX;
      cursor.targetY = event.clientY;
      if (!cursor.glow) {
        cursor.x = cursor.targetX;
        cursor.y = cursor.targetY;
      }
      const dist = Math.hypot(cursor.targetX - prevX, cursor.targetY - prevY);
      if (!trail.length || Math.hypot(cursor.targetX - trail[trail.length - 1].x, cursor.targetY - trail[trail.length - 1].y) > 5) {
        trail.push({ x: cursor.targetX, y: cursor.targetY, born: now, speed: Math.min(80, dist) });
        if (trail.length > MAX_TRAIL) trail.shift();
      }
      cursor.lastMove = now;
      wake();
    }

    function pointerDown(event: PointerEvent) {
      if (!motionAllowed() || document.querySelector('dialog[open]')) return;
      const now = performance.now();
      const x = event.clientX;
      const y = event.clientY;
      const colors = spectrum();
      const span = Math.max(width, height) * 1.12;

      // Primary + chromatic wave rings that physically reflect back & forth off screen boundaries!
      ripples.push(
        {
          x,
          y,
          started: now,
          duration: RIPPLE_DURATION,
          maxRadius: span,
          alpha: 0.48,
          push: 16,
          color: palette.vermilion,
          gen: 0,
          reflectedLeft: false,
          reflectedRight: false,
          reflectedTop: false,
          reflectedBottom: false,
        },
        {
          x,
          y,
          started: now + 90,
          duration: RIPPLE_DURATION * 0.94,
          maxRadius: span * 0.94,
          alpha: 0.28,
          push: 10,
          color: palette.amber,
          gen: 0,
          reflectedLeft: false,
          reflectedRight: false,
          reflectedTop: false,
          reflectedBottom: false,
        },
      );

      // Rich burst of 18 elastic curved chromatic ribbons that race to the edges & rebound back!
      const count = 18;
      const baseAngle = Math.random() * TAU;
      for (let i = 0; i < count; i++) {
        if (ribbons.length >= MAX_RIBBONS) ribbons.shift();
        const theta = baseAngle + (TAU * i) / count + (Math.random() - 0.5) * 0.22;
        const speed = 13.5 + Math.random() * 9.5;
        ribbons.push({
          x,
          y,
          vx: Math.cos(theta) * speed,
          vy: Math.sin(theta) * speed,
          swayFreq: 8 + Math.random() * 7,
          swayAmp: (i % 2 === 0 ? 1 : -1) * (0.28 + Math.random() * 0.38),
          swayPhase: Math.random() * TAU,
          started: now + (i % 4) * 18,
          life: 2100 + Math.random() * 750,
          color: colors[i % colors.length],
          width: 1.35 + Math.random() * 1.05,
          droplet: i % 2 === 0,
          bounces: 0,
          history: [{ x, y }],
        });
      }

      cursor.lastMove = now;
      wake();
    }

    function onScroll() {
      if (!motionAllowed() || document.querySelector('dialog[open]')) return;
      const nextY = window.scrollY;
      const delta = Math.max(-32, Math.min(32, nextY - lastScrollY));
      lastScrollY = nextY;
      if (Math.abs(delta) < 1) return;
      for (const point of points) {
        point.vy -= delta * (point.crosshair ? 0.08 : 0.045);
      }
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
    window.addEventListener('scroll', onScroll, passive);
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
      window.removeEventListener('scroll', onScroll);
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
