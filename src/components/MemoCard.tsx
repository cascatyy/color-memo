import { Aperture, ArrowUpRight, Clipboard, Star } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo } from '../types/memo';
import { ParamBadge } from './ParamBadge';

export function MemoCard({ memo, onOpen, onFavorite, onCopy, pending, index }: {
  memo: ColorMemo;
  onOpen: () => void;
  onFavorite: () => void;
  onCopy: () => void;
  pending: boolean;
  index: number;
}) {
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const [brokenCover, setBrokenCover] = useState<string>();
  const source = SOURCE_APP_META[memo.sourceApp];
  const params = memo.groups.flatMap(group => group.params);

  return (
    <article className="memo-card" style={{
      viewTransitionName: 'memo-' + memo.id.replace(/[^a-zA-Z0-9-]/gu, char => '_' + char.codePointAt(0)!.toString(16) + '_'),
      '--stagger': Math.min(index, 8) + 3,
    } as CSSProperties} onPointerMove={event => {
      if (event.pointerType === 'touch' || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty('--mx', (event.clientX - bounds.left) + 'px');
      event.currentTarget.style.setProperty('--my', (event.clientY - bounds.top) + 'px');
    }}>
      <div className="card-media">
        {cover && cover.dataUrl !== brokenCover ? <img src={cover.dataUrl} alt="" decoding="async" onError={() => setBrokenCover(cover.dataUrl)} />
          : <div className="card-placeholder"><Aperture size={33} strokeWidth={1} /><span>暂无封面</span></div>}
        <span className="source-badge">{source.label}</span>
        <div className="card-peek">
          {params.length > 0 && <div className="card-peek-params" aria-hidden="true">
            {params.slice(0, 2).map(param => <ParamBadge key={param.id} label={param.key} value={param.value} />)}
          </div>}
          <div className="card-peek-actions">
            <button type="button" onClick={onCopy} aria-label={'一键复制「' + memo.title + '」'}><Clipboard size={14} />一键复制</button>
            <button type="button" onClick={onOpen} aria-label={'进入跟调「' + memo.title + '」'}><ArrowUpRight size={14} />进入跟调</button>
          </div>
        </div>
      </div>
      <div className="card-content">
        <div className="card-tags"><span className="card-category">{STYLE_CATEGORY_META[memo.category].label}</span>{memo.tags.filter(tag => tag !== STYLE_CATEGORY_META[memo.category].label).slice(0, 2).map(tag => <span key={tag}>{tag}</span>)}</div>
        <h3><button type="button" className="card-primary-trigger" onClick={onOpen}>{memo.title}</button></h3>
        <div className="card-params">{params.slice(0, 3).map(param => <ParamBadge key={param.id} label={param.key} value={param.value} />)}</div>
      </div>
      <div className="card-footer">
        <span className="card-param-count"><b>{String(params.length).padStart(2, '0')}</b> 项参数</span>
        <div className="card-actions">
          <button type="button" className="icon-button favorite-button" aria-label={(memo.favorite ? '取消收藏「' : '收藏「') + memo.title + '」'} title={memo.favorite ? '取消收藏' : '收藏'} aria-pressed={memo.favorite} disabled={pending} onClick={onFavorite}><Star key={String(memo.favorite)} size={17} /></button>
          <ArrowUpRight className="card-arrow" size={16} aria-hidden="true" />
        </div>
      </div>
    </article>
  );
}
