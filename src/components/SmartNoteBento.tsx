import { ArrowRight, ArrowUpRight, Check, ImagePlus, Scissors, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { parseSocialNote } from '../services/socialNoteParser';
import { MAX_MEMO_IMAGES, type AISettings, type ExtractedMemo, type StoredImage } from '../types/memo';
import { useMagnetic } from '../utils/magnetic';
import { useSpotlight } from '../utils/pointerPosition';
import { imageFilesFromClipboard } from '../utils/webPlatform';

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
const stages = ['解析笔记文案', '提炼调色参数', '自动归入对应分类'];

export function SmartNoteBento({ settings, onSave }: {
  settings: AISettings;
  onSave: (result: ExtractedMemo & { images: StoredImage[] }) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<number>();
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const working = useRef(false);
  const busy = stage !== undefined;
  const spotlight = useSpotlight();
  const submitMagnet = useMagnetic();

  function addFiles(incoming: File[]) {
    if (working.current || !incoming.length) return;
    const images = incoming.filter(file => file.type.startsWith('image/'));
    if (images.length + files.length > MAX_MEMO_IMAGES) setError('最多可附上 9 张截图。');
    else setError(images.length ? '' : '请选择图片文件。');
    setFiles(previous => [...previous, ...images].slice(0, MAX_MEMO_IMAGES));
  }

  async function submit() {
    if (working.current || (!text.trim() && !files.length)) return;
    working.current = true;
    setError('');
    let started = performance.now();
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, Math.max(0, 340 - (performance.now() - started))));
    setStage(0);
    try {
      const result = await parseSocialNote(text, files, settings, async next => {
        await pause();
        started = performance.now();
        setStage(next);
      });
      await pause();
      await onSave(result);
      setText('');
      setFiles([]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '解析或保存失败，请重试。');
    } finally {
      setStage(undefined);
      working.current = false;
    }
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
    if (!busy) setDragging(true);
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
    <p className="clipper-annotation mixed-type">
      <span className="annotation-kicker mono" lang="en">01 // QUICK CLIP</span>
      <span className="annotation-copy">粘贴小红书文案，自动拆解参数归档</span>
      <svg className="annotation-arrow" viewBox="0 0 28 16" aria-hidden="true"><path d="M2 2v8h22m-4-4 5 4-5 4" /></svg>
    </p>
    <div className="recipe-ticket" {...spotlight}>
      <div className="spotlight-blueprint" aria-hidden="true" />
      <div className="ticket-heading">
        <p className="ticket-name" lang="en"><Scissors size={15} /> RECIPE CLIPPER <span aria-hidden="true">//</span></p>
        <h2 id="smart-title">笔记拆解器</h2>
        <span className="sort-stamp mono">AUTO-SORT</span>
      </div>
      <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className={'note-input' + (dragging ? ' is-dragging' : '')}>
          <label className="note-label mono" htmlFor="clipper-note">小红书 / 抖音笔记</label>
          <textarea id="clipper-note" maxLength={20000} value={text} disabled={busy}
            onChange={event => { setText(event.target.value); setError(''); }}
            placeholder={'粘贴笔记正文、评论参数或分享链接\n也可以粘贴或拖入教程截图'} />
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
            onClick={() => { setText(sample.text); setError(''); }}><span>{sample.label}</span><ArrowUpRight size={14} /></button>)}
        </div>
        <div className="smart-submit">
          <button type="submit" className="button button-primary clipper-submit magnetic-button" {...submitMagnet} disabled={busy || (!text.trim() && !files.length)}>
            <Scissors size={17} />{busy ? '正在处理笔记…' : '拆解调色方案并归档'}{!busy && <ArrowRight size={18} />}
          </button>
          {busy && <ol className="parse-stages" aria-label="解析进度">
            {stages.map((label, index) => <li key={label} aria-current={stage === index ? 'step' : undefined}
              data-done={stage > index ? '' : undefined}><i>{stage > index && <Check size={10} />}</i><span>{label}</span></li>)}
          </ol>}
        </div>
        <p className="parse-error" role="status">{error || (busy ? <span className="sr-only">{stages[stage]}</span> : '')}</p>
      </form>
    </div>
  </section>;
}
