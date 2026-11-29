import { Aperture, ChevronsLeftRight, Film, ScanEye } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { usePointerPosition } from '../utils/pointerPosition';
import { assetUrl } from '../utils/webPlatform';
import { SlidingTabs } from './SlidingTabs';

const scenes = [
  { id: 'kamakura-daylight', label: '01 镰仓晴空', exif: '35mm f/1.4 · ISO 160 · EV +0.35', rebate: 'KODAK 250D · 24A' },
  { id: 'golden-cafe', label: '02 琥珀咖啡', exif: '50mm f/2 · ISO 400 · EV +0.20', rebate: 'PORTRA 400 · 25A' },
  { id: 'tokyo-neon', label: '03 新宿雨夜', exif: '28mm f/2.8 · ISO 1600 · EV −0.35', rebate: 'CINESTILL 800T · 26A' },
] as const;
type Scene = (typeof scenes)[number];

interface StageTransition {
  current: Scene;
  leaving?: Scene;
  direction: 1 | -1;
  seq: number;
}

export function HeroSplitStage() {
  const [transition, setTransition] = useState<StageTransition>({ current: scenes[0], direction: 1, seq: 0 });
  const scene = transition.current;
  const [split, setSplit] = useState(48);
  const [loupe, setLoupe] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const point = useRef({ x: 50, y: 50 });

  useEffect(() => {
    if (!transition.leaving) return;
    const timer = setTimeout(() => {
      setTransition(prev => prev.leaving ? { ...prev, leaving: undefined } : prev);
    }, 640);
    return () => clearTimeout(timer);
  }, [transition.seq, transition.leaving]);

  function selectScene(nextId: Scene['id']) {
    const nextIndex = scenes.findIndex(option => option.id === nextId);
    if (nextIndex < 0 || scenes[nextIndex].id === scene.id) return;
    setTransition(prev => {
      const prevIndex = scenes.findIndex(option => option.id === prev.current.id);
      const direction: 1 | -1 = nextIndex >= prevIndex ? 1 : -1;
      return { current: scenes[nextIndex], leaving: prev.current, direction, seq: prev.seq + 1 };
    });
  }

  function position(x: number, y: number) {
    point.current = { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) };
    stage.current?.style.setProperty('--lens-x', point.current.x + '%');
    stage.current?.style.setProperty('--lens-y', point.current.y + '%');
  }
  function track(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    position(100 * (event.clientX - rect.left) / rect.width, 100 * (event.clientY - rect.top) / rect.height);
  }
  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] };
    const step = steps[event.key];
    if (step) { event.preventDefault(); position(point.current.x + step[0], point.current.y + step[1]); }
  }
  const handleTracking = usePointerPosition((view, _x, y) => {
    view.style.setProperty('--handle-y', `${32 + y * 36}%`);
  }, view => view.style.removeProperty('--handle-y'));

  return <figure className="split-stage">
    <div
      ref={stage}
      className="split-view"
      data-loupe={loupe || undefined}
      data-advancing={transition.leaving ? '' : undefined}
      style={{
        '--split': `${split}%`,
        '--advance-dir': transition.direction,
        '--lens-x': `${point.current.x}%`,
        '--lens-y': `${point.current.y}%`,
      } as CSSProperties}
      {...handleTracking}
    >
      <div className="stage-scenes">
        {scenes.map((option, index) => {
          const active = option.id === scene.id;
          const leaving = transition.leaving?.id === option.id && !active;
          const image = assetUrl(`samples/${option.id}.jpg`);
          return <div
            className="stage-scene"
            key={option.id}
            data-active={active ? '' : undefined}
            data-leaving={leaving ? '' : undefined}
            data-entered={active && transition.seq > 0 ? '' : undefined}
            aria-hidden={!active}
          >
            <img className="stage-photo" src={image} alt={option.label.slice(3)} fetchPriority={index === 0 ? 'high' : 'low'} />
            <img className="stage-photo stage-raw" src={image} alt="" aria-hidden="true" />
          </div>;
        })}
      </div>
      {transition.seq > 0 && (
        <div key={`sprocket-${transition.seq}`} className="film-sprocket-overlay" aria-hidden="true">
          <div className="film-sprocket-rail film-sprocket-top">
            <span className="sprocket-code mono">{scene.rebate}</span>
            <span className="sprocket-holes" />
          </div>
          <div className="film-sprocket-rail film-sprocket-bottom">
            <span className="sprocket-holes" />
            <span className="sprocket-code mono">▶ ADVANCE {String(transition.seq).padStart(2, '0')}</span>
          </div>
        </div>
      )}
      <div key={`leak-${transition.seq}`} className="film-exposure" aria-hidden="true" />
      <span className="stage-label stage-label-raw">模拟淡色</span>
      <span className="stage-label stage-label-graded">示例色调</span>
      <span className="stage-seam" aria-hidden="true">
        <span className="stage-handle"><ChevronsLeftRight size={22} strokeWidth={1.8} /></span>
      </span>
      {loupe ? <div className="loupe-field" role="group" aria-label="取景放大镜，使用方向键移动" tabIndex={0} onKeyDown={nudge} onPointerMove={track} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); track(event); }}>
        <div className="loupe-glass"><img key={scene.id} className="stage-photo loupe-photo" src={assetUrl(`samples/${scene.id}.jpg`)} alt="" /></div><i className="loupe-rim" aria-hidden="true"><span className="loupe-badge mono">{scene.label.slice(0, 2)} · 2.25×</span></i>
      </div> : <input className="stage-range" type="range" min="8" max="92" value={split}
        aria-label="左右拖动对比两种调色效果" aria-valuetext={`模拟淡色 ${split}%，示例色调 ${100 - split}%`}
        onChange={event => setSplit(event.currentTarget.valueAsNumber)} />}
    </div>
    <figcaption className="stage-caption">
      <Film size={16} aria-hidden="true" />
      <SlidingTabs label="对比场景" value={scene.id} options={scenes} onChange={selectScene} />
      <button className="loupe-toggle button button-quiet" type="button" aria-pressed={loupe} onClick={() => setLoupe(!loupe)}><ScanEye size={16} />底片放大镜</button>
      <p className="stage-exif mono" aria-live="polite">
        <Aperture size={14} aria-hidden="true" /><span>示例 EXIF · {scene.exif}</span>
      </p>
    </figcaption>
  </figure>;
}
