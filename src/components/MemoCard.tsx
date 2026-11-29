import { Aperture, Clipboard, Star } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo } from '../types/memo';
import { usePointerPosition } from '../utils/pointerPosition';
import { resolveImageUrl } from '../utils/webPlatform';
import { ParamBadge } from './ParamBadge';

export function MemoCard({ memo, onOpen, onFavorite, onCopy, pending, index, highlightSeq }: {
  memo: ColorMemo;
  onOpen: () => void;
  onFavorite: () => void;
  onCopy: () => void;
  pending: boolean;
  index: number;
  highlightSeq?: number;
}) {
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const coverSrc = cover ? resolveImageUrl(cover.dataUrl) : undefined;
  const [brokenCover, setBrokenCover] = useState<string>();
  const source = SOURCE_APP_META[memo.sourceApp];
  const category = STYLE_CATEGORY_META[memo.category];
  const params = memo.groups.flatMap(group => group.params);
  const tilt = usePointerPosition((card, x, y) => {
    card.style.setProperty('--card-rx', `${(1 - y * 2) * 5}deg`);
    card.style.setProperty('--card-ry', `${(x * 2 - 1) * 7}deg`);
    card.style.setProperty('--glare-x', `${x * 100}%`);
    card.style.setProperty('--glare-y', `${y * 100}%`);
    card.setAttribute('data-tilting', '');
  }, card => {
    card.style.removeProperty('--card-rx');
    card.style.removeProperty('--card-ry');
    card.removeAttribute('data-tilting');
  });

  return (
    <article
      className="memo-card"
      data-highlighted={highlightSeq ? '' : undefined}
      {...tilt}
      style={{
        viewTransitionName: 'memo-' + memo.id.replace(/[^a-zA-Z0-9-]/gu, char => '_' + char.codePointAt(0)!.toString(16) + '_'),
        '--stagger': Math.min(index, 8) + 3,
      } as CSSProperties}
    >
      <div className="card-print">
        <div className="print-heading">
          <span key={highlightSeq ?? 0} className="print-number" aria-label={'印相 ' + (index + 1)}>{String(index + 1).padStart(2, '0')}</span>
          <div className="print-meta-stamps">
            {memo.frameCode && <span key={`frm-${highlightSeq ?? 0}`} className="print-frame-code mono">{memo.frameCode}</span>}
            <span className="print-stamp mono">{category.label} <span aria-hidden="true">/</span> {source.label}</span>
          </div>
        </div>
        <div className="print-visual">
          <div className="card-media">
            {coverSrc && coverSrc !== brokenCover ? <img src={coverSrc} alt="" decoding="async" onError={() => setBrokenCover(coverSrc)} />
              : <div className="card-placeholder"><Aperture size={33} strokeWidth={1} /><span>暂无封面</span></div>}
          </div>
          <div className="card-swatches" role="group" aria-label={category.label + '色板'}>
            {category.swatches.map(hex => <span key={hex} role="img" data-hex={hex} aria-label={hex}
              style={{ '--swatch': hex } as CSSProperties} />)}
          </div>
        </div>
        <div className="card-content">
          <h3><button type="button" id={'recipe-' + memo.id} className="card-primary-trigger" onClick={onOpen}>{memo.title}</button></h3>
          <div className="card-tags">{memo.tags.filter(tag => tag !== category.label).slice(0, 2).map(tag => <span key={tag}>{tag}</span>)}</div>
          {memo.note && <p className="print-note">{memo.note}</p>}
          <div className="card-params">{params.slice(0, 3).map(param => <ParamBadge key={param.id} label={param.key} value={param.value} />)}</div>
        </div>
        <div className="card-footer">
          <span className="card-param-count"><b>{String(params.length).padStart(2, '0')}</b> 项参数</span>
          <div className="card-actions">
            <button type="button" className="icon-button favorite-button" aria-label={(memo.favorite ? '取消收藏「' : '收藏「') + memo.title + '」'} title={memo.favorite ? '取消收藏' : '收藏'} aria-pressed={memo.favorite} disabled={pending} onClick={onFavorite}><Star key={String(memo.favorite)} size={17} /></button>
            <button className="icon-button" type="button" aria-label={'复制配方「' + memo.title + '」'} onClick={onCopy}><Clipboard size={16} /></button>
          </div>
        </div>
      </div>
    </article>
  );
}
