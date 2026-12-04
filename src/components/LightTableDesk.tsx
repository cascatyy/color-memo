import { Aperture, ArrowUpRight, Clipboard, Grip, Star } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { useCoverPalette } from '../services/coverPalette';
import { STYLE_CATEGORY_META, type ColorMemo, type GradingProof } from '../types/memo';
import { playDetentTick, playPaperSlap } from '../utils/darkroomAudio';
import type { readFollowProgress } from '../utils/followProgress';
import { memoViewTransitionName, resolveImageUrl } from '../utils/webPlatform';
import { CompareToggle, FollowProgressStamp, RecipeSwatches } from './MemoCard';
import { ParamBadge } from './ParamBadge';
import { RollPicker, RollStamps, type RollAssignment } from './RollPicker';

interface DeskProps extends RollAssignment {
  memos: ColorMemo[];
  pending: Set<string>;
  highlightedId?: string;
  progress: ReadonlyMap<string, ReturnType<typeof readFollowProgress>>;
  compareIds: readonly string[];
  onCompare: (id: string) => void;
  onOpen: (memo: ColorMemo) => void;
  onCopy: (memo: ColorMemo) => void;
  onFavorite: (id: string) => void;
  onMood: (id: string, hex?: string) => void;
  onSwatchCopy: (hex: string) => void;
  onSwatchCopyError: () => void;
  proofs: ReadonlyMap<string, GradingProof>;
}

interface Grab {
  print: HTMLElement;
  pointer: number;
  x: number;
  y: number;
}

const offset = (print: HTMLElement, axis: 'x' | 'y') => parseFloat(print.style.getPropertyValue(`--desk-${axis}`)) || 0;
const clamp = (delta: number, low: number, high: number) => Math.max(low, Math.min(high, delta));

function movePrint(print: HTMLElement, desk: DOMRect, dx: number, dy: number) {
  const rect = print.getBoundingClientRect();
  const x = offset(print, 'x') + clamp(dx, desk.left - rect.left, desk.right - rect.right);
  const y = offset(print, 'y') + clamp(dy, desk.top - rect.top, desk.bottom - rect.bottom);
  print.style.setProperty('--desk-x', `${x}px`);
  print.style.setProperty('--desk-y', `${y}px`);
}

function DeskCover({ memo, onSwatchCopy, onSwatchCopyError }: Pick<DeskProps, 'onSwatchCopy' | 'onSwatchCopyError'> & { memo: ColorMemo }) {
  const [broken, setBroken] = useState<string>();
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const src = cover && resolveImageUrl(cover.dataUrl);
  const category = STYLE_CATEGORY_META[memo.category];
  const palette = useCoverPalette(cover?.id, src, category.swatches);
  return <>
    {src && src !== broken
      ? <img className="desk-photo" src={src} alt="" draggable={false} decoding="async" onError={() => setBroken(src)} />
      : <div className="desk-photo card-placeholder"><Aperture size={28} /><span>暂无封面</span></div>}
    <RecipeSwatches label={category.label} swatches={palette} onCopy={onSwatchCopy} onError={onSwatchCopyError} />
  </>;
}

export function LightTableDesk({ memos, pending, highlightedId, progress, compareIds, onCompare, onOpen, onCopy, onFavorite, onMood, onSwatchCopy, onSwatchCopyError,
  rolls, proofs, onAssign }: DeskProps) {
  const [scatter, setScatter] = useState(true);
  const board = useRef<HTMLDivElement>(null);
  const grabbed = useRef<Grab>(null);
  const depth = useRef(1);
  const layoutKey = JSON.stringify(memos.map(memo => memo.id));

  useLayoutEffect(() => {
    const desk = board.current;
    if (!desk) return;
    const prints = Array.from(desk.querySelectorAll<HTMLElement>('.desk-print'));
    const fit = () => {
      const bounds = desk.getBoundingClientRect();
      if (bounds.width && bounds.height) for (const print of prints) movePrint(print, bounds, 0, 0);
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit);
    observer?.observe(desk);
    for (const print of prints) observer?.observe(print);
    window.addEventListener('resize', fit, { passive: true });
    return () => { observer?.disconnect(); window.removeEventListener('resize', fit); };
  }, [layoutKey, scatter]);

  function release(event: PointerEvent<HTMLElement>, sound: boolean) {
    const drag = grabbed.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    grabbed.current = null;
    drag.print.removeAttribute('data-grabbed');
    if (drag.print.hasPointerCapture(event.pointerId)) drag.print.releasePointerCapture(event.pointerId);
    if (sound) playPaperSlap();
  }

  function arrange(next: boolean) {
    if (grabbed.current) return;
    for (const print of board.current?.querySelectorAll<HTMLElement>('.desk-print') ?? []) {
      print.style.removeProperty('--desk-x');
      print.style.removeProperty('--desk-y');
      print.style.removeProperty('z-index');
    }
    depth.current = 1;
    setScatter(next);
    playDetentTick(next ? 0.9 : 1.12);
  }

  return <section className="light-table-desk" aria-label="灯箱桌台">
    <header className="desk-controls mono">
      <p><span aria-hidden="true" className="desk-lamp" />LIGHT TABLE <span>// 5000K BACKLIT</span></p>
      <div role="group" aria-label="印相排列">
        <button type="button" onClick={() => arrange(true)} aria-pressed={scatter}>随意散落</button>
        <button type="button" onClick={() => arrange(false)} aria-pressed={!scatter}>整齐排阵</button>
      </div>
      <b>{String(memos.length).padStart(2, '0')} PRINTS</b>
    </header>
    <div className="desk-glass" ref={board} data-scattered={scatter ? '' : undefined}>
      {memos.map((memo, index) => {
        const category = STYLE_CATEGORY_META[memo.category];
        const number = String(index + 1).padStart(2, '0');
        const compareSlot = compareIds[0] === memo.id ? 'A' : compareIds[1] === memo.id ? 'B' : undefined;
        const follow = progress.get(memo.id);
        const seed = Array.from(memo.id).reduce((hash, character) => (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0, 0);
        return <article key={memo.id} className="memo-card desk-print"
          data-highlighted={highlightedId === memo.id ? '' : undefined}
          data-comparing={compareSlot}
          style={{
            viewTransitionName: memoViewTransitionName(memo.id),
            '--scat-x': `${(seed % 17) - 8}px`, '--scat-y': `${((seed >>> 7) % 17) - 8}px`,
            '--scat-rotation': `${(((seed >>> 13) % 15) - 7) / 2}deg`,
          } as CSSProperties}
          onPointerEnter={event => { if (event.pointerType !== 'touch') onMood(memo.id, category.swatches[2]); }}
          onPointerLeave={() => onMood(memo.id)}
          onFocus={event => { event.currentTarget.style.zIndex = String(++depth.current); }}
          onPointerDown={event => {
            if (event.button !== 0 || grabbed.current) return;
            const print = event.currentTarget;
            print.style.zIndex = String(++depth.current);
            if (event.target instanceof Element && event.target.closest('button, a')) return;
            grabbed.current = { print, pointer: event.pointerId, x: event.clientX, y: event.clientY };
            print.setPointerCapture(event.pointerId);
            print.setAttribute('data-grabbed', '');
            playPaperSlap();
          }}
          onPointerMove={event => {
            const drag = grabbed.current;
            if (!drag || drag.pointer !== event.pointerId || !board.current) return;
            movePrint(drag.print, board.current.getBoundingClientRect(), event.clientX - drag.x, event.clientY - drag.y);
            drag.x = event.clientX;
            drag.y = event.clientY;
          }}
          onPointerUp={event => release(event, true)}
          onPointerCancel={event => release(event, false)}
          onLostPointerCapture={event => release(event, false)}>
          <div className="desk-print-head"><span className="print-number">{number}</span><span className="print-frame-code mono">{memo.frameCode || `FRM ${number}A`}</span><Grip size={15} aria-hidden="true" /></div>
          <DeskCover memo={memo} onSwatchCopy={onSwatchCopy} onSwatchCopyError={onSwatchCopyError} />
          <div className="desk-print-caption">
            <h3><button type="button" id={'recipe-' + memo.id} className="card-primary-trigger" onClick={() => onOpen(memo)}>{memo.title}</button></h3>
            <div className="card-params">{memo.groups.flatMap(group => group.params).slice(0, 2)
              .map(param => <ParamBadge key={param.id} label={param.key} value={param.value} />)}</div>
          </div>
          <div className="desk-print-actions">
            {follow && <FollowProgressStamp progress={follow} />}
            <RollStamps roll={rolls.find(roll => roll.id === memo.rollId)} proofed={proofs.has(memo.id)} />
            <RollPicker memoId={memo.id} rollId={memo.rollId} rolls={rolls} onAssign={onAssign} />
            <button type="button" className="desk-open" onClick={() => onOpen(memo)}>暗房跟调 <ArrowUpRight size={13} /></button>
            <CompareToggle title={memo.title} slot={compareSlot} onToggle={() => onCompare(memo.id)} />
            <button type="button" onClick={() => onCopy(memo)}><Clipboard size={13} /> 复制</button>
            <button type="button" className="favorite-button" aria-pressed={memo.favorite} disabled={pending.has(memo.id)}
              aria-label={memo.favorite ? '取消收藏' : '收藏'} onClick={() => onFavorite(memo.id)}><Star size={14} /> 收藏</button>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
