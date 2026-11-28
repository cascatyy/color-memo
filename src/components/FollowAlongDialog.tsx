import { Aperture, ArrowUpRight, Check, Clipboard, Pencil, RotateCcw, Trash2, ZoomIn } from 'lucide-react';
import { useRef, useState, type CSSProperties } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo } from '../types/memo';
import { analyzeParamValue, formatMemo } from '../utils/webPlatform';
import { DialogShell } from './DialogShell';
import { ImageLightbox } from './ImageLightbox';
import { ParamBadge } from './ParamBadge';

export function FollowAlongDialog({ memo, onClose, onEdit, onDelete, notify }: {
  memo: ColorMemo;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
  notify: (message: string, error?: boolean) => void;
}) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [imageIndex, setImageIndex] = useState(() => Math.max(0, memo.images.findIndex(image => image.id === memo.coverImageId)));
  const [lightbox, setLightbox] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const editAfterClose = useRef(false);
  const image = memo.images[imageIndex];
  const total = memo.groups.reduce((sum, group) => sum + group.params.length, 0);
  const percent = total ? Math.round(checked.size / total * 100) : 0;

  function toggleParam(id: string) {
    setChecked(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(formatMemo(memo));
      setCopied(true);
      notify('已复制调色配方');
    } catch {
      setCopied(false);
      notify('无法访问剪贴板，请检查浏览器权限。', true);
    }
  }

  async function remove(close: () => void) {
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await onDelete();
      close();
    } catch {
      setDeleteFailed(true);
      setDeleting(false);
    }
  }

  return (
    <DialogShell title={memo.title} eyebrow={<><span>{memo.frameCode}</span><span>修图跟调模式</span></>} className="follow-dialog" onClose={() => editAfterClose.current ? onEdit() : onClose()}>
      {close => <>
        <div className="dialog-scroll follow-layout">
          <aside className="follow-reference" aria-label="参考图片">
            {image ? <button type="button" className="follow-photo" onClick={() => setLightbox(true)} aria-label="放大查看截图">
              <img src={image.dataUrl} alt={image.name} /><span className="zoom-badge"><ZoomIn size={16} />查看原图</span>
            </button> : <div className="card-placeholder follow-photo"><Aperture size={30} /><span>暂无参考图片</span></div>}
            {memo.images.length > 1 && <div className="thumbnail-strip" aria-label="参考图片列表">
              {memo.images.map((item, index) => <button type="button" className="thumbnail" key={item.id} aria-label={`查看第 ${index + 1} 张图片`} aria-pressed={index === imageIndex} onClick={() => setImageIndex(index)}><img src={item.dataUrl} alt="" /></button>)}
            </div>}
            <div className="reference-meta"><strong>{SOURCE_APP_META[memo.sourceApp].label}</strong><div className="card-tags"><span className="card-category">{STYLE_CATEGORY_META[memo.category].label}</span>{memo.tags.filter(tag => tag !== STYLE_CATEGORY_META[memo.category].label).map(tag => <span key={tag}>{tag}</span>)}</div>
              {memo.sourceUrl && <a className="source-link" href={memo.sourceUrl} target="_blank" rel="noreferrer">查看原笔记 <ArrowUpRight size={14} /></a>}
            </div>
            {memo.note && <section className="memo-note"><h2>拍摄与调色笔记</h2><p>{memo.note}</p></section>}
          </aside>
          <div className="follow-params">
            <div className="progress-box">
              <div className="progress-ring" role="progressbar" aria-label="跟调进度" aria-valuenow={percent}
                aria-valuetext={`已调 ${checked.size} / ${total} 项`}>
                <svg viewBox="0 0 64 64" aria-hidden="true">
                  <circle className="ring-track" cx="32" cy="32" r="27" />
                  <circle className="ring-fill" cx="32" cy="32" r="27" pathLength="100" style={{ strokeDashoffset: 100 - percent }} />
                </svg>
                <b aria-hidden="true">{percent}%</b>
              </div>
              <div className="progress-meta"><strong>跟调进度</strong><span aria-live="polite">已调 <b>{checked.size} / {total}</b> 项</span></div>
              <button type="button" className="reset-checks" disabled={!checked.size} onClick={() => setChecked(new Set())}>
                <RotateCcw size={13} />重置打勾
              </button>
            </div>
            {!total && <p className="muted">还没有参数。可在编辑中添加。</p>}
            {memo.groups.map(group => <section className="follow-group" key={group.id}>
              <h2>{group.groupName}</h2>
              {group.params.map(param => {
                const id = JSON.stringify([group.id, param.id]);
                const complete = checked.has(id);
                const { polarity, magnitude } = analyzeParamValue(param.value);
                return <button type="button" className="follow-row" key={param.id} aria-pressed={complete} onClick={() => toggleParam(id)}>
                  <span className="row-check" aria-hidden="true">{complete && <svg viewBox="0 0 16 16" width="13" height="13"><path d="m3 8 3 3 7-7" pathLength="1" /></svg>}</span>
                  <span className="follow-param-name">{param.key}{param.hint && <small>{param.hint}</small>}</span>
                  <span className={`micro-bar ${polarity}`} aria-hidden="true" style={{ '--magnitude': `${magnitude / 2}%` } as CSSProperties}><i /></span>
                  <ParamBadge value={param.value} />
                  {complete && <span className="sr-only">已调</span>}
                </button>;
              })}
            </section>)}
          </div>
        </div>
        <footer className="dialog-footer follow-footer">
          {confirmDelete ? <div className="delete-confirm"><span role="status" className={deleteFailed ? 'danger-text' : undefined}>{deleteFailed ? '删除失败，请重试。' : '删除这条备忘录？'}</span><button type="button" className="button button-quiet" disabled={deleting} onClick={() => { setConfirmDelete(false); setDeleteFailed(false); }}>取消</button><button type="button" className="button button-danger" disabled={deleting} onClick={() => void remove(close)}>{deleting ? '删除中…' : '确认删除'}</button></div>
            : <button type="button" className="button button-quiet danger-text" onClick={() => setConfirmDelete(true)}><Trash2 size={16} />删除</button>}
          {!confirmDelete && <div className="footer-actions">
            <button type="button" className="button button-quiet" onClick={() => { editAfterClose.current = true; close(); }}><Pencil size={15} />编辑</button>
            <button type="button" className="button button-primary" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Clipboard size={16} />}{copied ? '已复制' : '复制配方'}</button>
          </div>}
        </footer>
        {lightbox && <ImageLightbox images={memo.images} index={imageIndex} onIndex={setImageIndex} onClose={() => setLightbox(false)} />}
      </>}
    </DialogShell>
  );
}
