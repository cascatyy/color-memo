import { Check, FileText, ImagePlus, LoaderCircle, Scissors, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { parseNoteLocally, parseSocialNote } from '../services/socialNoteParser';
import { MAX_MEMO_IMAGES, SOURCE_APP_META, STYLE_CATEGORY_META, type AISettings, type ExtractedMemo, type MemoDraft, type StoredImage } from '../types/memo';
import { primeSfx } from '../utils/darkroomAudio';
import { useMagnetic } from '../utils/magnetic';
import { useSpotlight } from '../utils/pointerPosition';
import { imageFilesFromClipboard, resolveImageUrl } from '../utils/webPlatform';

const stages = [
  '读取笔记与截图',
  '提取调色参数',
  '匹配风格分类',
  '写入配方库',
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

  function promptEmpty() {
    setSaved(false);
    setError('请先粘贴调色链接或文案，或按 Ctrl+V 粘贴 / 点击添加参数截图。');
  }

  return {
    text, files, busy, committing, activeStep, error, saved, radar, hasText, addFiles, autoArchive, cancelAuto, promptEmpty,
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
    <span>实时侦测</span>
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

export function SmartNoteBento({ clipper, visionReady, onOpen, draft, onResumeDraft, onDiscardDraft }: {
  clipper: Clipper;
  visionReady?: boolean;
  onOpen: () => void;
  draft?: MemoDraft;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
}) {
  const { text, files, busy, committing, activeStep, hasText, error, addFiles, autoArchive, cancelAuto, promptEmpty } = clipper;
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const spotlight = useSpotlight();
  const submitMagnet = useMagnetic();
  const draftParamCount = draft?.groups.reduce((sum, group) => sum + group.params.filter(p => p.value.trim()).length, 0) ?? 0;

  return <section id="clipper" className="clipper-column print-enter" aria-labelledby="smart-title" onPaste={event => {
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
            <img className="draft-thumb" src={resolveImageUrl(draft.images[0].dataUrl)} alt="" width={44} height={44} loading="lazy" decoding="async" />
          ) : (
            <span className="draft-thumb draft-thumb-icon" aria-hidden="true"><FileText size={16} /></span>
          )}
          <div className="draft-meta">
            <span className="draft-kicker">未完草稿</span>
            <strong>{draftTitle(draft)}</strong>
            <small>{draft.images.length} 张截图 / {draftParamCount} 项参数{draft.note.trim() ? ' / 含原文' : ''}</small>
          </div>
        </div>
        <div className="draft-actions">
          <button type="button" disabled={busy} className="button button-primary draft-resume-btn" onClick={onResumeDraft}>继续上次录入</button>
          <button type="button" disabled={busy} className="button button-quiet draft-discard-btn" onClick={onDiscardDraft} aria-label="丢弃未完草稿">丢弃</button>
        </div>
      </aside>
    )}
    <div className="recipe-ticket" {...spotlight}>
      <div className="spotlight-blueprint" aria-hidden="true" />
      <div className="ticket-heading">
        <h2 id="smart-title">笔记拆解器</h2>
        <span className="sort-stamp">{visionReady ? '自动识图' : '本地解析'}</span>
        <p className="ticket-lead">粘贴小红书或抖音的调色链接、文案，或拖入参数截图，直接提取并归档。</p>
      </div>
      <form onSubmit={event => {
        event.preventDefault();
        if (!hasText && !files.length) {
          promptEmpty();
          textareaRef.current?.focus();
          return;
        }
        void autoArchive();
      }}>
        <div className={'note-input' + (dragging ? ' is-dragging' : '')}>
          <label className="note-label" htmlFor="clipper-note">分享链接或调色文案</label>
          <textarea ref={textareaRef} id="clipper-note" maxLength={20000} value={text} disabled={busy}
            aria-describedby={error ? 'clipper-error' : undefined}
            onChange={event => clipper.setText(event.target.value)}
            placeholder={'粘贴小红书 / 抖音口令、xhslink.cn 链接或参数文本\n也可直接按 Ctrl+V 粘贴截图'} />
          <div className="note-attachments">
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={event => {
              addFiles(Array.from(event.target.files ?? []));
              event.target.value = '';
            }} />
            <button type="button" className="button attach-button" disabled={busy || files.length >= MAX_MEMO_IMAGES}
              onClick={() => fileInput.current?.click()}><ImagePlus size={15} />添加截图{files.length > 0 && ` (${files.length})`}</button>
            {files.map((file, index) =>
              <button key={index} type="button" className="attachment-chip" title={file.name} disabled={busy}
                aria-label={'移除截图 ' + (index + 1) + ' ' + file.name}
                onClick={() => clipper.removeFile(index)}><span>{file.name}</span><X size={12} /></button>)}
          </div>
        </div>
        {(hasText || files.length > 0) && <Radar clipper={clipper} />}
        <div className="smart-submit">
          <button type="submit" className="button button-primary clipper-submit magnetic-button" {...submitMagnet} disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={17} /> : <Scissors size={17} />}
            <span>{clipper.status ?? '识别并归档'}</span>
          </button>
          {!committing && <div className="clipper-sub-actions">
            {busy ? (
              <button type="button" className="button button-quiet clipper-secondary-btn" onClick={cancelAuto}>取消识别</button>
            ) : (
              <button type="button" className="button button-quiet clipper-secondary-btn" onClick={onOpen}>在工作台编辑</button>
            )}
          </div>}
          {activeStep !== undefined && <ol className="parse-stages" aria-label="自动解析进度">
            {stages.map((label, index) => <li key={label} aria-current={activeStep === index ? 'step' : undefined}
              data-done={activeStep > index ? '' : undefined}><i>{activeStep > index && <Check size={10} />}</i><span>{label}</span></li>)}
          </ol>}
        </div>
        <p id="clipper-error" className="parse-error" role="status">{error}</p>
        {clipper.saved && <p className="clipper-saved" role="status">已归档，可在下方配方库查看。</p>}
      </form>
    </div>
  </section>;
}
