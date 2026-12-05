import { Aperture, ArrowUpRight, Check, ChevronLeft, ChevronRight, Clipboard, CopyPlus, Download, Pencil, RotateCcw, Trash2, ZoomIn } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useCoverPalette } from '../services/coverPalette';
import { exportRecipePosterPng } from '../services/posterExport';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo, type ColorParamGroup, type GradingProof } from '../types/memo';
import { analyzeParamValue, formatMemo, resolveImageUrl } from '../utils/webPlatform';
import { playDetentTick } from '../utils/darkroomAudio';
import { paramCheckKey, readFollowChecks, saveFollowChecks } from '../utils/followProgress';
import { DialogShell } from './DialogShell';
import { ImageLightbox } from './ImageLightbox';
import { RecipeSwatches } from './MemoCard';
import { ParamBadge } from './ParamBadge';
import { PhotoGradingPanel } from './PhotoGradingPanel';
import { RecipeDnaCurve } from './RecipeDnaCurve';
import { RollPicker, type RollAssignment } from './RollPicker';
import { SlidingTabs } from './SlidingTabs';

export type FollowTab = 'checklist' | 'sandbox';
const followTabs = [{ id: 'checklist', label: '跟调清单' }, { id: 'sandbox', label: '实时试色' }] as const;

export function FollowAlongDialog({ memo, onClose, onEdit, onDelete, onDerive, previous, next, onNavigate,
  initialTab = 'checklist', theme, rolls, onAssign, proof, onSaveProof, onClearProof }: RollAssignment & {
  memo: ColorMemo;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
  onDerive: () => void;
  previous?: ColorMemo;
  next?: ColorMemo;
  onNavigate?: (memo: ColorMemo, tab: FollowTab) => void;
  initialTab?: FollowTab;
  theme: 'dark' | 'light';
  proof?: GradingProof;
  onSaveProof: (proof: GradingProof) => Promise<void>;
  onClearProof: () => Promise<void>;
}) {
  const [tab, setTab] = useState<FollowTab>(initialTab);
  const [sandboxVisited, setSandboxVisited] = useState(initialTab === 'sandbox');
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [checked, setChecked] = useState(() => readFollowChecks(memo));
  const [remainingOnly, setRemainingOnly] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [progressError, setProgressError] = useState(false);
  const templates = SOURCE_APP_META[memo.sourceApp].templates;
  const order = (name: string, names: readonly string[]) => {
    const index = names.indexOf(name);
    return index < 0 ? Infinity : index;
  };
  const groupNames = templates.map(([name]) => name);
  const groups = [...memo.groups].sort((a, b) => order(a.groupName, groupNames) - order(b.groupName, groupNames))
    .map(group => {
      const names = templates.find(([name]) => name === group.groupName) ?? [];
      return { ...group, params: [...group.params].sort((a, b) => order(a.key, names) - order(b.key, names)) };
    });
  const [imageIndex, setImageIndex] = useState(() => Math.max(0, memo.images.findIndex(image => image.id === memo.coverImageId)));
  const [lightbox, setLightbox] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [copied, setCopied] = useState<'full' | 'remaining'>();
  const [proofStampSeq, setProofStampSeq] = useState(0);
  const [justCheckedId, setJustCheckedId] = useState<string>();
  const justCheckedTimer = useRef<number | undefined>(undefined);
  const paramsRef = useRef<HTMLDivElement>(null);
  const remainingToggle = useRef<HTMLButtonElement>(null);
  const focusAfterCheck = useRef<number>(undefined);
  const afterClose = useRef<() => void>(undefined);
  const deletingRef = useRef(false);
  const image = memo.images[imageIndex];
  const cover = memo.images.find(item => item.id === memo.coverImageId) ?? memo.images[0];
  const category = STYLE_CATEGORY_META[memo.category];
  const palette = useCoverPalette(cover?.id, cover && resolveImageUrl(cover.dataUrl), category.swatches);
  const referencePalette = useCoverPalette(image?.id, image && resolveImageUrl(image.dataUrl), category.swatches);
  const total = memo.groups.reduce((sum, group) => sum + group.params.length, 0);
  const isComplete = total > 0 && checked.size === total;
  const percent = total ? Math.round(checked.size / total * 100) : 0;

  useEffect(() => () => clearTimeout(justCheckedTimer.current), []);

  useLayoutEffect(() => {
    if (focusAfterCheck.current === undefined) return;
    const rows = paramsRef.current?.querySelectorAll<HTMLButtonElement>('.follow-row');
    const row = rows?.[Math.min(focusAfterCheck.current, rows.length - 1)];
    (row ?? remainingToggle.current)?.focus();
    focusAfterCheck.current = undefined;
  }, [checked]);

  function updateChecks(next: Set<string>) {
    setChecked(next);
    setCopied(undefined);
    if (next.size === total && checked.size !== total) setProofStampSeq(seq => seq + 1);
    try {
      saveFollowChecks(memo, next);
      setProgressError(false);
    } catch { setProgressError(true); }
  }

  function toggleParam(id: string, row: HTMLButtonElement) {
    const next = new Set(checked);
    const willCheck = !next.delete(id);
    playDetentTick(willCheck ? 1.12 : 0.85);
    clearTimeout(justCheckedTimer.current);
    if (willCheck) {
      next.add(id);
      setJustCheckedId(id);
      justCheckedTimer.current = window.setTimeout(() => setJustCheckedId(undefined), 300);
      if (remainingOnly) focusAfterCheck.current = Array.from(paramsRef.current?.querySelectorAll('.follow-row') ?? []).indexOf(row);
    } else {
      setJustCheckedId(undefined);
    }
    updateChecks(next);
  }

  function handleParamsKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = Array.from(paramsRef.current?.querySelectorAll<HTMLButtonElement>('.follow-row') ?? []);
    if (!rows.length) return;
    const activeRow = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>('.follow-row') : null;
    const currentIndex = activeRow ? rows.indexOf(activeRow) : -1;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = currentIndex < 0 ? (step > 0 ? 0 : rows.length - 1) : (currentIndex + step + rows.length) % rows.length;
    rows[nextIndex]?.focus();
  }

  function toggleGroup(group: ColorParamGroup, completed: boolean) {
    const next = new Set(checked);
    for (const param of group.params) {
      const id = paramCheckKey(group.id, param);
      if (completed) next.delete(id);
      else next.add(id);
    }
    if (remainingOnly && !completed) focusAfterCheck.current = 0;
    playDetentTick();
    updateChecks(next);
  }

  function moveTo(target: ColorMemo, close: () => void) {
    if (!onNavigate || deletingRef.current || afterClose.current) return;
    playDetentTick();
    afterClose.current = () => onNavigate(target, tab);
    close();
  }

  async function copy(mode: 'full' | 'remaining') {
    const remaining = groups.map(group => ({
      ...group, params: group.params.filter(param => !checked.has(paramCheckKey(group.id, param))),
    })).filter(group => group.params.length);
    try {
      await navigator.clipboard.writeText(mode === 'full' ? formatMemo(memo) : formatMemo({ ...memo, groups: remaining }, { paramsOnly: true }));
      setCopied(mode);
      setCopyError('');
    } catch {
      setCopied(undefined);
      setCopyError('浏览器未允许复制，请检查剪贴板权限后重试。');
    }
  }

  async function remove(close: () => void) {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await onDelete();
      deletingRef.current = false;
      close();
    } catch {
      deletingRef.current = false;
      setDeleteFailed(true);
      setDeleting(false);
    }
  }

  async function exportPoster() {
    if (exporting) return;
    setExporting(true);
    setExportStatus('');
    try {
      await exportRecipePosterPng(memo, { theme, palette, proof });
      setExportStatus('印相卡已生成');
    } catch {
      setExportStatus('无法生成印相卡，请重试。');
    } finally {
      setExporting(false);
    }
  }

  const reference = <>
    {image ? <button type="button" className="follow-photo" onClick={() => setLightbox(true)} aria-label="放大查看截图">
      <img src={resolveImageUrl(image.dataUrl)} alt={image.name} /><span className="zoom-badge"><ZoomIn size={16} />查看原图</span>
    </button> : <div className="card-placeholder follow-photo"><Aperture size={30} /><span>暂无参考图片</span></div>}
    <RecipeSwatches label={category.label} swatches={referencePalette} />
    {memo.images.length > 1 && <div className="thumbnail-strip" aria-label="参考图片列表">
      {memo.images.map((item, index) => <button type="button" className="thumbnail" key={item.id} aria-label={`查看第 ${index + 1} 张图片`} aria-pressed={index === imageIndex} onClick={() => setImageIndex(index)}><img src={resolveImageUrl(item.dataUrl)} alt="" /></button>)}
    </div>}
    <div className="reference-meta"><strong>{SOURCE_APP_META[memo.sourceApp].label}</strong><div className="card-tags"><span className="card-category">{STYLE_CATEGORY_META[memo.category].label}</span>{memo.tags.filter(tag => tag !== STYLE_CATEGORY_META[memo.category].label).map(tag => <span key={tag}>{tag}</span>)}</div>
      {memo.sourceUrl && <a className="source-link" href={memo.sourceUrl} target="_blank" rel="noreferrer">查看原笔记 <ArrowUpRight size={14} /></a>}
    </div>
    <RecipeDnaCurve memo={memo} />
    {memo.note && <section className="memo-note"><h2>拍摄与调色笔记</h2><p>{memo.note}</p></section>}
  </>;

  return (
    <DialogShell title={memo.title} eyebrow={<>{memo.frameCode && <span className="mono">{memo.frameCode}</span>}<span>{SOURCE_APP_META[memo.sourceApp].label}</span><span>{STYLE_CATEGORY_META[memo.category].label}</span></>}
      headerActions={close => onNavigate && (previous || next) ? (
        <nav className="follow-header-nav" aria-label="浏览配方">
          <button type="button" className="follow-prev icon-button" aria-label="上一条配方" title="上一条（←）" disabled={!previous || deleting} onClick={() => previous && moveTo(previous, close)}><ChevronLeft size={16} /></button>
          <button type="button" className="follow-next icon-button" aria-label="下一条配方" title="下一条（→）" disabled={!next || deleting} onClick={() => next && moveTo(next, close)}><ChevronRight size={16} /></button>
        </nav>
      ) : null}
      className="follow-dialog" allowDismiss={() => !deletingRef.current} onClose={() => (afterClose.current ?? onClose)()}
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey ||
          lightbox || referenceOpen || confirmDelete || !(event.target instanceof HTMLElement) ||
          event.target.closest('input, textarea, select, .sliding-track, .roll-picker, .grading-panel, [contenteditable]:not([contenteditable="false"])')) return;
        if (tab === 'checklist') handleParamsKeyDown(event);
        const target = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : undefined;
        if (!target || !onNavigate) return;
        const button = event.currentTarget.querySelector<HTMLButtonElement>(event.key === 'ArrowLeft' ? '.follow-prev' : '.follow-next');
        event.preventDefault();
        button?.click();
      }}>
      {close => <>
        <div className="follow-bar" data-complete={isComplete ? '' : undefined}>
          <SlidingTabs label="跟调视图" value={tab} options={followTabs} onChange={next => {
            if (next === tab) return;
            playDetentTick();
            if (next === 'sandbox') setSandboxVisited(true);
            setTab(next);
          }} />
          {tab === 'checklist' && <div className="progress-box">
            <div className="progress-ring" data-complete={isComplete ? '' : undefined} role="progressbar" aria-label="跟调进度" aria-valuenow={percent}
              aria-valuetext={`已调 ${checked.size} / ${total} 项${isComplete ? '，已全部调完' : ''}`}>
              <svg viewBox="0 0 64 64" aria-hidden="true">
                <circle className="ring-track" cx="32" cy="32" r="27" />
                <circle className="ring-fill" cx="32" cy="32" r="27" pathLength="100" style={{ strokeDashoffset: 100 - percent }} />
              </svg>
              <b aria-hidden="true">{percent}%</b>
            </div>
            <div className="progress-meta"><strong>{isComplete ? '校样通过' : '跟调进度'}</strong><span aria-live="polite">已调 <b>{checked.size} / {total}</b> 项</span></div>
            {isComplete && (
              <span key={proofStampSeq} className="proof-stamp mono" data-fresh={proofStampSeq > 0 ? '' : undefined} role="status">
                <i>PROOFED</i>
                <b>已调完</b>
              </span>
            )}
            {checked.size > 0 && <button type="button" className="reset-checks" onClick={() => {
              playDetentTick(0.85);
              setJustCheckedId(undefined);
              updateChecks(new Set());
              (remainingToggle.current ?? paramsRef.current)?.focus();
            }}>
              <RotateCcw size={13} />重置打勾
            </button>}
          </div>}
          <div className="follow-tools">
            <RollPicker memoId={memo.id} rollId={memo.rollId} rolls={rolls} onAssign={onAssign} />
            {tab === 'checklist' && total > 0 && <button type="button" ref={remainingToggle} className="button button-quiet study-toggle" aria-pressed={remainingOnly}
              onClick={() => { playDetentTick(); setRemainingOnly(current => !current); }}>仅看未调</button>}
            {tab === 'checklist' && <button type="button" className="button button-quiet reference-toggle" aria-expanded={referenceOpen} onClick={() => setReferenceOpen(!referenceOpen)}>{referenceOpen ? '收起参考' : '查看参考'}</button>}
          </div>
        </div>
        {tab === 'checklist' && progressError && <p className="follow-progress-error danger-text" role="status">浏览器无法记住本次进度。</p>}
        {tab === 'checklist' && <div className="dialog-scroll follow-layout">
          <aside className="follow-reference" aria-label="参考图片">
            {reference}
          </aside>
          <div ref={paramsRef} className="follow-params">
            {!total && <div className="empty-params"><p>还没有参数</p>{image && <button type="button" className="button button-quiet" onClick={() => setLightbox(true)}>查看参考图</button>} <button type="button" className="button button-primary" onClick={() => { afterClose.current = onEdit; close(); }}>补录参数</button></div>}
            {remainingOnly && isComplete && <p className="empty-params follow-complete" role="status"><Check size={17} />校样通过，所有参数都已调完。</p>}
            {groups.map(group => {
              const completed = group.params.every(param => checked.has(paramCheckKey(group.id, param)));
              const shown = group.params.filter(param => !remainingOnly || !checked.has(paramCheckKey(group.id, param)));
              if (!shown.length) return null;
              return <section className="follow-group" key={group.id}>
              <header><h2>{group.groupName}</h2><button type="button" className="button button-quiet"
                onClick={() => toggleGroup(group, completed)}>{completed ? '取消本组' : '全勾'}</button></header>
              {shown.map(param => {
                const id = paramCheckKey(group.id, param);
                const complete = checked.has(id);
                const { polarity, magnitude } = analyzeParamValue(param.value);
                return <button type="button" className="follow-row" key={param.id} aria-pressed={complete} data-just-checked={justCheckedId === id ? '' : undefined} onClick={event => toggleParam(id, event.currentTarget)}>
                  <span className="row-check" aria-hidden="true">{complete && <svg viewBox="0 0 16 16" width="13" height="13"><path d="m3 8 3 3 7-7" pathLength="1" /></svg>}</span>
                  <span className="follow-param-name">{param.key}{param.hint && <small>{param.hint}</small>}</span>
                  <span className={`micro-bar ${polarity}`} aria-hidden="true" style={{ '--magnitude': `${magnitude / 2}%` } as CSSProperties}><i /></span>
                  <ParamBadge value={param.value} />
                  {complete && <span className="sr-only">已调</span>}
                </button>;
              })}
            </section>;
            })}
          </div>
        </div>}
        {sandboxVisited && <div className="dialog-scroll follow-sandbox" hidden={tab !== 'sandbox'}>
          <PhotoGradingPanel memo={memo} proof={proof} onSave={onSaveProof} onClear={onClearProof} />
        </div>}
        <footer className="dialog-footer follow-footer">
          {copyError && <p className="copy-error danger-text" role="status">{copyError}</p>}
          {exportStatus && <p className="poster-status mono" role="status">{exportStatus}</p>}
          {confirmDelete ? <div className="delete-confirm"><span role="status" className={deleteFailed ? 'danger-text' : undefined}>{deleteFailed ? '删除失败，请重试。' : '删除这条备忘录？'}</span><button type="button" className="button button-quiet" disabled={deleting} onClick={() => { setConfirmDelete(false); setDeleteFailed(false); }}>取消</button><button type="button" className="button button-danger" disabled={deleting} onClick={() => void remove(close)}>{deleting ? '删除中…' : '确认删除'}</button></div>
            : <div className="footer-actions follow-footer-actions">
            <button type="button" className="button button-quiet danger-text follow-delete" onClick={() => setConfirmDelete(true)}><Trash2 size={16} />删除</button>
            <button type="button" className="button button-quiet" disabled={exporting} onClick={() => void exportPoster()}><Download size={15} />{exporting ? '正在生成…' : '导出印相卡'}</button>
            <button type="button" className="button button-quiet" onClick={() => { afterClose.current = onEdit; close(); }}><Pencil size={15} />编辑</button>
            <button type="button" className="button button-quiet" onClick={() => { afterClose.current = onDerive; close(); }}><CopyPlus size={15} />衍生变体</button>
            {checked.size > 0 && checked.size < total && <button type="button" className="button button-quiet" onClick={() => void copy('remaining')}>{copied === 'remaining' ? '已复制未调' : '仅复制未调'}</button>}
            <button type="button" className="button button-primary" onClick={() => void copy('full')}>{copied === 'full' ? <Check size={16} /> : <Clipboard size={16} />}{copied === 'full' ? '已复制' : '复制配方'}</button>
          </div>}
        </footer>
        {referenceOpen && <DialogShell title="参考图片与笔记" className="reference-dialog" onClose={() => setReferenceOpen(false)}>
          {() => <div className="dialog-scroll reference-body">{reference}</div>}
        </DialogShell>}
        {lightbox && <ImageLightbox images={memo.images} index={imageIndex} onIndex={setImageIndex} onClose={() => setLightbox(false)} />}
      </>}
    </DialogShell>
  );
}
