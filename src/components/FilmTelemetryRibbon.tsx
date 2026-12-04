import { useEffect, useRef } from 'react';

interface FilmTelemetryRibbonProps {
  total: number;
  categories: number;
  favorites: number;
  onJumpClipper: () => void;
  onJumpLibrary: () => void;
  onOpenDemo: () => void;
}

const padCount = (value: number) => String(value).padStart(2, '0');
const SPROCKET_PERIOD = 28;
const FRAME_MS = 1000 / 60;

export function FilmTelemetryRibbon({
  total,
  categories,
  favorites,
  onJumpClipper,
  onJumpLibrary,
  onOpenDemo,
}: FilmTelemetryRibbonProps) {
  const ribbonRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstCopyRef = useRef<HTMLSpanElement>(null);
  const secondCopyRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<() => void>(undefined);

  useEffect(() => {
    const ribbon = ribbonRef.current;
    const track = trackRef.current;
    const firstCopy = firstCopyRef.current;
    const secondCopy = secondCopyRef.current;
    if (!ribbon || !track || !firstCopy || !secondCopy) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active = true;
    let inView = true;
    let period = 0;
    let rafId: number | null = null;
    let lastFrameTime = 0;
    let lastScrollY = window.scrollY;
    let currentPos = lastScrollY * 0.28;
    let velocityBoost = 0;
    const canAnimate = () => inView && !document.hidden && !motionQuery.matches;

    const applyOffsets = (pos: number) => {
      const ribbonOffset = period > 0
        ? -(((pos % period) + period) % period)
        : 0;
      const sprocketShift = -((((pos * 1.35) % SPROCKET_PERIOD) + SPROCKET_PERIOD) % SPROCKET_PERIOD);

      ribbon.style.setProperty('--ribbon-offset', `${ribbonOffset.toFixed(2)}px`);
      ribbon.style.setProperty('--sprocket-shift', `${sprocketShift.toFixed(2)}px`);
    };

    const measurePeriod = () => {
      period = secondCopy.getBoundingClientRect().left - firstCopy.getBoundingClientRect().left;
      if (canAnimate()) applyOffsets(currentPos);
    };
    measureRef.current = measurePeriod;

    const stopLoop = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
    };

    const tick = () => {
      rafId = null;
      if (!canAnimate()) return;

      const now = performance.now();
      const framesElapsed = Math.min(3, (now - lastFrameTime) / FRAME_MS);
      lastFrameTime = now;
      velocityBoost *= 0.86 ** framesElapsed;
      if (Math.abs(velocityBoost) < 0.08) velocityBoost = 0;

      const targetPos = window.scrollY * 0.28 + velocityBoost;
      const delta = targetPos - currentPos;

      if (Math.abs(delta) < 0.12 && velocityBoost === 0) {
        currentPos = targetPos;
        applyOffsets(currentPos);
        return;
      }

      currentPos += delta * (1 - 0.84 ** framesElapsed);
      applyOffsets(currentPos);
      rafId = requestAnimationFrame(tick);
    };

    const onScroll = () => {
      if (!canAnimate()) return;
      const nextY = window.scrollY;
      const dy = nextY - lastScrollY;
      if (!dy) return;
      lastScrollY = nextY;
      velocityBoost = Math.max(-96, Math.min(96, velocityBoost + dy * 0.34));
      if (rafId === null) {
        lastFrameTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const syncMotion = () => {
      stopLoop();
      velocityBoost = 0;
      lastScrollY = window.scrollY;
      currentPos = lastScrollY * 0.28;
      if (motionQuery.matches) {
        ribbon.style.removeProperty('--ribbon-offset');
        ribbon.style.removeProperty('--sprocket-shift');
      } else if (canAnimate()) {
        applyOffsets(currentPos);
      }
    };

    const resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measurePeriod);
    if (resizeObserver) {
      resizeObserver.observe(track);
      if (track.parentElement) resizeObserver.observe(track.parentElement);
    } else {
      window.addEventListener('resize', measurePeriod);
    }
    const visibilityObserver = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncMotion();
    });
    visibilityObserver?.observe(ribbon);
    void document.fonts?.ready.then(() => { if (active) measurePeriod(); });

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', syncMotion);
    motionQuery.addEventListener('change', syncMotion);

    return () => {
      active = false;
      measureRef.current = undefined;
      stopLoop();
      resizeObserver?.disconnect();
      visibilityObserver?.disconnect();
      window.removeEventListener('resize', measurePeriod);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', syncMotion);
      motionQuery.removeEventListener('change', syncMotion);
    };
  }, []);

  useEffect(() => { measureRef.current?.(); }, [total, categories, favorites]);

  const renderSequence = (copyIndex: 0 | 1 | 2) => {
    const copyRef = copyIndex === 0 ? firstCopyRef : copyIndex === 1 ? secondCopyRef : undefined;
    return <span className="telemetry-copy" ref={copyRef} aria-hidden={copyIndex > 0 || undefined}>
      <span className="telemetry-item">
        <span className="telemetry-dot" aria-hidden="true">●</span>
        KODAK VISION3 500T
      </span>
      <span className="telemetry-item">
        <span className="telemetry-dot" aria-hidden="true">●</span>
        ARCHIVED FRAMES: <b>{padCount(total)}</b>
      </span>
      <span className="telemetry-item">
        <span className="telemetry-dot" aria-hidden="true">●</span>
        ACTIVE STYLES: <b>{padCount(categories)}</b>
      </span>
      <span className="telemetry-item">
        <span className="telemetry-dot" aria-hidden="true">●</span>
        STARRED PRINTS: <b>{padCount(favorites)}</b>
      </span>
      <span className="telemetry-item">
        <span className="telemetry-dot" aria-hidden="true">●</span>
        PASTE SCREENSHOT <b>[CTRL+V]</b>
      </span>
      <span className="telemetry-item">
        <span className="telemetry-dot" aria-hidden="true">●</span>
        SAFETY FILM 35MM
      </span>
    </span>;
  };

  const sprocketBufferStyle = { width: 'calc(100% + 56px)', marginInlineStart: '-28px' } as const;

  return (
    <aside ref={ribbonRef} className="film-telemetry-ribbon" aria-label="暗房胶片边码导览">
      <div className="telemetry-sprockets" style={sprocketBufferStyle} aria-hidden="true" />
      <div className="telemetry-body">
        <div className="telemetry-track-viewport">
          <div className="telemetry-track" ref={trackRef}>
            {renderSequence(0)}
            {renderSequence(1)}
            {renderSequence(2)}
          </div>
        </div>
        <div className="telemetry-actions">
          <button type="button" className="telemetry-jump" onClick={onJumpClipper}>拆解器 ↓</button>
          <button type="button" className="telemetry-jump" onClick={onJumpLibrary}>印相集 ↓</button>
          <button type="button" className="telemetry-jump" onClick={onOpenDemo}>对比台 ↗</button>
        </div>
      </div>
      <div className="telemetry-sprockets" style={sprocketBufferStyle} aria-hidden="true" />
    </aside>
  );
}
