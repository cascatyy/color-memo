import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { useState } from 'react';
import type { StoredImage } from '../types/memo';
import { resolveImageUrl } from '../utils/webPlatform';
import { DialogShell } from './DialogShell';

export function ImageLightbox({ images, index, onIndex, onClose }: {
  images: StoredImage[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const image = images[index];

  const move = (offset: number) => {
    if (images.length < 2) return;
    setZoomed(false);
    onIndex((index + offset + images.length) % images.length);
  };

  return (
    <DialogShell title="原图查看" eyebrow={`${String(index + 1).padStart(2, '0')} / ${String(images.length).padStart(2, '0')}`} className="lightbox-dialog" onClose={onClose}>
      {() => <div className="lightbox-content" onKeyDown={event => {
        if (!zoomed && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault();
          move(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}>
        <div key={`${image.id}:${zoomed}`} className={`lightbox-viewport${zoomed ? ' is-zoomed' : ''}`} tabIndex={0} aria-label="图片预览">
          <img src={resolveImageUrl(image.dataUrl)} alt={image.name} />
        </div>
        <div className="lightbox-controls">
          {images.length > 1 && <button type="button" className="icon-button" aria-label="上一张" onClick={() => move(-1)}><ChevronLeft size={18} /></button>}
          <button type="button" className="button button-quiet" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>
            {zoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}{zoomed ? '适应窗口' : '放大图片'}
          </button>
          {images.length > 1 && <button type="button" className="icon-button" aria-label="下一张" onClick={() => move(1)}><ChevronRight size={18} /></button>}
        </div>
      </div>}
    </DialogShell>
  );
}
