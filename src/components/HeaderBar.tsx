import { Aperture, Archive, ChevronDown, Download, Moon, Plus, RotateCcw, Settings2, Sun, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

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
          <span className="brand-mark"><Aperture size={23} strokeWidth={1.7} /></span>
          <span className="brand-wordmark">Color<span>Memo</span></span>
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
            <Settings2 size={16} /><span>API 设置</span>{hasApiKey && <i className="api-dot" aria-hidden="true" />}
          </button>
          <button type="button" className="icon-button theme-toggle" onClick={onTheme} aria-label={theme === 'dark' ? '切换到 Studio Light' : '切换到 Titanium Dark'} title={theme === 'dark' ? 'Studio Light · 纯净银白' : 'Titanium Dark · 深空钛黑'}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={16} />}
          </button>
          <button type="button" className="button button-primary new-memo" onClick={onNew}>
            <Plus size={17} /><span>导入截图</span><kbd className="cta-kbd">Ctrl+V</kbd>
          </button>
        </div>
      </div>
    </header>
  );
}
