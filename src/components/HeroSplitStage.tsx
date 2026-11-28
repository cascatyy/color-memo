import { Aperture, ChevronsLeftRight, Film } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { usePointerPosition } from '../utils/pointerPosition';
import { SlidingTabs } from './SlidingTabs';

const scenes = [
  { id: 'kamakura-daylight', label: '01 镰仓晴空', exif: '35mm f/1.4 · ISO 160 · EV +0.35' },
  { id: 'golden-cafe', label: '02 琥珀咖啡', exif: '50mm f/2 · ISO 400 · EV +0.20' },
  { id: 'tokyo-neon', label: '03 新宿雨夜', exif: '28mm f/2.8 · ISO 1600 · EV −0.35' },
] as const;
type Scene = (typeof scenes)[number];

export function HeroSplitStage() {
  const [scene, setScene] = useState<Scene>(scenes[0]);
  const [split, setSplit] = useState(48);
  const handleTracking = usePointerPosition((view, _x, y) => {
    view.style.setProperty('--handle-y', `${32 + y * 36}%`);
  }, view => view.style.removeProperty('--handle-y'));

  return <figure className="split-stage">
    <div className="split-view" style={{ '--split': `${split}%` } as CSSProperties} {...handleTracking}>
      <div className="stage-scenes">
        {scenes.map((option, index) => {
          const active = option.id === scene.id;
          const image = `/samples/${option.id}.jpg`;
          return <div className="stage-scene" key={option.id} data-active={active ? '' : undefined} aria-hidden={!active}>
            <img className="stage-photo" src={image} alt={option.label.slice(3)} fetchPriority={index === 0 ? 'high' : 'low'} />
            <img className="stage-photo stage-raw" src={image} alt="" aria-hidden="true" />
          </div>;
        })}
      </div>
      <span className="stage-label stage-label-raw">RAW <span>原片</span></span>
      <span className="stage-label stage-label-graded">GRADED <span>调色成片</span></span>
      <span className="stage-seam" aria-hidden="true">
        <span className="stage-handle"><ChevronsLeftRight size={22} strokeWidth={1.8} /></span>
      </span>
      <input className="stage-range" type="range" min="8" max="92" value={split}
        aria-label="左右拖动对比原片与调色效果" aria-valuetext={`原片 ${split}%，调色成片 ${100 - split}%`}
        onChange={event => setSplit(event.currentTarget.valueAsNumber)} />
    </div>
    <figcaption className="stage-caption">
      <Film size={16} aria-hidden="true" />
      <SlidingTabs label="对比场景" value={scene.id} options={scenes}
        onChange={id => setScene(scenes.find(option => option.id === id) ?? scenes[0])} />
      <p className="stage-exif mono" aria-live="polite">
        <Aperture size={14} aria-hidden="true" /><span>示例 EXIF · {scene.exif}</span>
      </p>
    </figcaption>
  </figure>;
}
