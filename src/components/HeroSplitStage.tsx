import { Aperture, ChevronsLeftRight, Film, ScanEye } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { playDetentTick, playShutterClack } from '../utils/darkroomAudio';
import { WebGLSplitCanvas, type StageImpulse, type StagePointerPulse } from '../utils/webglStage';
import { samplePhotoUrl } from '../utils/webPlatform';

export interface HeroSceneMeta {
  id: string;
  label: string;
  exif: string;
  rebate: string;
  color: string;
}

const scenes: readonly HeroSceneMeta[] = [
  { id: 'kamakura-daylight', label: '镰仓晴空', exif: '35mm f/1.4 · ISO 160 · EV +0.35', rebate: 'KODAK 250D · 24A', color: '#6B9EBE' },
  { id: 'golden-cafe', label: '琥珀咖啡', exif: '50mm f/2 · ISO 400 · EV +0.20', rebate: 'PORTRA 400 · 25A', color: '#DFAD69' },
  { id: 'tokyo-neon', label: '新宿雨夜', exif: '28mm f/2.8 · ISO 1600 · EV −0.35', rebate: 'CINESTILL 800T · 26A', color: '#AE6073' },
];

const INITIAL_SCENE_INDEX = 1;

const presets = [
  { label: '原片', value: 85, title: '模拟原片 85%' },
  { label: '50:50', value: 50, title: '对半对比 50:50' },
  { label: '成片', value: 15, title: '调色成片 85%' },
] as const;

const loupeZooms = [1.75, 2.25, 3.25] as const;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const frameNumber = (index: number) => String(index + 1).padStart(2, '0');

export function HeroSplitStage({ onSceneColor, onSceneChange }: {
  onSceneColor?: (hex: string) => void;
  onSceneChange?: (scene: HeroSceneMeta, userInitiated: boolean) => void;
}) {
  const rangeId = useId();
  const [film, setFilm] = useState({ index: INITIAL_SCENE_INDEX, previous: -1, sequence: 0, direction: 1 });
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([INITIAL_SCENE_INDEX]));
  const scene = scenes[film.index];
  const [split, setSplit] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [loupe, setLoupe] = useState(false);
  const [zoom, setZoom] = useState(2.25);
  const [impulse, setImpulse] = useState<StageImpulse>();
  const [pointerPulse, setPointerPulse] = useState<StagePointerPulse>();
  const [leakTime, setLeakTime] = useState<number>();
  const stage = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const hud = useRef<HTMLSpanElement>(null);
  const loupeKey = useRef<HTMLButtonElement>(null);
  const point = useRef({ x: 50, y: 50 });
  const lastRipple = useRef({ x: 0, y: 0, time: 0 });
  const zoomRef = useRef(zoom);

  useEffect(() => {
    onSceneColor?.(scene.color);
    onSceneChange?.(scene, film.sequence > 0);
  }, [scene, film.sequence, onSceneColor, onSceneChange]);

  useEffect(() => {
    if (film.previous < 0) return;
    const timer = setTimeout(() => setFilm(current => ({ ...current, previous: -1 })), 570);
    return () => clearTimeout(timer);
  }, [film.previous, film.sequence]);

  function excite(strength: number) {
    setImpulse({ strength, time: performance.now() });
  }

  const preloadScene = useCallback((index: number) => {
    setVisited(prev => (prev.has(index) ? prev : new Set([...prev, index])));
  }, []);

  const setOpticalCurtain = useCallback((value?: number) => {
    if (value === undefined) stage.current?.style.removeProperty('--optical-split');
    else stage.current?.style.setProperty('--optical-split', `${value * 100}%`);
  }, []);

  function selectScene(index: number, direction = Math.sign(index - film.index) || 1) {
    if (index === film.index) return;
    preloadScene(index);
    setFilm({ index, previous: film.index, sequence: film.sequence + 1, direction });
    const now = performance.now();
    setImpulse({ strength: direction * 0.96, time: now });
    setLeakTime(now);
    playShutterClack();
  }

  function changeMode(next: boolean) {
    if (next === loupe) return;
    setDragging(false);
    setLoupe(next);
    playDetentTick(next ? 1.14 : 0.92);
  }

  function whipTo(value: number) {
    changeMode(false);
    setSplit(value);
    excite((Math.sign(value - split) || 1) * 0.94);
    playDetentTick(value === 50 ? 1 : value > 50 ? 0.92 : 1.12);
  }

  function updateZoom(value: number) {
    zoomRef.current = value;
    setZoom(value);
    playDetentTick(1 + (value - 2.25) * 0.14);
  }

  const stepZoom = useCallback((direction: number) => {
    const next = Number(clamp(zoomRef.current + direction * 0.05, 1.5, 4).toFixed(2));
    if (next === zoomRef.current) return false;
    zoomRef.current = next;
    setZoom(next);
    setImpulse({ strength: direction * 0.21, time: performance.now() });
    playDetentTick();
    return true;
  }, []);

  useEffect(() => {
    const element = field.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (event.deltaY && !event.ctrlKey && !event.metaKey && !event.altKey && stepZoom(-Math.sign(event.deltaY))) event.preventDefault();
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [loupe, stepZoom]);

  const position = useCallback((x: number, y: number) => {
    point.current = { x: clamp(x, 0, 100), y: clamp(y, 0, 100) };
    const view = stage.current;
    if (!view) return;
    view.style.setProperty('--lens-x', `${point.current.x}%`);
    view.style.setProperty('--lens-y', `${point.current.y}%`);
    if (hud.current) {
      const format = (value: number) => String(Math.round(value)).padStart(4, '0');
      hud.current.textContent = `X:${format(view.clientWidth * point.current.x / 100)} Y:${format(view.clientHeight * point.current.y / 100)} · 35MM`;
    }
  }, []);

  useLayoutEffect(() => {
    const view = stage.current;
    if (!view) return;
    const update = () => position(point.current.x, point.current.y);
    update();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(view);
    if (!observer) window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [position]);

  const track = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' && !loupe) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    position(nx * 100, ny * 100);

    if (!loupe) {
      stage.current?.style.setProperty('--handle-y', `${clamp(ny * 100, 26, 74).toFixed(1)}%`);
      const now = performance.now();
      const prev = lastRipple.current;
      const dist = Math.hypot(event.clientX - prev.x, event.clientY - prev.y);
      if (now - prev.time > 24 && dist > 3) {
        const energy = clamp(0.28 + dist * 0.025, 0.25, 1);
        lastRipple.current = { x: event.clientX, y: event.clientY, time: now };
        setPointerPulse({ x: nx, y: ny, energy, time: now });
      }
    }
  };

  const resetHandle = () => {
    stage.current?.style.removeProperty('--handle-y');
  };

  const image = samplePhotoUrl(scene.id);

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      changeMode(false);
      loupeKey.current?.focus({ preventScroll: true });
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const steps: Record<string, [number, number]> = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] };
    const step = steps[event.key];
    if (step) {
      event.preventDefault();
      position(point.current.x + step[0], point.current.y + step[1]);
    } else if (['+', '=', '-', '_'].includes(event.key)) {
      event.preventDefault();
      stepZoom(event.key === '-' || event.key === '_' ? -1 : 1);
    }
  }

  return <figure className="split-stage">
    <div className="split-view" ref={stage} data-loupe={loupe || undefined} data-dragging={dragging || undefined}
      onPointerMove={track}
      onPointerLeave={resetHandle}
      style={{ '--split': `${split}%`, '--loupe-zoom': zoom, '--advance-dir': film.direction } as CSSProperties}
      onDoubleClick={event => {
        if (loupe || (event.target as HTMLElement).closest('.stage-presets')) return;
        whipTo(split <= 24 ? 85 : split >= 76 ? 50 : 15);
      }}>
      <div className="stage-scenes">
        {scenes.map((option, index) => {
          const mounted = visited.has(index) || index === film.index || index === film.previous;
          if (!mounted) return null;
          const source = samplePhotoUrl(option.id);
          const isInitial = index === INITIAL_SCENE_INDEX;
          return <div className="stage-scene" key={option.id} aria-hidden={index !== film.index}
            data-active={index === film.index ? '' : undefined} data-leaving={index === film.previous ? '' : undefined}
            data-entered={index === film.index && film.sequence ? '' : undefined}>
            <img className="stage-photo" src={source} alt={option.label} width={1120} height={751} fetchPriority={isInitial ? 'high' : 'low'} />
            <img className="stage-photo stage-raw" src={source} alt="" aria-hidden="true" width={1120} height={751} />
          </div>;
        })}
      </div>
      <WebGLSplitCanvas src={image} split={loupe ? 0 : split / 100} impulse={impulse} pointerPulse={pointerPulse} leakTime={leakTime} onCurtain={setOpticalCurtain} />
      {film.sequence > 0 && <>
        <div key={`rail-${film.sequence}`} className="film-sprocket-overlay" aria-hidden="true">
          <div className="film-sprocket-rail"><span className="sprocket-code mono">{scene.rebate}</span><span className="sprocket-holes" /></div>
          <div className="film-sprocket-rail"><span className="sprocket-holes" /><span className="sprocket-code mono">▶ ADVANCE {frameNumber(film.sequence - 1)}</span></div>
        </div>
        <div key={`leak-${film.sequence}`} className="film-exposure" aria-hidden="true" />
      </>}
      <span className="stage-label stage-label-raw">模拟原片</span>
      <span className="stage-label stage-label-graded">调色成片</span>
      <span className="stage-seam" aria-hidden="true"><span className="stage-handle"><ChevronsLeftRight size={21} /></span></span>
      {loupe ? <div ref={field} className="loupe-field" role="group" tabIndex={0}
        aria-label="取景放大镜，方向键移动，加减键或滚轮调整倍率，Escape 退出"
        onKeyDown={nudge} onPointerDown={event => {
          if (event.button !== 0 || (event.target as HTMLElement).closest('.stage-presets')) return;
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          track(event);
        }}>
        <div className="loupe-glass"><img key={scene.id} className="stage-photo loupe-photo" src={image} alt="" width={1120} height={751} /></div>
        <i className="loupe-rim" aria-hidden="true"><span className="loupe-badge mono">{zoom.toFixed(2)}×</span></i>
      </div> : <>
        <label htmlFor={rangeId} className="sr-only">左右拖动对比两种调色效果</label>
        <input id={rangeId} className="stage-range" type="range" min={8} max={92} value={split}
          aria-valuetext={`模拟原片 ${split}%，调色成片 ${100 - split}%`}
          onPointerDown={() => setDragging(true)} onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)} onLostPointerCapture={() => setDragging(false)} onBlur={() => setDragging(false)}
          onChange={event => {
            const next = event.currentTarget.valueAsNumber;
            setSplit(next);
            excite(Math.sign(next - split) * Math.min(0.94, 0.16 + Math.abs(next - split) * 0.038));
          }} />
      </>}
      <div className="stage-presets mono" role="group" aria-label={loupe ? '放大镜倍率预设' : '快速分屏预设'}
        onDoubleClick={event => event.stopPropagation()}>
        {loupe
          ? loupeZooms.map(level => <button key={level} type="button" aria-pressed={Math.abs(zoom - level) < 0.01}
            onClick={() => updateZoom(level)}>{level.toFixed(2)}×</button>)
          : presets.map(preset => <button key={preset.value} type="button" title={preset.title} aria-pressed={split === preset.value}
            onClick={() => whipTo(preset.value)}>{preset.label}</button>)}
      </div>
      {loupe && <span className="stage-hud mono" ref={hud} aria-hidden="true">X:0000 Y:0000 · 35MM</span>}
    </div>
    <figcaption className="stage-bar">
      <div className="scene-picker">
        <Film size={15} className="scene-film-icon" aria-hidden="true" />
        <div className="scene-tabs" role="group" aria-label="对比场景">
          {scenes.map((option, index) => <button key={option.id} type="button" aria-pressed={index === film.index}
            onPointerEnter={() => preloadScene(index)}
            onFocus={() => preloadScene(index)}
            onClick={() => selectScene(index)}>
            {option.label}
          </button>)}
        </div>
      </div>
      <button ref={loupeKey} type="button" className="loupe-toggle" aria-pressed={loupe}
        onClick={() => changeMode(!loupe)}>
        <ScanEye size={15} aria-hidden="true" />
        <span>{loupe ? '退出放大镜' : '底片放大镜'}</span>
      </button>
      <p className="stage-exif">
        <Aperture size={14} aria-hidden="true" />
        <span className="exif-label">样片</span>
        {scene.exif.split(' · ').map(part => <span className="exif-token mono" key={part}>{part}</span>)}
      </p>
    </figcaption>
  </figure>;
}
