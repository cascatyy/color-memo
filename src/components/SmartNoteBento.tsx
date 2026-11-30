import { ArrowRight, ArrowUpRight, Check, FileText, ImagePlus, LoaderCircle, Scissors, X } from 'lucide-react';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { parseSocialNote } from '../services/socialNoteParser';
import { MAX_MEMO_IMAGES, type AISettings, type ExtractedMemo, type MemoDraft, type StoredImage } from '../types/memo';
import { useMagnetic } from '../utils/magnetic';
import { useSpotlight } from '../utils/pointerPosition';
import { imageFilesFromClipboard, resolveImageUrl } from '../utils/webPlatform';

const samples = [
  { label: '海边清透冷白皮 · iPhone', text: `海边清透冷白皮
iPhone 相册
曝光 +8 鲜明度 +28 高光 -32 阴影 +18 对比度 -10 黑点 +6
色温 -12 色调 +4 自然饱和度 +13 饱和度 -8
薄云天气先保住浪花细节，再稍微提亮面部。
#清透人像[话题]# #冷白皮 #海边` },
  { label: '富士 Classic Neg 街拍 · 胶片', text: `富士 Classic Neg 街拍
胶片模拟：Classic Neg.
动态范围 DR400
白平衡：日光　白平衡偏移：R+2 B-4
颗粒效果：弱 / 小，色彩效果：强，蓝色彩效果：弱
高光色调 -1 阴影色调 +1 色彩 +2 锐度 -1 曝光补偿 -0.33 EV
#胶片复古 #街拍` },
  { label: '落日橘子海氛围感 · 醒图', text: `落日橘子海氛围感
醒图
光感 +12 亮度 -6 对比度 -10 高光 -28 阴影 +16
色温 +18 饱和度 -5 结构 -8 颗粒 +12
橙色：色相-4 饱和度-10 明度+18
蓝色HSL：H-8 S+15 L-10
#落日暖金 #橘子海` },
];
const stages = [
  '读取笔记正文与配图',
  '千问 3.8 识别图内参数',
  '拟定标题并自动分类',
  '归档入库加盖编号',
];

export function SmartNoteBento({ text, files, settings, onText: setText, onFiles: setFiles, onOpen, onAutoSave, onSample, draft, onResumeDraft, onDiscardDraft }: {
  text: string;
  files: File[];
  settings: AISettings;
  onText: (text: string) => void;
  onFiles: Dispatch<SetStateAction<File[]>>;
  onOpen: () => void;
  onAutoSave: (result: ExtractedMemo & { images: StoredImage[]; usedAI: boolean; aiWarning?: string }) => Promise<void>;
  onSample: (text: string) => void;
  draft?: MemoDraft;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
}) {
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const working = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const spotlight = useSpotlight();
  const submitMagnet = useMagnetic();
  const busy = stage !== undefined;

  useEffect(() => () => abortRef.current?.abort(), []);
  const draftParamCount = draft ? draft.groups.reduce((sum, group) => sum + group.params.filter(p => p.value.trim()).length, 0) : 0;
  const draftHeadline = draft
    ? (draft.title.trim() || draft.note.split(/\r?\n/).find(line => line.trim())?.slice(0, 32) || '未命名调色草稿')
    : '';

  function addFiles(incoming: File[]) {
    if (working.current || !incoming.length) return;
    const images = incoming.filter(file => file.type.startsWith('image/'));
    if (images.length + files.length > MAX_MEMO_IMAGES) setError('最多可附上 9 张截图。');
    else setError(images.length ? '' : '请选择图片文件。');
    setFiles(previous => [...previous, ...images].slice(0, MAX_MEMO_IMAGES));
  }

  async function autoArchive() {
    if (working.current || (!text.trim() && !files.length)) return;
    working.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setStage(0);
    try {
      const result = await parseSocialNote(
        text,
        files,
        settings,
        next => { if (!controller.signal.aborted) setStage(next); },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      await onAutoSave(result);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : '自动识别或归档失败，请重试。');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStage(undefined);
        working.current = false;
      }
    }
  }

  function cancelAuto() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStage(undefined);
    working.current = false;
    setError('已取消自动识别，原内容已保留。');
  }

  return <section className="clipper-column print-enter" aria-labelledby="smart-title" onPaste={event => {
    const images = imageFilesFromClipboard(event.clipboardData);
    if (!images.length) return;
    event.stopPropagation();
    if (!event.clipboardData.getData('text/plain')) event.preventDefault();
    addFiles(images);
  }} onDragEnter={event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepth.current++;
    setDragging(true);
  }} onDragOver={event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  }} onDragLeave={() => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (!dragDepth.current) setDragging(false);
  }} onDrop={event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    addFiles([...event.dataTransfer.files]);
  }}>
    {draft && onResumeDraft && (
      <aside className="draft-dogear-card" aria-label="未保存的配方草稿">
        <span className="dogear-corner" aria-hidden="true" />
        <div className="draft-card-body">
          {draft.images[0] ? (
            <img className="draft-thumb" src={resolveImageUrl(draft.images[0].dataUrl)} alt="" />
          ) : (
            <span className="draft-thumb draft-thumb-icon" aria-hidden="true"><FileText size={16} /></span>
          )}
          <div className="draft-meta">
            <span className="draft-kicker mono">DRAFT // 未完草稿续页</span>
            <strong>{draftHeadline}</strong>
            <small>{draft.images.length} 张截图 · {draftParamCount} 项参数{draft.note.trim() ? ' · 含原文' : ''}</small>
          </div>
        </div>
        <div className="draft-actions">
          <button type="button" className="button button-primary draft-resume-btn" onClick={onResumeDraft}>继续上次录入 <ArrowRight size={14} /></button>
          {onDiscardDraft && <button type="button" className="button button-quiet draft-discard-btn" onClick={onDiscardDraft} aria-label="丢弃未完草稿">丢弃</button>}
        </div>
      </aside>
    )}
    <p className="clipper-annotation mixed-type">
      <span className="annotation-kicker mono" lang="en">01 // AUTO CLIP</span>
      <span className="annotation-copy">粘贴小红书链接或文案，自动识图取名并分类归档</span>
      <svg className="annotation-arrow" viewBox="0 0 28 16" aria-hidden="true"><path d="M2 2v8h22m-4-4 5 4-5 4" /></svg>
    </p>
    <div className="recipe-ticket" {...spotlight}>
      <div className="spotlight-blueprint" aria-hidden="true" />
      <div className="ticket-heading">
        <p className="ticket-name" lang="en"><Scissors size={15} /> RECIPE CLIPPER <span aria-hidden="true">//</span></p>
        <h2 id="smart-title">笔记拆解器</h2>
        <span className="sort-stamp mono">QWEN 3.8 AI</span>
      </div>
      <form onSubmit={event => { event.preventDefault(); void autoArchive(); }}>
        <div className={'note-input' + (dragging ? ' is-dragging' : '')}>
          <label className="note-label mono" htmlFor="clipper-note">小红书 / 抖音分享链接或文案</label>
          <textarea id="clipper-note" maxLength={20000} value={text} disabled={busy}
            onChange={event => { setText(event.target.value); setError(''); }}
            placeholder={'直接粘贴小红书分享口令/链接（支持 xhslink.cn）\nAI 将自动抓图识别参数、拟定标题并自动归类'} />
          <div className="note-attachments">
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={event => {
              addFiles(Array.from(event.target.files ?? []));
              event.target.value = '';
            }} />
            <button type="button" className="button attach-button" disabled={busy || files.length >= MAX_MEMO_IMAGES}
              onClick={() => fileInput.current?.click()}><ImagePlus size={15} />添加截图{files.length > 0 && ' · ' + files.length}</button>
            {files.map((file, index) =>
              <button key={index} type="button" className="attachment-chip" title={file.name} disabled={busy}
                aria-label={'移除截图 ' + (index + 1) + ' ' + file.name}
                onClick={() => setFiles(previous => previous.filter((_, item) => item !== index))}><span>{file.name}</span><X size={12} /></button>)}
          </div>
        </div>
        <div className="sample-notes" role="group" aria-label="试试示例笔记">
          <p className="eyebrow">示例笔记</p>
          {samples.map(sample => <button type="button" className="sample-chip" key={sample.label} disabled={busy}
            onClick={() => onSample(sample.text)}><span>{sample.label}</span><ArrowUpRight size={14} /></button>)}
        </div>
        <div className="smart-submit">
          <button type="submit" className="button button-primary clipper-submit magnetic-button" {...submitMagnet} disabled={busy || (!text.trim() && !files.length)}>
            {busy ? <LoaderCircle className="spin" size={17} /> : <Scissors size={17} />}
            {busy ? (stages[stage] ?? '正在自动识别…') : '一键 AI 识别并自动归档'}
            {!busy && <ArrowRight size={18} />}
          </button>
          <div className="clipper-sub-actions">
            {busy ? (
              <button type="button" className="button button-quiet clipper-secondary-btn" onClick={cancelAuto}>取消识别</button>
            ) : (
              <button type="button" className="button button-quiet clipper-secondary-btn" disabled={!text.trim() && !files.length} onClick={onOpen}>打开工作台手动精修</button>
            )}
          </div>
          {busy && <ol className="parse-stages" aria-label="自动解析进度">
            {stages.map((label, index) => <li key={label} aria-current={stage === index ? 'step' : undefined}
              data-done={stage > index ? '' : undefined}><i>{stage > index && <Check size={10} />}</i><span>{label}</span></li>)}
          </ol>}
        </div>
        <p className="parse-error" role="status">{error}</p>
      </form>
    </div>
  </section>;
}
