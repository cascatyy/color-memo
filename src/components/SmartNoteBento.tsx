import { ArrowRight, ArrowUpRight, Check, FileText, ImagePlus, LoaderCircle, Scissors, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { parseNoteLocally, parseSocialNote } from '../services/socialNoteParser';
import { MAX_MEMO_IMAGES, SOURCE_APP_META, STYLE_CATEGORY_META, type AISettings, type ExtractedMemo, type MemoDraft, type StoredImage } from '../types/memo';
import { primeSfx } from '../utils/darkroomAudio';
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

export function useClipper({ text, files, settings, onText, onFiles: setFiles, onAutoSave }: {
  text: string;
  files: File[];
  settings: AISettings;
  onText: (text: string) => void;
  onFiles: Dispatch<SetStateAction<File[]>>;
  onAutoSave: (result: ExtractedMemo & { images: StoredImage[]; usedAI: boolean; aiWarning?: string }) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [stage, setStage] = useState<number | 'committing'>();
  const archiveJob = useRef<{ controller: AbortController; committing: boolean } | null>(null);
  const [debouncedText, setDebouncedText] = useState(text);
  const busy = stage !== undefined;
  const committing = stage === 'committing';
  const activeStep = committing ? stages.length - 1 : stage;
  const hasText = Boolean(text.trim());

  useEffect(() => () => {
    const job = archiveJob.current;
    archiveJob.current = null;
    if (job && !job.committing) job.controller.abort();
  }, []);

  useEffect(() => {
    if (!text.trim()) {
      setDebouncedText('');
      return;
    }
    const timer = window.setTimeout(() => setDebouncedText(text), 120);
    return () => clearTimeout(timer);
  }, [text]);

  const radar = useMemo(() => {
    const trimmed = debouncedText.trim();
    if (!trimmed) return undefined;
    const detected = parseNoteLocally(trimmed);
    const count = detected.groups.reduce((sum, group) => sum + group.params.length, 0);
    return { detected, count };
  }, [debouncedText]);

  function addFiles(incoming: File[]) {
    if (archiveJob.current || !incoming.length) return;
    setSaved(false);
    const images = incoming.filter(file => file.type.startsWith('image/'));
    if (images.length + files.length > MAX_MEMO_IMAGES) setError('最多可附上 9 张截图。');
    else setError(images.length ? '' : '请选择图片文件。');
    setFiles(previous => [...previous, ...images].slice(0, MAX_MEMO_IMAGES));
  }

  async function autoArchive() {
    if (archiveJob.current || (!hasText && !files.length)) return;
    primeSfx();
    const controller = new AbortController();
    const job = { controller, committing: false };
    archiveJob.current = job;
    setSaved(false);
    setError('');
    setStage(0);
    try {
      const result = await parseSocialNote(
        text,
        files,
        settings,
        next => { if (archiveJob.current === job) setStage(next); },
        controller.signal,
      );
      if (archiveJob.current !== job) return;
      job.committing = true;
      setStage('committing');
      await onAutoSave(result);
      if (archiveJob.current === job) setSaved(true);
    } catch (failure) {
      if (archiveJob.current === job) {
        setError(failure instanceof Error ? failure.message : '自动识别或归档失败，请重试。');
      }
    } finally {
      if (archiveJob.current === job) {
        archiveJob.current = null;
        setStage(undefined);
      }
    }
  }

  function cancelAuto() {
    const job = archiveJob.current;
    if (!job || job.committing) return;
    archiveJob.current = null;
    job.controller.abort();
    setStage(undefined);
    setError('已取消自动识别，原内容已保留。');
  }

  return {
    text, files, busy, committing, activeStep, error, saved, radar, hasText, addFiles, autoArchive, cancelAuto,
    status: committing ? '正在写入归档…' : stage === undefined ? undefined : stages[stage],
    setText(value: string) { setError(''); setSaved(false); onText(value); },
    removeFile(index: number) { setFiles(previous => previous.filter((_, item) => item !== index)); },
  };
}

type Clipper = ReturnType<typeof useClipper>;

function draftTitle(draft: MemoDraft) {
  return draft.title.trim() || draft.note.split(/\r?\n/).find(line => line.trim())?.slice(0, 32) || '未命名调色草稿';
}

function Radar({ clipper }: { clipper: Clipper }) {
  const { radar, busy, hasText } = clipper;
  return <div className="clipper-radar" role="status">
    <span>RADAR // 实时侦测</span>
    <span className="clipper-radar-badges">
      {!hasText && <span className="clipper-radar-tag">{clipper.files.length ? `${clipper.files.length} 张截图` : '待输入'}</span>}
      {hasText && !busy && radar && <>
        <span className="clipper-radar-tag">{radar.count} 项参数</span>
        {radar.detected.sourceUrl && <span className="clipper-radar-tag">已捕获链接</span>}
        {radar.detected.sourceApp !== 'other' && <span className="clipper-radar-tag">{SOURCE_APP_META[radar.detected.sourceApp].label}</span>}
        <span className="clipper-radar-tag">{STYLE_CATEGORY_META[radar.detected.category].label}</span>
      </>}
    </span>
  </div>;
}

export function QuickClipBar({ clipper, draft, onResumeDraft, onOpen }: {
  clipper: Clipper;
  draft?: MemoDraft;
  onResumeDraft: () => void;
  onOpen: () => void;
}) {
  return <section id="clipper" className="quick-clip-bar" aria-labelledby="quick-clip-title">
    <form onSubmit={event => { event.preventDefault(); void clipper.autoArchive(); }}>
      <label id="quick-clip-title" className="quick-clip-brand" htmlFor="quick-clip-note">
        <Scissors size={21} aria-hidden="true" /><span><small className="mono">QUICK CLIP</small><strong>剪报暗匣</strong></span>
      </label>
      <textarea id="quick-clip-note" rows={1} value={clipper.text} maxLength={20000} disabled={clipper.busy}
        placeholder="粘贴小红书 / 抖音链接或配方正文（Enter 归档，Shift+Enter 换行）" onChange={event => clipper.setText(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || (event.shiftKey && !event.ctrlKey && !event.metaKey)) return;
          event.preventDefault();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (!clipper.busy && (clipper.hasText || clipper.files.length)) event.currentTarget.form?.requestSubmit();
        }} />
      <div className="quick-clip-actions">
        <button type="submit" className="button button-primary" disabled={clipper.busy || (!clipper.hasText && !clipper.files.length)}>
          {clipper.busy && <LoaderCircle size={14} className="spin" />}一键 AI 归档
        </button>
        <button type="button" className="button button-quiet ink-invert" onClick={onOpen}>打开完整剪报暗匣 <Scissors size={14} /></button>
      </div>
      <div className="quick-clip-feedback">
        <Radar clipper={clipper} />
        <span className={clipper.error ? 'parse-error' : 'quick-clip-status'} role="status">{clipper.error || clipper.status || (clipper.saved ? '已归档' : '')}</span>
        {clipper.busy && !clipper.committing && <button type="button" className="button button-quiet" onClick={clipper.cancelAuto}>取消识别</button>}
      </div>
    </form>
    {draft && <button className="quick-draft-strip" type="button" onClick={onResumeDraft} disabled={clipper.busy}>
      <span className="dogear-corner" aria-hidden="true" /><FileText size={15} /><span>{draftTitle(draft)}</span><b>续写草稿 <ArrowRight size={13} /></b>
    </button>}
  </section>;
}

export function SmartNoteBento({ clipper, onOpen, onSample, draft, onResumeDraft, onDiscardDraft }: {
  clipper: Clipper;
  onOpen: () => void;
  onSample: (text: string) => void;
  draft?: MemoDraft;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
}) {
  const { text, files, busy, committing, activeStep, hasText, error, addFiles, autoArchive, cancelAuto } = clipper;
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const spotlight = useSpotlight();
  const submitMagnet = useMagnetic();
  const draftParamCount = draft?.groups.reduce((sum, group) => sum + group.params.filter(p => p.value.trim()).length, 0) ?? 0;

  return <section className="clipper-column" aria-labelledby="smart-title" onPaste={event => {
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
    event.stopPropagation();
    dragDepth.current = 0;
    setDragging(false);
    addFiles([...event.dataTransfer.files]);
  }}>
    {draft && (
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
            <strong>{draftTitle(draft)}</strong>
            <small>{draft.images.length} 张截图 · {draftParamCount} 项参数{draft.note.trim() ? ' · 含原文' : ''}</small>
          </div>
        </div>
        <div className="draft-actions">
          <button type="button" disabled={busy} className="button button-primary draft-resume-btn" onClick={onResumeDraft}>继续上次录入 <ArrowRight size={14} /></button>
          <button type="button" disabled={busy} className="button button-quiet draft-discard-btn" onClick={onDiscardDraft} aria-label="丢弃未完草稿">丢弃</button>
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
            onChange={event => clipper.setText(event.target.value)}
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
                onClick={() => clipper.removeFile(index)}><span>{file.name}</span><X size={12} /></button>)}
          </div>
        </div>
        <Radar clipper={clipper} />
        <div className="sample-notes" role="group" aria-label="试试示例笔记">
          <p className="eyebrow">示例笔记</p>
          {samples.map(sample => <button type="button" className="sample-chip" key={sample.label} disabled={busy}
            onClick={() => onSample(sample.text)}><span>{sample.label}</span><ArrowUpRight size={14} /></button>)}
        </div>
        <div className="smart-submit">
          <button type="submit" className="button button-primary clipper-submit magnetic-button" {...submitMagnet} disabled={busy || (!hasText && !files.length)}>
            {busy ? <LoaderCircle className="spin" size={17} /> : <Scissors size={17} />}
            {clipper.status ?? '一键 AI 识别并自动归档'}
            {!busy && <ArrowRight size={18} />}
          </button>
          {!committing && <div className="clipper-sub-actions">
            {busy ? (
              <button type="button" className="button button-quiet clipper-secondary-btn" onClick={cancelAuto}>取消识别</button>
            ) : (
              <button type="button" className="button button-quiet clipper-secondary-btn" disabled={!hasText && !files.length} onClick={onOpen}>打开工作台手动精修</button>
            )}
          </div>}
          {activeStep !== undefined && <ol className="parse-stages" aria-label="自动解析进度">
            {stages.map((label, index) => <li key={label} aria-current={activeStep === index ? 'step' : undefined}
              data-done={activeStep > index ? '' : undefined}><i>{activeStep > index && <Check size={10} />}</i><span>{label}</span></li>)}
          </ol>}
        </div>
        <p className="parse-error" role="status">{error}</p>
        {clipper.saved && <p className="quick-clip-status" role="status">已归档，可在配方库查看。</p>}
      </form>
    </div>
  </section>;
}
