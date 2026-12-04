import { Download, ImagePlus, Save } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { createGradedJpeg, createProofImages, extractGradingProfile, renderGradedCanvas } from '../services/photoGrade';
import type { ColorMemo, GradingProof } from '../types/memo';
import { playDetentTick } from '../utils/darkroomAudio';
import { assetUrl, downloadBlob, imageFilesFromClipboard, loadImage, resolveImageUrl } from '../utils/webPlatform';

const samples = [
  { label: '镰仓海景', file: 'kamakura-daylight.jpg' },
  { label: '咖啡暖光', file: 'golden-cafe.jpg' },
  { label: '雨夜街景', file: 'tokyo-neon.jpg' },
];
const splitValue = (value: number) => Math.min(95, Math.max(5, Math.round(value)));

type LoadedPhoto = {
  original: HTMLImageElement;
  saved?: { record: GradingProof; image: HTMLImageElement };
};

export function PhotoGradingPanel({ memo, proof, onSave, onClear }: {
  memo: ColorMemo;
  proof?: GradingProof;
  onSave: (proof: GradingProof) => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const profile = useMemo(() => extractGradingProfile(memo), [memo]);
  const [photo, setPhoto] = useState<LoadedPhoto>();
  const [intensity, setIntensity] = useState(100);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const split = useRef(50);
  const range = useRef<HTMLInputElement>(null);
  const loadTicket = useRef(0);
  const objectUrl = useRef<string>(undefined);
  const operation = useRef(false);
  const savedPhoto = proof && photo?.saved?.record.intensity === intensity ? photo.saved : undefined;

  useEffect(() => () => {
    loadTicket.current++;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = undefined;
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!photo || !target) return;
    const frame = requestAnimationFrame(() => {
      try {
        if (savedPhoto) {
          const { naturalWidth, naturalHeight } = savedPhoto.image;
          const scale = Math.min(1, 960 / Math.max(naturalWidth, naturalHeight));
          target.width = Math.max(1, Math.round(naturalWidth * scale));
          target.height = Math.max(1, Math.round(naturalHeight * scale));
          const context = target.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('当前浏览器无法显示试色图。');
          context.drawImage(savedPhoto.image, 0, 0, target.width, target.height);
        } else {
          renderGradedCanvas(photo.original, target, profile, intensity);
        }
      } catch {
        setError('无法预览此照片，请换一张重试。');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [photo, profile, intensity, savedPhoto]);

  function moveSplit(value: number) {
    split.current = splitValue(value);
    stage.current?.style.setProperty('--grade-split', split.current + '%');
    if (range.current) range.current.value = String(split.current);
  }

  function slide(event: PointerEvent<HTMLButtonElement>) {
    const rect = stage.current?.getBoundingClientRect();
    if (rect?.width) moveSplit(100 * (event.clientX - rect.left) / rect.width);
  }

  async function load(src: string, saved?: GradingProof, temporary?: string) {
    if (operation.current) { if (temporary) URL.revokeObjectURL(temporary); return; }
    const ticket = ++loadTicket.current;
    setLoading(true);
    setError('');
    try {
      const [original, graded] = await Promise.all([
        loadImage(src, 'anonymous'),
        saved ? loadImage(resolveImageUrl(saved.graded.dataUrl), 'anonymous') : undefined,
      ]);
      if (ticket !== loadTicket.current) return;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = temporary;
      setPhoto({ original, saved: saved && graded ? { record: saved, image: graded } : undefined });
      moveSplit(saved?.split ?? 50);
      setIntensity(saved?.intensity ?? 100);
    } catch {
      if (ticket === loadTicket.current) setError('无法读取照片，请试试 JPG、PNG 或 WebP。');
    } finally {
      if (temporary && objectUrl.current !== temporary) URL.revokeObjectURL(temporary);
      if (ticket === loadTicket.current) setLoading(false);
    }
  }

  function pickFile(file?: File) {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) { setError('请选择一张图片。'); return; }
    const url = URL.createObjectURL(file);
    void load(url, undefined, url);
  }

  function resetIntensity() {
    playDetentTick();
    setIntensity(100);
  }

  async function act(action: () => Promise<void>) {
    if (operation.current || loading) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : '试色操作失败，请重试。'); }
    finally { operation.current = false; setBusy(false); }
  }

  function save() {
    if (!photo) return;
    const curtain = split.current;
    void act(async () => {
      const images = savedPhoto ? { original: savedPhoto.record.original, graded: savedPhoto.record.graded }
        : await createProofImages(photo.original, profile, intensity);
      await onSave({ ...images, memoId: memo.id, intensity, split: curtain, updatedAt: new Date().toISOString() });
      playDetentTick();
    });
  }

  function download() {
    if (!photo) return;
    void act(async () => {
      const blob = await createGradedJpeg(photo.original, profile, intensity, savedPhoto?.image);
      downloadBlob(blob, 'colormemo-' + (memo.frameCode || 'grade').replace(/[<>:"/\\|?*]/g, '-') + '.jpg');
    });
  }

  return <div className="grading-panel">
    <div className="grade-picker" role="group" aria-label="选择试色照片">
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={event => {
        pickFile(event.target.files?.[0]);
        event.target.value = '';
      }} />
      <button type="button" className="button button-primary" disabled={busy} onClick={() => fileInput.current?.click()}><ImagePlus size={16} />上传照片</button>
      {samples.map(sample => <button type="button" className="button button-quiet" key={sample.file} disabled={busy}
        onClick={() => void load(assetUrl('samples/' + sample.file))}>{sample.label}</button>)}
      {proof && <button type="button" className="button button-quiet" disabled={busy}
        onClick={() => void load(resolveImageUrl(proof.original.dataUrl), proof)}>载入已存样片</button>}
    </div>

    <div ref={stage} className="grade-stage" data-dragging={dragging ? '' : undefined}
      role="group" aria-label="试色对照台，可粘贴或拖入图片" tabIndex={0} aria-busy={loading}
      onPaste={event => {
        const file = imageFilesFromClipboard(event.clipboardData)[0];
        if (file) { event.preventDefault(); pickFile(file); }
      }}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
      }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        pickFile(event.dataTransfer.files[0]);
      }}>
      {photo ? <>
        <img src={photo.original.src} alt="试色前的原图" draggable={false} />
        <canvas ref={canvas} className="grade-after" role="img" aria-label="应用配方后的试色图" />
        <span className="grade-label grade-before-label mono" aria-hidden="true">原图 BEFORE</span>
        <span className="grade-label grade-after-label mono" aria-hidden="true">试色 AFTER</span>
        <button className="grade-curtain" type="button" tabIndex={-1} aria-hidden="true"
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            slide(event);
          }}
          onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) slide(event); }}><span>↔</span></button>
      </> : <div className="grade-placeholder"><ImagePlus size={30} /><strong>把照片带进暗房</strong><span>上传、粘贴或拖入照片，也可以选择上方的示例。</span></div>}
    </div>

    <div className="grade-controls">
      <label>对比分界<input ref={range} type="range" min={5} max={95} defaultValue={50} disabled={!photo}
        onInput={event => moveSplit(event.currentTarget.valueAsNumber)} /></label>
      <label><span onDoubleClick={resetIntensity}>调色强度 <b className="grade-intensity-value mono">{intensity}%</b></span>
        <input type="range" min={0} max={150} step="any" value={intensity} aria-valuetext={intensity + '%'} disabled={!photo || busy || loading}
          onChange={event => setIntensity(Math.round(event.target.valueAsNumber))} /></label>
      <button className="button button-quiet" type="button" onClick={resetIntensity} disabled={!photo || busy || loading}>重置强度</button>
    </div>

    <div className="grade-transparency mono">
      <strong>近似模拟 · 已应用 {profile.applied.length} 项参数</strong>
      {profile.skipped.length > 0 && <details><summary>未模拟 {profile.skipped.length} 项</summary>
        <span>未模拟：{profile.skipped.join('、')}</span>
      </details>}
    </div>

    <div className="grade-actions">
      <button className="button button-primary" type="button" disabled={!photo || busy || loading} onClick={save}><Save size={16} />保存个人对比样片</button>
      <button className="button button-quiet" type="button" disabled={!photo || busy || loading} onClick={download}><Download size={16} />下载调色成片 (.jpg)</button>
      {proof && <button className="button button-quiet danger-text" type="button" disabled={busy || loading} onClick={() => void act(onClear)}>清除样片</button>}
    </div>
    <p className="grade-status mono" role="status">
      {error ? <span className="danger-text">{error}</span> : loading ? '正在读取照片…' : busy ? '正在处理样片…' :
        proof ? <>已保存 <time dateTime={proof.updatedAt}>{new Date(proof.updatedAt).toLocaleString('zh-CN')}</time></> : null}
    </p>
  </div>;
}
