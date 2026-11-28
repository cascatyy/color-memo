import { ImagePlus, Images, LoaderCircle, Plus, Sparkles, Trash2, Upload, X, ZoomIn } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { SEED_MEMOS } from '../data/seedMemos';
import { extractParamsFromImages, simulateSmartExtraction } from '../services/aiVision';
import { createPaletteCover } from '../services/socialNoteParser';
import { MAX_MEMO_IMAGES, SOURCE_APP_META, STYLE_CATEGORY_META, inferStyleCategory, isSourceApp, isStyleCategory, type AISettings, type ColorMemo, type ColorParamGroup, type SourceApp, type StoredImage, type StyleCategory } from '../types/memo';
import { compressImageFile } from '../utils/webPlatform';
import { DialogShell } from './DialogShell';
import { ImageLightbox } from './ImageLightbox';
import { ParamBadge } from './ParamBadge';

interface ImportEditDialogProps {
  memo?: ColorMemo;
  pastedFiles: File[];
  consumePastedFiles: (count: number) => void;
  settings: AISettings;
  onClose: () => void;
  onSave: (memo: ColorMemo) => Promise<void>;
}

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const splitTags = (text: string) => text.split(/[,，、\n]+/).map(tag => tag.trim().replace(/^#+/, '').trim()).filter(Boolean);

export function ImportEditDialog({ memo, pastedFiles, consumePastedFiles, settings, onClose, onSave }: ImportEditDialogProps) {
  const [memoId] = useState(() => memo?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(memo?.title ?? '');
  const [sourceApp, setSourceApp] = useState<SourceApp>(memo?.sourceApp ?? 'other');
  const [category, setCategory] = useState<StyleCategory | 'auto'>(memo?.category ?? 'auto');
  const [tags, setTags] = useState(memo?.tags ?? []);
  const [tagText, setTagText] = useState('');
  const [note, setNote] = useState(memo?.note ?? '');
  const [groups, setGroups] = useState<ColorParamGroup[]>(memo?.groups ?? []);
  const [images, setImages] = useState<StoredImage[]>(memo?.images ?? []);
  const [coverId, setCoverId] = useState(memo?.coverImageId ?? '');
  const [previewId, setPreviewId] = useState(memo?.coverImageId ?? '');
  const [lightbox, setLightbox] = useState(false);
  const [working, setWorking] = useState<'demo' | 'ai' | 'save' | null>(null);
  const [processing, setProcessing] = useState(0);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const formId = useId();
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
      const failed = selected.length - additions.length;
      reserved.current -= failed;
      setProcessing(count => count - selected.length);
      if (additions.length) updateImages([...currentImages.current, ...additions]);
      if (failed || selected.length < imageFiles.length) {
        const parts = [failed ? `${failed} 张图片无法读取。` : '', selected.length < imageFiles.length ? '已达到 9 张图片上限。' : ''];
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

  async function extract(demo: boolean) {
    let inputs = currentImages.current;
    if (demo && !inputs.length) {
      inputs = [{ ...SEED_MEMOS[1].images[0], id: crypto.randomUUID() }];
      reserved.current = 1;
      updateImages(inputs);
    }
    const abort = new AbortController();
    request.current = abort;
    setWorking(demo ? 'demo' : 'ai');
    setStatus(undefined);
    try {
      const result = demo ? await simulateSmartExtraction(inputs) : await extractParamsFromImages(inputs, settings, abort.signal);
      if (!mounted.current || abort.signal.aborted) return;
      setTitle(result.title);
      setSourceApp(result.sourceApp);
      setCategory(result.category);
      setTags(result.tags);
      setTagText('');
      setGroups(result.groups);
      setNote(result.note);
      const chosenCover = inputs[result.coverImageIndex]?.id;
      if (chosenCover && currentImages.current.some(image => image.id === chosenCover)) {
        setCoverId(chosenCover);
        setPreviewId(chosenCover);
      }
      setStatus({ text: demo ? '演示配方已填入，可以逐项校准。' : '识别完成，请对照原图核对参数。' });
    } catch (error) {
      if (mounted.current && !abort.signal.aborted) setStatus({ text: errorText(error, '识别失败，请重试。'), error: true });
    } finally {
      if (mounted.current && !abort.signal.aborted) setWorking(null);
    }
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
    if (!title.trim() || cleaned.some(group => !group.groupName || group.params.some(param => !param.key))) {
      setStatus({ text: '请填写标题，以及有数值的参数名称和分组名称。', error: true });
      return;
    }

    setWorking('save');
    const now = new Date().toISOString();
    try {
      const metadata = { title: title.trim(), sourceApp, tags: [...new Set([...tags, ...splitTags(tagText)])], note: note.trim() };
      const style = category === 'auto' ? inferStyleCategory(metadata) : category;
      const palette = memo && memo.category !== style && images.some(image => image.kind === 'palette') ? createPaletteCover(style) : undefined;
      await onSave({
        id: memoId, frameCode: memo?.frameCode ?? '',
        ...metadata, category: style, sourceUrl: memo?.sourceUrl,
        coverImageId: coverId, images: palette ? images.map(image => image.kind === 'palette' ? { ...palette, id: image.id } : image) : images,
        groups: cleaned,
        favorite: memo?.favorite ?? false, createdAt: memo?.createdAt ?? now, updatedAt: now,
      });
      close();
    } catch (error) {
      setStatus({ text: errorText(error, '保存失败，请重试。'), error: true });
      setWorking(null);
    }
  }

  const busy = working !== null;
  return (
    <DialogShell title={memo ? '编辑调色备忘录' : '新建调色备忘录'} eyebrow={<>{memo && <span>{memo.frameCode}</span>}<span>调色工作台</span></>} className="edit-dialog" dismiss="closerequest" onClose={onClose}>
      {close => <>
        <div className="dialog-scroll workbench-layout">
          <div className="workbench-images">
            <div className="section-heading"><h2><Images size={17} />教程截图</h2><span className="mono muted">{images.length} / {MAX_MEMO_IMAGES}</span></div>
            <input ref={uploadRef} type="file" accept="image/*" multiple hidden onChange={event => {
              if (event.target.files?.length) appendFiles([...event.target.files]);
              event.target.value = '';
            }} />
            {preview && <>
              <button type="button" className="workbench-preview" aria-label="放大预览" onClick={() => setLightbox(true)}><img src={preview.dataUrl} alt={preview.name} /><span className="zoom-badge"><ZoomIn size={16} />放大预览</span></button>
              <div className="preview-tools"><span title={preview.name}>{preview.name}</span><button type="button" className="button button-quiet" disabled={busy || coverId === preview.id} onClick={() => setCoverId(preview.id)}>{coverId === preview.id ? '当前封面' : '设为封面'}</button></div>
              <div className="thumbnail-strip" aria-label="已添加的截图">
                {images.map((image, index) => <div className="thumbnail-item" key={image.id}>
                  <button type="button" className="thumbnail" aria-label={`预览第 ${index + 1} 张${image.id === coverId ? '（封面）' : ''}`} aria-pressed={image.id === preview?.id} onClick={() => setPreviewId(image.id)}><img src={image.dataUrl} alt="" /></button>
                  <button type="button" className="thumbnail-remove" aria-label={`移除第 ${index + 1} 张图片`} disabled={busy} onClick={() => removeImage(image.id)}><X size={12} /></button>
                </div>)}
              </div>
            </>}
            <UploadZone uploadRef={uploadRef} appendFiles={appendFiles} compact={Boolean(preview)} disabled={busy || images.length + processing >= MAX_MEMO_IMAGES} processing={processing} />
            <div className="extract-actions">
              <button type="button" className="button button-primary" disabled={busy || !!processing || !images.length} onClick={() => void extract(false)}>{working === 'ai' ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}{working === 'ai' ? '正在识别截图…' : 'AI 识别截图参数'}</button>
              <button type="button" className="button button-quiet" disabled={busy || !!processing} onClick={() => void extract(true)}>{working === 'demo' ? <LoaderCircle className="spin" size={16} /> : <ImagePlus size={16} />}{working === 'demo' ? '正在生成演示…' : '演示识图效果'}</button>
              <p className="field-hint">可直接试用演示。实际识图使用 API 设置中的服务。</p>
            </div>
          </div>

          <form className="workbench-form" id={formId} onSubmit={event => void submit(event, close)}>
            <fieldset disabled={busy}>
              <legend className="section-heading">校准配方</legend>
              <label className="field">标题<input value={title} maxLength={120} required placeholder="例如：镰仓海风 · 清透日系" onChange={event => setTitle(event.target.value)} /></label>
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
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addTag(); }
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
              <label className="field">拍摄与调色笔记<textarea rows={4} placeholder="记录适用光线、操作顺序或滤镜配方…" value={note} onChange={event => setNote(event.target.value)} /></label>
            </fieldset>
          </form>
        </div>
        <footer className="dialog-footer workbench-footer">
          <p className={`dialog-status${status?.error ? ' danger-text' : ''}`} role="status">{status?.text}</p>
          <div className="footer-actions"><button type="button" className="button button-quiet" onClick={close}>取消</button><button type="submit" className="button button-primary" form={formId} disabled={busy || !!processing}>{working === 'save' ? '保存中…' : '保存备忘录'}</button></div>
        </footer>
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
