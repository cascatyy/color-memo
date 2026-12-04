import { ArrowLeftRight } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { useCoverPalette } from '../services/coverPalette';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo } from '../types/memo';
import { analyzeParamValue, parseParamNumber, resolveImageUrl } from '../utils/webPlatform';
import { playDetentTick } from '../utils/darkroomAudio';
import { DialogShell } from './DialogShell';
import { RecipeSwatches } from './MemoCard';
import { ParamBadge } from './ParamBadge';
import { RecipeDnaCurve } from './RecipeDnaCurve';

type Pair = [string | undefined, string | undefined];
interface ParamRow { label: string; values: Pair }
interface ParamGroup { label: string; rows: Map<string, ParamRow> }

function mergeParams(a: ColorMemo, b: ColorMemo) {
  const groups = new Map<string, ParamGroup>();
  [a, b].forEach((memo, index) => {
    for (const { groupName, params } of memo.groups) {
      const groupKey = groupName.trim().normalize('NFKC').toLowerCase();
      const group = groups.get(groupKey) ?? { label: groupName, rows: new Map<string, ParamRow>() };
      groups.set(groupKey, group);
      for (const { key, value } of params) {
        const paramKey = key.trim().normalize('NFKC').toLowerCase();
        const row = group.rows.get(paramKey) ?? { label: key, values: [undefined, undefined] };
        row.values[index] ??= value;
        group.rows.set(paramKey, row);
      }
    }
  });
  return groups;
}

function describeDelta([a, b]: Pair) {
  if (a === undefined) return '仅 B';
  if (b === undefined) return '仅 A';
  if (a.trim() === b.trim()) return '一致';
  const x = parseParamNumber(a), y = parseParamNumber(b);
  if (!x || !y || x.unit !== y.unit) return '不同';
  const diff = Number((y.numeric - x.numeric).toPrecision(12));
  if (!Number.isFinite(diff)) return '不同';
  if (diff === 0) return '一致';
  const unit = y.unit === 'k' ? ' K' : y.unit === 'ev' ? ' EV' : y.unit;
  return `Δ ${diff > 0 ? '+' : ''}${diff}${unit}`;
}

export function RecipePreview({ memo }: { memo: ColorMemo }) {
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const src = cover && resolveImageUrl(cover.dataUrl);
  const [broken, setBroken] = useState<string>();
  return <span className="recipe-preview" style={{ '--preview-swatch': STYLE_CATEGORY_META[memo.category].swatches[2] } as CSSProperties} aria-hidden="true">
    {src && src !== broken && <img alt="" src={src} onError={() => setBroken(src)} />}
  </span>;
}

function CompareHeader({ memo, label }: { memo: ColorMemo; label: 'A' | 'B' }) {
  const category = STYLE_CATEGORY_META[memo.category];
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const palette = useCoverPalette(cover?.id, cover && resolveImageUrl(cover.dataUrl), category.swatches);
  return <section className="compare-recipe" data-track={label}>
    <RecipePreview memo={memo} />
    <div className="compare-title">
      <div className="compare-meta"><b className="compare-letter">{label}</b><span className="mono">{memo.frameCode}</span></div>
      <h2>{memo.title}</h2>
      <p>{SOURCE_APP_META[memo.sourceApp].label} · {category.label}</p>
    </div>
    <RecipeSwatches label={label + ' · ' + category.label} swatches={palette} />
  </section>;
}

function CompareValue({ value }: { value?: string }) {
  if (value === undefined) return <span className="compare-missing">—</span>;
  const { polarity, magnitude } = analyzeParamValue(value);
  return <div className="compare-value">
    <ParamBadge value={value} />
    {parseParamNumber(value) && <span className={`micro-bar ${polarity}`} aria-hidden="true" style={{ '--magnitude': `${magnitude / 2}%` } as CSSProperties}><i /></span>}
  </div>;
}

export function RecipeCompareDialog({ a, b, onSwap, onClose }: { a: ColorMemo; b: ColorMemo; onSwap: () => void; onClose: () => void }) {
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const groups = Array.from(mergeParams(a, b), ([id, group]) => ({
    id, label: group.label,
    rows: Array.from(group.rows, ([key, row]) => ({ ...row, key, delta: describeDelta(row.values) }))
      .filter(row => !differencesOnly || row.delta !== '一致'),
  })).filter(group => group.rows.length);

  return <DialogShell className="compare-dialog" eyebrow="A / B DARKROOM DIFF" title="双配方参数对照台" onClose={onClose}>
    {() => <div className="dialog-scroll compare-body">
      <div className="compare-overview">
        <div className="compare-covers"><CompareHeader memo={a} label="A" /><CompareHeader memo={b} label="B" /></div>
        <RecipeDnaCurve memo={a} other={b} />
      </div>
      <div className="compare-toolbar">
        <div role="group" aria-label="对照选项">
          <button type="button" className="button button-quiet" onClick={onSwap}><ArrowLeftRight size={15} />交换 A/B</button>
          <button type="button" className="button button-quiet study-toggle" aria-pressed={differencesOnly} onClick={() => { playDetentTick(); setDifferencesOnly(current => !current); }}>仅看差异项</button>
        </div>
        <span className="mono">Δ = B − A</span>
      </div>
      {groups.length ? <div className="compare-table-wrap" tabIndex={0} role="region" aria-label="双配方参数差异表">
        <table className="compare-matrix">
          <caption className="sr-only">双配方参数差异，差值为 B 减 A</caption>
          <thead><tr><th scope="col">参数</th><th scope="col">配方 A</th><th scope="col">差值</th><th scope="col">配方 B</th></tr></thead>
          {groups.map(group => <tbody key={group.id}>
            <tr className="compare-group"><th scope="rowgroup" colSpan={4}>{group.label}</th></tr>
            {group.rows.map(({ key, label, values, delta }) => <tr key={key}>
              <th scope="row">{label}</th>
              <td><CompareValue value={values[0]} /></td>
              <td><span className="compare-delta mono" data-equal={delta === '一致' ? '' : undefined}>{delta}</span></td>
              <td><CompareValue value={values[1]} /></td>
            </tr>)}
          </tbody>)}
        </table>
      </div> : <p className="compare-empty" role="status">{differencesOnly ? '没有差异项。' : '两条配方都还没有参数。'}</p>}
    </div>}
  </DialogShell>;
}
