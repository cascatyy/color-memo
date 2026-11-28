import { Aperture, ArrowUpRight, Star } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { SOURCE_APP_META, type ColorMemo } from '../types/memo';
import { ParamBadge } from './ParamBadge';

export function MemoCard({ memo, onOpen, onFavorite, pending }: {
  memo: ColorMemo;
  onOpen: () => void;
  onFavorite: () => void;
  pending: boolean;
}) {
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const [brokenCover, setBrokenCover] = useState<string>();
  const source = SOURCE_APP_META[memo.sourceApp];
  const params = memo.groups.flatMap(group => group.params);

  return (
    <article className="memo-card">
      <div className="card-film-header" aria-hidden="true">
        <span className="sprocket" /><span>{memo.frameCode}</span><span className="film-dashes" /><span className="sprocket" />
      </div>
      <div className="card-media">
        {cover && cover.dataUrl !== brokenCover ? <img src={cover.dataUrl} alt="" decoding="async" onError={() => setBrokenCover(cover.dataUrl)} />
          : <div className="card-placeholder"><Aperture size={33} strokeWidth={1} /><span>暂无封面</span></div>}
        <span className="source-badge" style={{ '--source-color': source.accent } as CSSProperties}><i />{source.label}</span>
      </div>
      <div className="card-content">
        <div className="card-tags" aria-label="标签">{memo.tags.slice(0, 3).map(tag => <span key={tag}>{tag}</span>)}</div>
        <h3><button type="button" className="card-primary-trigger" onClick={onOpen}>{memo.title}</button></h3>
        <div className="card-params">{params.slice(0, 3).map(param => <ParamBadge key={param.id} label={param.key} value={param.value} />)}</div>
      </div>
      <div className="card-footer">
        <span className="card-param-count"><b>{String(params.length).padStart(2, '0')}</b> 项参数</span>
        <div className="card-actions">
          <button type="button" className="icon-button favorite-button" aria-label={`收藏「${memo.title}」`} title={memo.favorite ? '取消收藏' : '收藏'} aria-pressed={memo.favorite} disabled={pending} onClick={onFavorite}><Star size={16} /></button>
          <ArrowUpRight className="card-arrow" size={16} aria-hidden="true" />
        </div>
      </div>
    </article>
  );
}
