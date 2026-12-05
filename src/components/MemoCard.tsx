import { Aperture, Clipboard, Columns2, Star } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { useCoverPalette } from '../services/coverPalette';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo } from '../types/memo';
import { readFollowProgress } from '../utils/followProgress';
import { memoViewTransitionName, resolveImageUrl } from '../utils/webPlatform';
import { ParamBadge } from './ParamBadge';
import { RollPicker, RollStamps, type RollAssignment } from './RollPicker';

export function RecipeSwatches({ label, swatches, onCopy, onError }: {
  label: string;
  swatches: readonly string[];
  onCopy?: (hex: string) => void;
  onError?: () => void;
}) {
  const [copiedHex, setCopiedHex] = useState<string>();
  const [copyFailed, setCopyFailed] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  async function copy(event: MouseEvent<HTMLButtonElement>, hex: string) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(hex);
      setCopyFailed(false);
      setCopiedHex(hex);
      clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedHex(undefined), 1400);
      onCopy?.(hex);
    } catch {
      setCopyFailed(true);
      onError?.();
    }
  }

  return <div className="card-swatches" role="group" aria-label={label + '色板'}>
    {swatches.map((hex, index) => <button key={`${index}-${hex}`} type="button" aria-label={'复制色值 ' + hex}
      data-hex={hex} data-label={copiedHex === hex ? 'COPIED ' + hex : hex}
      data-copied={copiedHex === hex ? '' : undefined} style={{ '--swatch': hex } as CSSProperties}
      onClick={event => void copy(event, hex)} />)}
    <div className="sr-only" role="status">{copyFailed ? '无法复制色值' : copiedHex && 'COPIED ' + copiedHex}</div>
  </div>;
}

export function FollowProgressStamp({ progress }: { progress: ReturnType<typeof readFollowProgress> }) {
  const { done, total } = progress;
  if (!done) return null;
  return <span className="follow-progress-stamp mono" data-proofed={done === total ? '' : undefined}>
    {done === total ? '✓ 已校样' : `跟调 ${String(done).padStart(2, '0')}/${String(total).padStart(2, '0')}`}
  </span>;
}

export function CompareToggle({ title, slot, onToggle }: { title: string; slot?: 'A' | 'B'; onToggle: () => void }) {
  const label = `${slot ? '移出' : '加入'}对比「${title}」`;
  return <button type="button" className="icon-button compare-toggle" title={label} aria-label={label} aria-pressed={Boolean(slot)} onClick={onToggle}>
    <Columns2 size={16} aria-hidden="true" />{slot && <span>{slot}</span>}
  </button>;
}

export function MemoCard({ memo, onOpen, onFavorite, onCopy, onSwatchCopy, onSwatchCopyError, onMood, pending, index, highlightSeq,
  progress, compareSlot, onCompare, onTag, rolls, onAssign, proofed }: RollAssignment & {
  memo: ColorMemo;
  onOpen: () => void;
  onFavorite: () => void;
  onCopy: () => void;
  onSwatchCopy?: (hex: string) => void;
  onSwatchCopyError?: () => void;
  onMood?: (hex?: string) => void;
  pending: boolean;
  index: number;
  highlightSeq?: number;
  progress: ReturnType<typeof readFollowProgress>;
  compareSlot?: 'A' | 'B';
  onCompare: () => void;
  onTag: (tag: string) => void;
  proofed: boolean;
}) {
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const coverSrc = cover ? resolveImageUrl(cover.dataUrl) : undefined;
  const [brokenCover, setBrokenCover] = useState<string>();
  const [developing, setDeveloping] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const tiltRaf = useRef(0);
  const pendingTilt = useRef<{ rx: number; ry: number; gx: number; gy: number } | null>(null);
  const source = SOURCE_APP_META[memo.sourceApp];
  const category = STYLE_CATEGORY_META[memo.category];
  const palette = useCoverPalette(cover?.id, coverSrc, category.swatches);
  const params = memo.groups.flatMap(group => group.params);
  const frameLabel = memo.frameCode || `FRM ${String(index + 1).padStart(2, '0')}A`;

  // One-shot darkroom silver-gelatin developing-tray reveal when entering viewport
  useEffect(() => {
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined' || !matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      return;
    }
    let doneTimer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setDeveloping(true);
      doneTimer = window.setTimeout(() => setDeveloping(false), 820);
    }, { threshold: 0.14, rootMargin: '40px 0px' });
    observer.observe(node);
    return () => {
      observer.disconnect();
      clearTimeout(doneTimer);
    };
  }, []);

  useEffect(() => () => cancelAnimationFrame(tiltRaf.current), []);

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === 'touch' || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
    const node = cardRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    pendingTilt.current = {
      rx: (0.5 - ny) * 6.4,
      ry: (nx - 0.5) * 7.2,
      gx: nx * 100,
      gy: ny * 100,
    };
    if (!tiltRaf.current) {
      tiltRaf.current = requestAnimationFrame(() => {
        tiltRaf.current = 0;
        const next = pendingTilt.current;
        if (!next || !cardRef.current) return;
        cardRef.current.dataset.tilting = '';
        cardRef.current.style.setProperty('--card-rx', `${next.rx.toFixed(2)}deg`);
        cardRef.current.style.setProperty('--card-ry', `${next.ry.toFixed(2)}deg`);
        cardRef.current.style.setProperty('--glare-x', `${next.gx.toFixed(1)}%`);
        cardRef.current.style.setProperty('--glare-y', `${next.gy.toFixed(1)}%`);
        cardRef.current.style.setProperty('--glare-o', '1');
      });
    }
  }

  function resetTilt() {
    cancelAnimationFrame(tiltRaf.current);
    tiltRaf.current = 0;
    pendingTilt.current = null;
    const node = cardRef.current;
    if (!node) return;
    delete node.dataset.tilting;
    node.style.removeProperty('--card-rx');
    node.style.removeProperty('--card-ry');
    node.style.removeProperty('--glare-x');
    node.style.removeProperty('--glare-y');
    node.style.removeProperty('--glare-o');
  }

  return (
    <article
      ref={cardRef}
      className="memo-card"
      data-highlighted={highlightSeq ? '' : undefined}
      data-developing={developing ? '' : undefined}
      data-comparing={compareSlot}
      onPointerEnter={event => { if (event.pointerType !== 'touch') onMood?.(palette[2]); }}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        resetTilt();
        onMood?.();
      }}
      style={{
        viewTransitionName: memoViewTransitionName(memo.id),
      } as CSSProperties}
    >
      <div className="card-print">
        <div className="print-heading">
          <span key={`frm-${highlightSeq ?? 0}`} className="print-frame-anchor mono">{frameLabel}</span>
          <span className="print-stamp">{category.label} <span aria-hidden="true">/</span> {source.label}</span>
        </div>
        <div className="print-visual">
          <div className="contact-sprocket-bar" aria-hidden="true">
            <span>{frameLabel}</span>
            <span className="contact-sprocket-holes" />
            <span>{source.shortCode}</span>
          </div>
          <div className="card-media">
            {coverSrc && coverSrc !== brokenCover ? <img src={coverSrc} alt="" width={cover?.width ?? 1120} height={cover?.height ?? 751} loading="lazy" decoding="async" onError={() => setBrokenCover(coverSrc)} />
              : <div className="card-placeholder"><Aperture size={33} strokeWidth={1} /><span>暂无封面</span></div>}
            <span className="focus-corners" aria-hidden="true" />
          </div>
          <RecipeSwatches label={category.label} swatches={palette} onCopy={onSwatchCopy} onError={onSwatchCopyError} />
        </div>
        <div className="card-content">
          <h3><button type="button" id={'recipe-' + memo.id} className="card-primary-trigger" onClick={onOpen}>{memo.title}</button></h3>
          <div className="card-tags">{memo.tags.filter(tag => tag !== category.label).slice(0, 2).map(tag => <button key={tag} type="button" onClick={event => {
            event.stopPropagation();
            onTag(tag);
          }}>{tag}</button>)}</div>
          {memo.note && <p className="print-note">{memo.note}</p>}
          <div className="card-params">{params.slice(0, 3).map(param => <ParamBadge key={param.id} label={param.key} value={param.value} />)}</div>
        </div>
        <div className="card-footer">
          <div className="card-footer-stamps">
            <span className="card-param-count"><b>{String(params.length).padStart(2, '0')}</b> 项参数</span>
            <FollowProgressStamp progress={progress} />
            <RollStamps roll={rolls.find(roll => roll.id === memo.rollId)} proofed={proofed} />
          </div>
          <div className="card-actions">
            <RollPicker memoId={memo.id} rollId={memo.rollId} rolls={rolls} onAssign={onAssign} />
            <CompareToggle title={memo.title} slot={compareSlot} onToggle={onCompare} />
            <button type="button" className="icon-button favorite-button" aria-label={(memo.favorite ? '取消收藏「' : '收藏「') + memo.title + '」'} title={memo.favorite ? '取消收藏' : '收藏'} aria-pressed={memo.favorite} disabled={pending} onClick={onFavorite}><Star key={String(memo.favorite)} size={17} /></button>
            <button className="icon-button" type="button" aria-label={'复制配方「' + memo.title + '」'} onClick={onCopy}><Clipboard size={16} /></button>
          </div>
        </div>
      </div>
    </article>
  );
}
