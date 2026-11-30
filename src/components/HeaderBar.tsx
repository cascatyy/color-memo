import { Aperture, Ellipsis, Download, Moon, Plus, RotateCcw, SlidersHorizontal, Sun, Trash2, Upload } from 'lucide-react';
import { useMagnetic } from '../utils/magnetic';
import { useEffect, useRef, useState } from 'react';


export type Theme = 'dark' | 'light';

interface HeaderBarProps {
  theme: Theme;
  visionConfigured: boolean;
  counts: { total: number; categories: number; favorites: number };
  onTheme: () => void;
  onLibrary: () => void;
  onDemo: () => void;
  onNew: () => void;
  onSettings: () => void;
  onExport: () => void;
  onImport: () => void;
  onRestore: () => void;
  onClear: () => void;
  busy: boolean;
}

export function HeaderBar({ theme, visionConfigured, counts, onTheme, onDemo, onLibrary, onNew, onSettings, onExport, onImport, onRestore, onClear, busy }: HeaderBarProps) {
  const magnet = useMagnetic();
  const libraryMagnet = useMagnetic();
  const dataMenu = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const syncScroll = () => setScrolled(window.scrollY > 24);
    syncScroll();
    window.addEventListener('scroll', syncScroll, { passive: true });
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !dataMenu.current?.contains(event.target)) dataMenu.current?.removeAttribute('open');
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dataMenu.current?.open) {
        dataMenu.current.open = false;
        summary.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('scroll', syncScroll);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  function backupAction(action: () => void) {
    dataMenu.current?.removeAttribute('open');
    summary.current?.focus();
    action();
  }

  return (
    <header className="site-header" data-scrolled={scrolled ? '' : undefined}>
      <div className="shell header-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-wordmark mixed-type" aria-label="ColorMemo">COLOR<em>Memo.</em></span>
          <span className="brand-issue">ISSUE № 01 / 影像调色志</span>
        </div>
        <div className="header-actions">
          <button type="button" className="library-shortcut magnetic-button" {...libraryMagnet} onClick={onLibrary}>配方库</button>
          <details className="backup-menu" ref={dataMenu}>
            <summary className="button button-quiet header-control" aria-label="更多" title="更多" ref={summary}>
              <Ellipsis size={19} /><span>更多</span>
            </summary>
            <div className="backup-options">
              <p className="menu-counts">{counts.total} 条配方 · {counts.categories} 种风格 · {counts.favorites} 条收藏</p>
              <button type="button" onClick={() => backupAction(onDemo)}><Aperture size={15} />调色效果演示</button>
              <button type="button" onClick={() => backupAction(onTheme)}>{theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}{theme === "dark" ? "切换到纸本模式" : "切换到暗房模式"}</button>
              <button type="button" onClick={() => backupAction(onSettings)}><SlidersHorizontal size={15} />AI 识图设置{visionConfigured && " · 已配置"}</button>
              <button type="button" disabled={busy} onClick={() => backupAction(onExport)}><Download size={15} />导出备份包</button>
              <button type="button" disabled={busy} onClick={() => backupAction(onImport)}><Upload size={15} />导入恢复备份</button>
              <button type="button" disabled={busy} onClick={() => backupAction(onRestore)}><RotateCcw size={15} />恢复示例</button>
              <button type="button" className="danger-text" disabled={busy} onClick={() => backupAction(onClear)}><Trash2 size={15} />清空备忘录</button>
            </div>
          </details>
          <button type="button" className="button button-primary new-memo magnetic-button" {...magnet} onClick={onNew}><Plus size={17} /><span>新建配方</span></button>
        </div>
      </div>
    </header>
  );
}
