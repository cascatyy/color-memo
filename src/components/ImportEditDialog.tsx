import { Aperture, ImagePlus, Images, LoaderCircle, Plus, ScanText, Trash2, Upload, X, ZoomIn } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { SEED_MEMOS } from '../data/seedMemos';
import { extractParamsFromImages, extractParamsFromSocialNote, isBuiltinSettings, isVisionReady } from '../services/aiVision';
import { clearActiveDraft, saveActiveDraft } from '../services/db';
import { extractParamsViaLocalOcr, type LocalOcrProgress } from '../services/localOcr';
import { createPaletteCover, parseNoteLocally, readLinkedNote } from '../services/socialNoteParser';
import { MAX_MEMO_IMAGES, SOURCE_APP_META, STYLE_CATEGORY_META, inferStyleCategory, isSourceApp, isStyleCategory, type AISettings, type ColorMemo, type ColorParamGroup, type ExtractedMemo, type MemoDraft, type SourceApp, type StoredImage, type StyleCategory } from '../types/memo';
import { compressImageFile, resolveImageUrl } from '../utils/webPlatform';
import { DialogShell } from './DialogShell';
import { primeSfx } from '../utils/darkroomAudio';
import { ImageLightbox } from './ImageLightbox';
import { ParamBadge } from './ParamBadge';

interface ImportEditDialogProps {
  initialText?: string;
  isSampleInit?: boolean;
  draft?: MemoDraft;
  memo?: ColorMemo;
  pastedFiles: File[];
  consumePastedFiles: (count: number) => void;
  settings: AISettings;
  onDraftChange?: (draft: MemoDraft | undefined) => void;
  onClose: () => void;
  onSave: (memo: ColorMemo) => Promise<void>;
}

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const splitTags = (text: string) => text.split(/[,，、\n]+/).map(tag => tag.trim().replace(/^#+/, '').trim()).filter(Boolean);
const normParamKey = (key: string) => key.trim().toLowerCase();

export function ImportEditDialog({ initialText = '', isSampleInit = false, draft, memo, pastedFiles, consumePastedFiles, settings, onDraftChange, onClose, onSave }: ImportEditDialogProps) {
  const [initial] = useState(() => !memo && !draft && initialText.trim() ? parseNoteLocally(initialText) : undefined);
  const [memoId] = useState(() => memo?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(memo?.title ?? draft?.title ?? initial?.title ?? '');
  const [sourceApp, setSourceApp] = useState<SourceApp>(memo?.sourceApp ?? draft?.sourceApp ?? initial?.sourceApp ?? 'other');
  const [category, setCategory] = useState<StyleCategory | 'auto'>(memo?.category ?? draft?.category ?? initial?.category ?? 'auto');
  const [tags, setTags] = useState(memo?.tags ?? draft?.tags ?? initial?.tags ?? []);
  const [tagText, setTagText] = useState('');
  const [note, setNote] = useState(memo?.note ?? draft?.note ?? initialText);
  const [groups, setGroups] = useState<ColorParamGroup[]>(memo?.groups ?? draft?.groups ?? initial?.groups ?? []);
  const [images, setImages] = useState<StoredImage[]>(memo?.images ?? draft?.images ?? []);
  const [coverId, setCoverId] = useState(memo?.coverImageId ?? draft?.coverId ?? draft?.images[0]?.id ?? '');
  const [previewId, setPreviewId] = useState(memo?.coverImageId ?? draft?.coverId ?? draft?.images[0]?.id ?? '');
  const [lightbox, setLightbox] = useState(false);
  const [working, setWorking] = useState<'ocr' | 'ai' | 'link' | 'save' | null>(null);
  const [ocrProgress, setOcrProgress] = useState<LocalOcrProgress>();
  const [ocrRawText, setOcrRawText] = useState('');
  const [processing, setProcessing] = useState(0);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [sourceUrl, setSourceUrl] = useState(memo?.sourceUrl ?? draft?.sourceUrl ?? initial?.sourceUrl ?? '');
  const [linkEdited, setLinkEdited] = useState(Boolean(draft?.sourceUrl));
  const [sample, setSample] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [candidate, setCandidate] = useState<ExtractedMemo>();
  const allowExit = useRef(false);
  const draftCleared = useRef(false);
  const snapshot = JSON.stringify([title, sourceApp, category, tags, tagText, note, groups, images.map(i => i.id), coverId, sourceUrl]);
  const original = useRef(snapshot);
  const formId = useId();

  useEffect(() => {
    if (memo || draftCleared.current) return;
    if (isSampleInit && snapshot === original.current) return;
    const hasContent = Boolean(
      title.trim() || note.trim() || sourceUrl.trim() || tags.length || tagText.trim() ||
      images.length || groups.some(g => g.params.some(p => p.key.trim() || p.value.trim())),
    );
    if (!hasContent) return;
    const timer = setTimeout(() => {
      if (draftCleared.current) return;
      void saveActiveDraft({
        title,
        sourceApp,
        category,
        sourceUrl,
        tags: [...new Set([...tags, ...splitTags(tagText)])],
        note,
        coverId,
        images,
        groups,
        updatedAt: new Date().toISOString(),
      }).then(saved => {
        if (!draftCleared.current) onDraftChange?.(saved);
      }).catch(() => {});
    }, 380);
    return () => clearTimeout(timer);
  }, [memo, isSampleInit, snapshot, title, sourceApp, category, sourceUrl, tags, tagText, note, coverId, images, groups, onDraftChange]);
  function allowDismiss() {
    if (allowExit.current) return true;
    if (working === 'save') return false;
    if (snapshot === original.current && !processing && !working && !candidate) return true;
    setDiscard(true);
    return false;
  }
  const uploadRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const request = useRef<AbortController | null>(null);
  const currentImages = useRef(images);
  const reserved = useRef(images.length);
  const queue = useRef(Promise.resolve());
  const pasteHandled = useRef<File[] | null>(null);
  const previewIndex = Math.max(0, images.findIndex(image => image.id === previewId));
  const preview = images[previewIndex];

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);

  function updateImages(next: StoredImage[]) {
    currentImages.current = next;
    setImages(next);
    const contains = (id: string) => next.some(image => image.id === id);
    setCoverId(id => contains(id) ? id : next[0]?.id ?? '');
    setPreviewId(id => contains(id) ? id : next[0]?.id ?? '');
  }

  function appendFiles(files: File[]) {
    const imageFiles = files.filter(file => file.type.startsWith('image/') || (!file.type && /\.(?:jpg|jpeg|png|gif|webp|avif|bmp|heic)$/i.test(file.name)));
    const selected = imageFiles.slice(0, MAX_MEMO_IMAGES - reserved.current);
    if (!selected.length) {
      setStatus({ text: imageFiles.length ? '最多可添加 9 张图片。' : '请选择可读取的图片文件。', error: true });
      return;
    }

    reserved.current += selected.length;
    setProcessing(count => count + selected.length);
    setStatus(undefined);
    queue.current = queue.current.then(async () => {
      if (!mounted.current) return;
      const results = await Promise.allSettled(selected.map(file => compressImageFile(file)));
      if (!mounted.current) return;
      const additions = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      const failures = selected.filter((_, index) => results[index].status === 'rejected');
      const failed = failures.length;
      reserved.current -= failed;
      setProcessing(count => count - selected.length);
      if (additions.length) updateImages([...currentImages.current, ...additions]);
      if (failed || selected.length < imageFiles.length) {
        const parts = [failed ? '无法读取 ' + failures.map(file => file.name).join('、') + '。' : '', selected.length < imageFiles.length ? '已达到 9 张图片上限。' : ''];
        setStatus({ text: parts.join(''), error: true });
      }
    });
  }

  useEffect(() => {
    if (!pastedFiles.length || pasteHandled.current === pastedFiles) return;
    pasteHandled.current = pastedFiles;
    appendFiles(pastedFiles);
    consumePastedFiles(pastedFiles.length);
  }, [pastedFiles, consumePastedFiles]);

  function removeImage(id: string) {
    const next = currentImages.current.filter(image => image.id !== id);
    reserved.current -= currentImages.current.length - next.length;
    updateImages(next);
  }

  async function extract() {
    const abort = new AbortController();
    request.current = abort;
    setWorking('ai');
    setStatus(undefined);
    try {
      const result = await extractParamsFromImages(currentImages.current, settings, abort.signal);
      if (!mounted.current || abort.signal.aborted) return;
      setOcrRawText('');
      setCandidate(result);
      setStatus({ text: result.groups.some(g => g.params.length) ? '云端识别完成，请核对候选值。' : '未找到可用参数，仍可保存原图。' });
    } catch (error) {
      if (mounted.current && !abort.signal.aborted) setStatus({ text: errorText(error, '识别失败，请重试。'), error: true });
    } finally {
      if (mounted.current && request.current === abort) setWorking(null);
    }
  }

  async function runLocalOcr() {
    const abort = new AbortController();
    request.current = abort;
    setWorking('ocr');
    setOcrProgress({ phase: 'engine', message: '正在启动本机识图…', percent: 4 });
    setStatus(undefined);
    try {
      const result = await extractParamsViaLocalOcr(currentImages.current, {
        signal: abort.signal,
        onProgress: progress => { if (mounted.current && !abort.signal.aborted) setOcrProgress(progress); },
      });
      if (!mounted.current || abort.signal.aborted) return;
      const paramCount = result.extracted.groups.reduce((sum, g) => sum + g.params.length, 0);
      setOcrRawText(result.rawText);
      setCandidate(result.extracted);
      const failedHint = result.failedImages.length ? `（跳过损坏图片：${result.failedImages.join('、')}）` : '';
      if (paramCount > 0) {
        const cacheHint = result.fromOfflineCache ? '（本机离线字库）' : '（字库已缓存，断网可复用）';
        setStatus({ text: `本机识出 ${paramCount} 项候选参数${cacheHint}${failedHint}，请重点核对负号与小数位后采用。`, error: result.failedImages.length > 0 });
      } else if (result.rawText.trim()) {
        setStatus({ text: `截图中未检出调色数值参数${failedHint}，可在右侧将识出文字填入笔记或直接保存原图。`, error: result.failedImages.length > 0 });
      } else {
        setStatus({ text: `截图中未识别到调色参数文字（如纯成片）${failedHint}，可直接保存原图或手动录入。`, error: result.failedImages.length > 0 });
      }
    } catch (error) {
      if (mounted.current && !abort.signal.aborted) {
        setStatus({ text: errorText(error, '本机识别失败，请重试或手动输入。'), error: true });
      }
    } finally {
      if (mounted.current && request.current === abort) {
        setWorking(null);
        setOcrProgress(undefined);
      }
    }
  }

  function cancelRecognition() {
    request.current?.abort();
    setWorking(null);
    setOcrProgress(undefined);
    setStatus({ text: '已取消识别，当前截图与草稿均已保留。' });
  }

  function loadOcrDemoScreenshot() {
    if (busy || reserved.current >= MAX_MEMO_IMAGES) return;
    const canvas = document.createElement('canvas');
    const width = (canvas.width = 780);
    const height = (canvas.height = 540);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#16181d';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#2d3139';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, width - 40, height - 40);
    ctx.fillStyle = '#f59e0b';
    ctx.font = '700 25px "Noto Sans SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('富士海风胶片暗调', 46, 68);
    ctx.fillStyle = '#f3f4f6';
    ctx.font = '500 21px "Noto Sans SC", "Microsoft YaHei", sans-serif';
    const rows = [
      '胶片模拟: Classic Neg.',
      '动态范围: DR400',
      '白平衡偏移: R+2 B-4',
      '曝光 -0.35 EV',
      '高光 -28',
      '阴影 +24',
      '色温 -12',
    ];
    rows.forEach((row, index) => ctx.fillText(row, 48, 126 + index * 52));
    const demoImage: StoredImage = {
      id: crypto.randomUUID(),
      dataUrl: canvas.toDataURL('image/png'),
      name: '示例教程截图-富士暗调.png',
      width,
      height,
    };
    reserved.current += 1;
    updateImages([...currentImages.current, demoImage]);
    setStatus({ text: '已载入暗色界面示例截图，点击「本机识别截图文字」即可体验离线提取。' });
  }

  async function readLink() {
    const abort = new AbortController();
    request.current = abort;
    setWorking('link');
    setStatus({ text: '正在抓取原笔记图文，并由 AI 识别参数…' });
    try {
      const result = await readLinkedNote(sourceUrl.trim(), abort.signal);
      if (!mounted.current || abort.signal.aborted) return;
      if (result.files.length) appendFiles(result.files);
      let finalCandidate: ExtractedMemo = result;
      if (isVisionReady(settings) && (result.files.length > 0 || !result.groups.length)) {
        try {
          const compressed = (await Promise.allSettled(
            result.files.slice(0, MAX_MEMO_IMAGES).map(file => compressImageFile(file, 1280, 0.85)),
          )).flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
          if (!abort.signal.aborted && (compressed.length > 0 || result.note.trim())) {
            const ai = await extractParamsFromSocialNote(result.note, compressed, settings, abort.signal);
            if (!abort.signal.aborted) {
              finalCandidate = {
                ...result,
                ...ai,
                groups: ai.groups.length ? ai.groups : result.groups,
                sourceUrl: result.sourceUrl,
                note: ai.note || result.note,
              };
            }
          }
        } catch {
          // Keep local text parse fallback when AI fails.
        }
      }
      if (!mounted.current || abort.signal.aborted) return;
      setCandidate(finalCandidate);
      const count = finalCandidate.groups.reduce((sum, group) => sum + group.params.length, 0);
      setStatus({ text: count > 0 ? `已读取原笔记并识别出 ${count} 项候选参数，请核对后补入。` : '已读取原笔记图文，可以核对并补入空白项。' });
    } catch (error) {
      if (mounted.current && !abort.signal.aborted) setStatus({ text: errorText(error, '读取失败，可以粘贴原文。'), error: true });
    } finally {
      if (mounted.current && request.current === abort) setWorking(null);
    }
  }

  function readText() {
    const result = parseNoteLocally(note);
    setCandidate(result);
    setStatus({ text: result.groups.length ? '请核对候选值后采用。' : '未找到可用参数，原文可以直接保存。' });
  }

  function adopt(group: ColorParamGroup, param: ColorParamGroup['params'][number]) {
    const targetKey = normParamKey(param.key);
    setGroups(previous => {
      const existing = previous.find(g => g.params.some(p => normParamKey(p.key) === targetKey));
      if (existing) return previous.map(g => g !== existing ? g : { ...g, params: g.params.map(p => normParamKey(p.key) === targetKey ? { ...p, value: param.value, hint: param.hint ?? p.hint } : p) });
      const target = previous.find(g => g.groupName.trim().toLowerCase() === group.groupName.trim().toLowerCase());
      return target ? previous.map(g => g === target ? { ...g, params: [...g.params, param] } : g)
        : [...previous, { ...group, params: [param] }];
    });
    setCandidate(previous => previous && { ...previous, groups: previous.groups.map(g => ({ ...g, params: g.params.filter(p => p.id !== param.id && normParamKey(p.key) !== targetKey) })).filter(g => g.params.length) });
  }

  function fillTemplate() {
    setGroups(previous => {
      const next = [...previous];
      for (const [groupName, ...keys] of SOURCE_APP_META[sourceApp].templates) {
        const index = next.findIndex(group => group.groupName.trim() === groupName);
        const group = next[index] ?? { id: crypto.randomUUID(), groupName, params: [] };
        const newParams = keys.filter(key => !group.params.some(param => param.key.trim() === key))
          .map(key => ({ id: crypto.randomUUID(), key, value: '' }));
        const filled = { ...group, params: [...group.params, ...newParams] };
        if (index === -1) next.push(filled);
        else next[index] = filled;
      }
      return next;
    });
    setStatus({ text: '已填入常用参数名。保存时仅保留有数值的参数。' });
  }

  function updateGroup(id: string, update: (group: ColorParamGroup) => ColorParamGroup) {
    setGroups(previous => previous.map(group => group.id === id ? update(group) : group));
  }

  function addTag() {
    setTags(previous => [...new Set([...previous, ...splitTags(tagText)])]);
    setTagText('');
  }

  async function submit(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault();
    if (working || reserved.current !== currentImages.current.length) return;
    const cleaned = groups.map(group => ({ ...group, groupName: group.groupName.trim(),
      params: group.params.filter(param => param.value.trim())
        .map(param => ({ ...param, key: param.key.trim(), value: param.value.trim() })),
    })).filter(group => group.params.length);
    if (!images.some(image => image.kind !== 'palette') && !note.trim() && !cleaned.length) {
      setStatus({ text: '先添加一张截图、一段笔记或一项参数。', error: true });
      return;
    }
    const link = sourceUrl.trim() || (!linkEdited ? parseNoteLocally(note).sourceUrl : undefined);
    if (link && (!URL.canParse(link) || !['http:', 'https:'].includes(new URL(link).protocol))) {
      setStatus({text: '原笔记链接需要以 http 或 https 开头。', error: true}); return;
    }
    if (cleaned.some(group => !group.groupName || group.params.some(param => !param.key))) {
      setStatus({ text: '请填写有数值的参数名称和分组名称。', error: true });
      return;
    }

    primeSfx();
    setWorking('save');
    const now = new Date().toISOString();
    try {
      const fallbackTitle = (images.length ? '截图配方' : '调色配方') + ' · ' + new Intl.DateTimeFormat('zh-CN', {month: 'long', day: 'numeric'}).format(new Date());
      const metadata = { title: title.trim() || fallbackTitle, sourceApp, tags: [...new Set([...tags, ...splitTags(tagText)])], note: note.trim() };
      const style = category === 'auto' ? inferStyleCategory(metadata) : category;
      const palette = memo && memo.category !== style && images.some(image => image.kind === 'palette') ? createPaletteCover(style) : undefined;
      const finalImages = palette ? images.map(image => image.kind === 'palette' ? { ...palette, id: image.id } : image) : [...images];
      if (!finalImages.length) {
        const cover = createPaletteCover(style);
        if (cover) finalImages.push(cover);
      }
      await onSave({
        id: memoId, frameCode: memo?.frameCode ?? '',
        ...metadata, category: style, sourceUrl: link,
        coverImageId: coverId || finalImages[0]?.id || '', images: finalImages,
        groups: cleaned,
        favorite: memo?.favorite ?? false, createdAt: memo?.createdAt ?? now, updatedAt: now,
      });
      if (!memo) {
        draftCleared.current = true;
        await clearActiveDraft().catch(() => {});
        onDraftChange?.(undefined);
      }
      allowExit.current = true;
      close();
    } catch (error) {
      setStatus({ text: errorText(error, '保存失败，请重试。'), error: true });
      setWorking(null);
    }
  }

  const busy = working !== null;
  return (
    <DialogShell title={memo ? '编辑配方' : '新建配方'} className="edit-dialog" dismiss="closerequest" onClose={onClose} allowDismiss={allowDismiss}>
      {close => <>
        <div className="dialog-scroll workbench-layout">
          <div className="workbench-images">
            <div className="section-heading"><h2><Images size={17} />教程截图</h2><span className="mono muted">{images.length} / {MAX_MEMO_IMAGES}</span></div>
            <input ref={uploadRef} type="file" accept="image/*" multiple hidden onChange={event => {
              if (event.target.files?.length) appendFiles([...event.target.files]);
              event.target.value = '';
            }} />
            {preview && <>
              <button type="button" className="workbench-preview" aria-label="放大预览" onClick={() => setLightbox(true)}><img src={resolveImageUrl(preview.dataUrl)} alt={preview.name} /><span className="zoom-badge"><ZoomIn size={16} />放大预览</span></button>
              <div className="preview-tools"><span title={preview.name}>{preview.name}</span><button type="button" className="button button-quiet" disabled={busy || coverId === preview.id} onClick={() => setCoverId(preview.id)}>{coverId === preview.id ? '当前封面' : '设为封面'}</button></div>
              <div className="thumbnail-strip" aria-label="已添加的截图">
                {images.map((image, index) => <div className="thumbnail-item" key={image.id}>
                  <button type="button" className="thumbnail" aria-label={`预览第 ${index + 1} 张${image.id === coverId ? '（封面）' : ''}`} aria-pressed={image.id === preview?.id} onClick={() => setPreviewId(image.id)}><img src={resolveImageUrl(image.dataUrl)} alt="" /></button>
                  <button type="button" className="thumbnail-remove" aria-label={`移除第 ${index + 1} 张图片`} disabled={busy} onClick={() => removeImage(image.id)}><X size={12} /></button>
                </div>)}
              </div>
            </>}
            <UploadZone uploadRef={uploadRef} appendFiles={appendFiles} compact={Boolean(preview)} disabled={busy || images.length + processing >= MAX_MEMO_IMAGES} processing={processing} />
            <div className="local-ocr-panel">
              <div className="local-ocr-actions">
                <button
                  type="button"
                  className="button button-primary local-ocr-btn"
                  disabled={busy || !!processing || !images.some(img => img.kind !== 'palette') || !isVisionReady(settings)}
                  onClick={() => void extract()}
                >
                  {working === 'ai' ? <LoaderCircle className="spin" size={16} /> : <Aperture size={16} />}
                  {working === 'ai' ? '千问 AI 识图中…' : isBuiltinSettings(settings) ? 'AI 识图（千问 3.8）' : 'AI 识图提取'}
                </button>
                <button
                  type="button"
                  className="button button-quiet"
                  disabled={busy || !!processing || !images.some(img => img.kind !== 'palette')}
                  onClick={() => void runLocalOcr()}
                >
                  {working === 'ocr' ? <LoaderCircle className="spin" size={16} /> : <ScanText size={16} />}
                  {working === 'ocr' ? '本机识图中…' : '本机离线识图'}
                </button>
                {!images.some(img => img.kind !== 'palette') && !busy && (
                  <button type="button" className="button button-quiet" onClick={loadOcrDemoScreenshot}>
                    <ImagePlus size={15} />载入示例截图
                  </button>
                )}
                {(working === 'ocr' || working === 'ai' || working === 'link') && (
                  <button type="button" className="button button-quiet" onClick={cancelRecognition}>取消识别</button>
                )}
              </div>
              {working === 'ocr' && ocrProgress && (
                <div className="ocr-progress" role="progressbar" aria-label="本机识图进度" aria-valuenow={ocrProgress.percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="ocr-progress-bar"><span style={{ width: `${ocrProgress.percent}%` }} /></div>
                  <small className="mono">{ocrProgress.message}</small>
                </div>
              )}
              <p className="field-hint">已内置千问 3.8 Flash 视觉识图（免配置密钥），也支持切换本机离线 OCR。</p>
            </div>
            <details className="cloud-options"><summary>模型信息与示例</summary>
              <p>当前视觉模型：{settings.model}（{isBuiltinSettings(settings) ? '已内置免配置' : settings.baseUrl || '自定义服务'}）。</p>
              <button type="button" className="button button-quiet" onClick={() => setSample(true)}><ImagePlus size={16} />试用示例</button>
            </details>
          </div>

          <form className="workbench-form" id={formId} onSubmit={event => void submit(event, close)}>
            <fieldset disabled={busy}>
              <legend className="section-heading">配方内容</legend>
              <label className="field">笔记原文<textarea rows={3} placeholder="粘贴教程文字，例如：高光 -23，阴影 +17" value={note} onChange={event => setNote(event.target.value)} /></label>
              <button type="button" className="button button-quiet" disabled={!note.trim()} onClick={readText}>从文字整理参数</button>
              {candidate && <section className="candidate-box"><h2>核对识别结果</h2>
                <p>{candidate.title} · {SOURCE_APP_META[candidate.sourceApp].label} · {STYLE_CATEGORY_META[candidate.category].label}</p>
                {candidate.note && candidate.note !== note && <p>{candidate.note}</p>}
                {!candidate.groups.length && <p>没有待采用的参数。</p>}
                {candidate.groups.flatMap(g => g.params.map(p => {
                  const current = groups.flatMap(group => group.params).find(row => normParamKey(row.key) === normParamKey(p.key))?.value;
                  return <div key={p.id}><span>{p.key} <b>{p.value}</b>{current && <small>已填 {current}</small>}</span><button type="button" className="button button-quiet" onClick={() => adopt(g,p)}>采用</button></div>;
                }))}
                <div className="candidate-actions">
                  {candidate.groups.length > 0 && <button type="button" className="button button-primary" onClick={() => {
                    candidate.groups.forEach(g => g.params.forEach(p => {
                      if (!groups.some(group => group.params.some(row => normParamKey(row.key) === normParamKey(p.key) && row.value.trim()))) adopt(g, p);
                    }));
                    if (!title.trim()) setTitle(candidate.title);
                    if (category === 'auto') setCategory(candidate.category);
                    if (sourceApp === 'other') setSourceApp(candidate.sourceApp);
                    if (!sourceUrl.trim() && candidate.sourceUrl) setSourceUrl(candidate.sourceUrl);
                    if (!tags.length) setTags(candidate.tags);
                    if (!note.trim()) setNote(candidate.note);
                  }}>补入空白项</button>}
                  {ocrRawText.trim() && <button type="button" className="button button-quiet" onClick={() => {
                    setNote(prev => prev.trim() ? `${prev.trim()}\n\n${ocrRawText.trim()}` : ocrRawText.trim());
                    setStatus({ text: '已将本机识出的文字填入「笔记原文」。' });
                  }}>填入识别原文</button>}
                  <button type="button" className="button button-quiet" onClick={() => { setCandidate(undefined); setOcrRawText(''); }}>收起结果</button>
                </div>
              </section>}
              <label className="field">标题<input value={title} maxLength={120} placeholder="选填，留空后自动命名" onChange={event => setTitle(event.target.value)} /></label>
              <div className="source-picker">
                <label className="field">调色软件<select value={sourceApp} onChange={event => { if (isSourceApp(event.target.value)) setSourceApp(event.target.value); }}>
                  {Object.entries(SOURCE_APP_META).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
                </select></label>
                <button type="button" className="button button-quiet" onClick={fillTemplate}>一键填入常用参数项</button>
              </div>
              <label className="field">风格分类<select value={category} onChange={event => {
                const next = event.target.value;
                if (next === 'auto' || isStyleCategory(next)) setCategory(next);
              }}>
                <option value="auto">自动归类</option>
                {Object.entries(STYLE_CATEGORY_META).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
              </select></label>
              <div className="field">
                <label htmlFor={`${formId}-tags`}>标签</label>
                <div className="tag-editor">
                  {tags.map(tag => <button className="tag-remove" type="button" key={tag} aria-label={`移除标签 ${tag}`} onClick={() => setTags(previous => previous.filter(item => item !== tag))}>{tag}<X size={12} /></button>)}
                  <input id={`${formId}-tags`} placeholder="输入标签后回车" value={tagText} onChange={event => setTagText(event.target.value)} onKeyDown={event => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                    addTag();
                  }} />
                  {tagText.trim() && <button type="button" className="icon-button" aria-label="添加标签" onClick={addTag}><Plus size={16} /></button>}
                </div>
              </div>

              <div className="group-heading"><h2>参数分组</h2><button type="button" className="button button-quiet" onClick={() => setGroups(previous => [...previous, { id: crypto.randomUUID(), groupName: '', params: [{ id: crypto.randomUUID(), key: '', value: '' }] }])}><Plus size={14} />添加分组</button></div>
              {groups.map((group, index) => <section className="param-editor-group" key={group.id} aria-label={`参数分组 ${index + 1}`}>
                <div className="param-editor-head">
                  <input aria-label={`分组 ${index + 1} 名称`} required={group.params.some(param => !!param.value.trim())} placeholder="分组名称（如：光效）" value={group.groupName} onChange={event => { const groupName = event.target.value; updateGroup(group.id, item => ({ ...item, groupName })); }} />
                  <button type="button" className="icon-button danger-text" aria-label={`移除分组 ${index + 1}`} onClick={() => setGroups(previous => previous.filter(item => item.id !== group.id))}><Trash2 size={15} /></button>
                </div>
                {group.params.map((param, paramIndex) => {
                  const update = (field: 'key' | 'value', value: string) => updateGroup(group.id, item => ({ ...item, params: item.params.map(row => row.id === param.id ? { ...row, [field]: value } : row) }));
                  const rowName = `${group.groupName || `分组 ${index + 1}`}第 ${paramIndex + 1} 项`;
                  return <div className="param-editor-row" key={param.id}>
                    <input type="text" aria-label={`${rowName}参数名称`} placeholder="参数名称" required={!!param.value.trim()} value={param.key} onChange={event => update('key', event.target.value)} />
                    <input type="text" className="mono" aria-label={`${rowName}数值`} placeholder="+15" value={param.value} onChange={event => update('value', event.target.value)} />
                    <ParamBadge value={param.value} />
                    <button type="button" className="icon-button" aria-label={`移除${rowName}`} onClick={() => updateGroup(group.id, item => ({ ...item, params: item.params.filter(row => row.id !== param.id) }))}><X size={15} /></button>
                  </div>;
                })}
                <button type="button" className="button button-quiet add-row" onClick={() => updateGroup(group.id, item => ({ ...item, params: [...item.params, { id: crypto.randomUUID(), key: '', value: '' }] }))}><Plus size={14} />添加参数</button>
              </section>)}
              <label className="field">原笔记链接<input value={sourceUrl} type="url" placeholder="https://" onChange={event => { setLinkEdited(true); setSourceUrl(event.target.value); }} /></label>
              {/^https?:\/\/(?:[\w-]+\.)*(?:xhslink\.(?:com|cn)|xiaohongshu\.com|rednote\.com|douyin\.com|iesdouyin\.com)(?:[/?#]|$)/i.test(sourceUrl.trim()) && <button type="button" className="button button-quiet" onClick={() => void readLink()}>{working === 'link' ? '正在读取并识别…' : '从链接读取笔记'}</button>}
            </fieldset>
          </form>
        </div>
        <footer className="dialog-footer workbench-footer">
          <p className={`dialog-status${status?.error ? ' danger-text' : ''}`} role="status">{status?.text}</p>
          <div className="footer-actions"><button type="button" className="button button-quiet" onClick={close}>取消</button><button type="submit" className="button button-primary" form={formId} disabled={busy || !!processing}>{working === 'save' ? '保存中…' : '保存配方'}</button></div>
        </footer>
        {discard && <DialogShell title={memo ? '放弃未保存的修改？' : '暂存草稿还是放弃修改？'} className="confirm-dialog" dismiss="closerequest" onClose={() => setDiscard(false)}>
          {back => <>
            {!memo && <div className="dialog-scroll confirm-body"><p>选择「暂存草稿」后，随时可在首页草稿续页卡一键找回当前截图、原文与参数校准。</p></div>}
            <div className="dialog-footer footer-actions">
              <button type="button" className="button button-primary" onClick={back}>继续编辑</button>
              {!memo && <button type="button" className="button button-quiet" onClick={async () => {
                const saved = await saveActiveDraft({
                  title, sourceApp, category, sourceUrl,
                  tags: [...new Set([...tags, ...splitTags(tagText)])],
                  note, coverId, images, groups, updatedAt: new Date().toISOString(),
                }).catch(() => undefined);
                if (saved) onDraftChange?.(saved);
                allowExit.current = true;
                close();
              }}>暂存草稿</button>}
              <button type="button" className="button button-quiet danger-text" onClick={() => {
                if (!memo) {
                  draftCleared.current = true;
                  void clearActiveDraft().catch(() => {});
                  onDraftChange?.(undefined);
                }
                allowExit.current = true;
                close();
              }}>{memo ? '放弃修改' : '放弃草稿'}</button>
            </div>
          </>}
        </DialogShell>}
        {sample && <DialogShell title={SEED_MEMOS[1].title} className="confirm-dialog" onClose={() => setSample(false)}>
          {back => <div className="dialog-scroll confirm-body"><img className="sample-photo" src={resolveImageUrl(SEED_MEMOS[1].images[0].dataUrl)} alt={SEED_MEMOS[1].title} /><p>{SEED_MEMOS[1].note}</p>{SEED_MEMOS[1].groups.flatMap(g => g.params.map(p => <ParamBadge key={p.id} label={p.key} value={p.value} />))}<p><button className="button button-primary" onClick={back}>返回草稿</button></p></div>}
        </DialogShell>}
        {lightbox && preview && <ImageLightbox images={images} index={previewIndex} onIndex={index => setPreviewId(images[index].id)} onClose={() => setLightbox(false)} />}
      </>}
    </DialogShell>
  );
}

function UploadZone({ uploadRef, appendFiles, compact, disabled, processing }: {
  uploadRef: RefObject<HTMLInputElement | null>;
  appendFiles: (files: File[]) => void;
  compact: boolean;
  disabled: boolean;
  processing: number;
}) {
  const [isDragging, setDragging] = useState(false);
  return <button type="button" className={`drop-zone${compact ? ' compact' : ''}${isDragging ? ' is-dragging' : ''}`} aria-disabled={disabled} onClick={() => { if (!disabled) uploadRef.current?.click(); }}
    onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'; if (!disabled) setDragging(true); }}
    onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
    onDrop={event => { event.preventDefault(); setDragging(false); if (!disabled && event.dataTransfer.files.length) appendFiles([...event.dataTransfer.files]); }}>
    {processing ? <LoaderCircle className="spin" size={compact ? 17 : 25} /> : <Upload size={compact ? 17 : 25} />}
    <strong>{processing ? `正在压缩 ${processing} 张图片…` : compact ? '添加图片' : '拖放截图或点击上传'}</strong>
    {!compact && <span>最多 9 张 · 支持 Ctrl / ⌘ + V 粘贴</span>}
  </button>;
}
