import { Archive, ChevronDown, Download, Moon, Plus, RotateCcw, SlidersHorizontal, Sun, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useMagnetic } from '../utils/magnetic';

export type Theme = 'dark' | 'light';

interface HeaderBarProps {
  theme: Theme;
  hasApiKey: boolean;
  onTheme: () => void;
  onNew: () => void;
  onSettings: () => void;
  onExport: () => void;
  onImport: () => void;
  onRestore: () => void;
  onClear: () => void;
  busy: boolean;
}

export function HeaderBar({ theme, hasApiKey, onTheme, onNew, onSettings, onExport, onImport, onRestore, onClear, busy }: HeaderBarProps) {
  const dataMenu = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const themeMagnet = useMagnetic();
  const importMagnet = useMagnetic();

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
          <details className="backup-menu" ref={dataMenu}>
            <summary className="button button-quiet header-control" aria-label="备份管理" title="备份管理" ref={summary}>
              <Archive size={15} /><span>备份</span><ChevronDown className="menu-chevron" size={12} />
            </summary>
            <div className="backup-options">
              <button type="button" disabled={busy} onClick={() => backupAction(onExport)}><Download size={15} />导出备份包</button>
              <button type="button" disabled={busy} onClick={() => backupAction(onImport)}><Upload size={15} />导入恢复备份</button>
              <button type="button" disabled={busy} onClick={() => backupAction(onRestore)}><RotateCcw size={15} />恢复示例</button>
              <button type="button" className="danger-text" disabled={busy} onClick={() => backupAction(onClear)}><Trash2 size={15} />清空备忘录</button>
            </div>
          </details>
          <button type="button" className="button button-quiet header-control" onClick={onSettings} aria-label={hasApiKey ? 'API 设置（已配置密钥）' : 'API 设置'} title={hasApiKey ? 'API 设置（已配置密钥）' : 'API 设置'}>
            <SlidersHorizontal size={16} /><span>API 设置</span>{hasApiKey && <i className="api-dot" aria-hidden="true" />}
          </button>
          <button type="button" className="icon-button theme-toggle magnetic-button" {...themeMagnet} onClick={onTheme} aria-label={theme === 'dark' ? '切换到纸本模式' : '切换到暗房模式'} title={theme === 'dark' ? 'Editorial Paper · 纸本' : 'Velvet Darkroom · 暗房'}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={16} />}
          </button>
          <button type="button" className="button button-primary new-memo magnetic-button" {...importMagnet} aria-label="贴入截图" onClick={onNew}>
            <Plus size={17} /><span>贴入截图</span><kbd className="cta-kbd">Ctrl+V</kbd>
          </button>
        </div>
      </div>
    </header>
  );
}
