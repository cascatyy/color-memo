import { useId, type CSSProperties } from 'react';
import type { ColorMemo } from '../types/memo';
import { parseParamNumber } from '../utils/webPlatform';

const signals = {
  exposure: ['曝光', '曝光补偿', 'Exposure', 'Exposure Compensation'],
  contrast: ['对比度', '对比', 'Contrast'],
  highlights: ['高光', '高光色调', 'Highlights', 'Highlight Tone'],
  shadows: ['阴影', '阴影色调', 'Shadows', 'Shadow Tone'],
  whites: ['白色色阶', '白色', 'Whites', 'White Point'],
  brightness: ['亮度', '光感', 'Brightness', 'Lightness'],
  blacks: ['黑色色阶', '黑色', '黑点', 'Blacks', 'Black Point'],
  warmth: ['色温', '白平衡', 'Warmth', 'Temperature', 'Color Temperature', 'White Balance', 'Temp'],
  tint: ['色调', 'Tint'],
  saturation: ['饱和度', '色彩', 'Saturation', 'Color'],
  vibrance: ['自然饱和度', '鲜明度', 'Vibrance', 'Brilliance'],
} as const;

const normalizeKey = (key: string) => key.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');
const clamp = (value: number, low = -1, high = 1) => Math.max(low, Math.min(high, value));

function recipeDna(memo: ColorMemo) {
  const params = memo.groups.flatMap(group => group.params).map(param => ({
    key: normalizeKey(param.key),
    value: parseParamNumber(param.value),
  }));
  function signal(name: keyof typeof signals) {
    const aliases = signals[name].map(normalizeKey);
    const param = params.find(item => item.value && aliases.includes(item.key));
    const parsed = param?.value;
    if (!parsed) return 0;
    const { numeric, unit, fractional } = parsed;
    if (name === 'warmth' && numeric >= 2000) return clamp((numeric - 5500) / 3500);
    const rawEditor = memo.sourceApp === 'lightroom' || memo.sourceApp === 'ps_acr';
    if (name === 'exposure' && (unit === 'ev' || (unit === '' && (fractional || rawEditor) && Math.abs(numeric) <= 5))) {
      return clamp(numeric / 2);
    }
    const scale = memo.sourceApp === 'fujifilm' && Math.abs(numeric) <= 5 ? 4 : 100;
    const direction = param?.key === '黑点' || param?.key === 'blackpoint' ||
      (memo.sourceApp === 'fujifilm' && (param?.key === '阴影色调' || param?.key === 'shadowtone')) ? -1 : 1;
    return clamp(direction * numeric / scale);
  }

  const exposure = signal('exposure'), brightness = signal('brightness'), contrast = signal('contrast');
  const shadows = signal('shadows'), highlights = signal('highlights'), blacks = signal('blacks'), whites = signal('whites');
  const lift = exposure * 0.23 + brightness * 0.19;
  const points = [
    clamp(blacks * 0.12, 0, 0.15),
    clamp(0.25 + lift * 0.7 + shadows * 0.2 + blacks * 0.09 - contrast * 0.14, 0.03, 0.65),
    clamp(0.5 + lift + (shadows + highlights) * 0.04, 0.09, 0.88),
    clamp(0.75 + lift * 0.65 + highlights * 0.18 + contrast * 0.14, 0.25, 0.97),
    clamp(1 + whites * 0.18, 0.7, 1),
  ];
  // Keep each control point within its segment so the curve cannot fold back.
  for (let i = 1; i < points.length; i++) points[i] = Math.max(points[i], points[i - 1]);
  return {
    points,
    bias: [
      clamp(lift * 2.1 + (shadows + highlights) * 0.25 + (whites + blacks) * 0.12),
      clamp(signal('warmth') * 0.88 + signal('tint') * 0.12),
      clamp(signal('saturation') * 0.75 + signal('vibrance') * 0.45),
    ],
  };
}

const gridX = [12, 76, 140, 204, 268];
const gridY = [12, 43, 74, 105, 136];
const grid = gridX.map(x => `M${x} 12V136`).join(' ') + ' ' + gridY.map(y => `M12 ${y}H268`).join(' ');

function curvePath(points: number[]) {
  const y = points.map(point => 136 - point * 124);
  const seg = (index: number) => y[index + 1] - y[index];
  const slope = (index: number) => {
    if (index === 0) return seg(0) / 3;
    if (index === y.length - 1) return seg(y.length - 2) / 3;
    const prev = seg(index - 1);
    const next = seg(index);
    if (prev === 0 || next === 0) return 0;
    return (2 * prev * next) / (prev + next) / 3;
  };
  return gridX.slice(1).reduce((path, x, i) => path +
    ` C${gridX[i] + 64 / 3} ${y[i] + slope(i)}, ${x - 64 / 3} ${y[i + 1] - slope(i + 1)}, ${x} ${y[i + 1]}`, `M12 ${y[0]}`);
}

const meterLabels = [
  ['影调明暗', '偏暗', '偏亮'],
  ['冷暖倾向', '偏冷', '偏暖'],
  ['色彩浓淡', '偏淡', '偏浓'],
] as const;

export function RecipeDnaCurve({ memo, other }: { memo: ColorMemo; other?: ColorMemo }) {
  const captionId = useId();
  const a = recipeDna(memo);
  const b = other && recipeDna(other);
  return <figure className="recipe-dna" aria-labelledby={captionId}>
    <figcaption id={captionId}><strong>影调曲线</strong><small>参数推算</small></figcaption>
    <svg className="dna-chart" viewBox="0 0 280 148" role="img" aria-label={b ? '曲线 A 为实线，曲线 B 为虚线，细虚线为基准。' : '实线为配方影调，细虚线为基准。'}>
      <path className="dna-grid" d={grid} />
      <path className="dna-baseline" d="M12 136L268 12" />
      <path className="dna-curve dna-curve-a" d={curvePath(a.points)} />
      {b && <path className="dna-curve dna-curve-b" d={curvePath(b.points)} />}
    </svg>
    {b && <div className="dna-legend mono"><span data-track="A">A · 实线</span><span data-track="B">B · 虚线</span></div>}
    <dl className="dna-meters">{meterLabels.map(([label, negative, positive], index) => <div className="dna-meter" key={label}>
      <dt>{label}</dt>
      {[a, ...(b ? [b] : [])].map((data, track) => {
        const value = data.bias[index];
        const signed = Math.round(value * 100);
        return <dd key={track} data-track={track === 0 ? 'A' : 'B'}>
          <span className="dna-meter-track" style={{ '--bias-start': `${50 + Math.min(value, 0) * 50}%`, '--bias-width': `${Math.abs(value) * 50}%` } as CSSProperties} aria-hidden="true"><i /></span>
          <span>{b ? (track === 0 ? 'A ' : 'B ') : ''}{signed < 0 ? negative : signed > 0 ? positive : '中性'} <b>{signed > 0 ? '+' : ''}{signed}</b></span>
        </dd>;
      })}
    </div>)}</dl>
  </figure>;
}
