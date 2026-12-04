import { Aperture, Ellipsis, Download, Moon, Plus, RotateCcw, Scissors, Search, SlidersHorizontal, Sun, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { useMagnetic } from '../utils/magnetic';
import { useEffect, useId, useRef, useState } from 'react';


export type Theme = 'dark' | 'light';

interface HeaderBarProps {
  theme: Theme;
  sfx: boolean;
  clipFiles: number;
  hasDraft: boolean;
  visionConfigured: boolean;
  counts: { total: number; categories: number; favorites: number };
  onTheme: () => void;
  onSfx: () => void;
  onClipper: () => void;
  onLibrary: () => void;
  onDemo: () => void;
  onCommand: () => void;
  commandHint: string;
  onNew: () => void;
  onSettings: () => void;
  onExport: () => void;
  onImport: () => void;
  onRestore: () => void;
  onClear: () => void;
  busy: boolean;
}

export function HeaderBar({ theme, sfx, clipFiles, hasDraft, visionConfigured, counts, onTheme, onSfx, onClipper, onDemo, onLibrary, onCommand, commandHint, onNew, onSettings, onExport, onImport, onRestore, onClear, busy }: HeaderBarProps) {
  const magnet = useMagnetic();
  const libraryMagnet = useMagnetic();
  const menuId = useId();
  const menuPanel = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLButtonElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const syncScroll = () => setScrolled(window.scrollY > 24);
    syncScroll();
    window.addEventListener('scroll', syncScroll, { passive: true });
    return () => window.removeEventListener('scroll', syncScroll);
  }, []);

  useEffect(() => {
    const panel = menuPanel.current;
    const trigger = summary.current;
    if (!panel || !trigger || CSS.supports('position-area: block-end')) return;

    const position = () => {
      const { bottom, right } = trigger.getBoundingClientRect();
      const { clientHeight, clientWidth } = document.documentElement;
      const edge = 8;
      const minWidth = parseFloat(getComputedStyle(panel).minInlineSize) || 0;
      const rightInset = Math.max(edge, Math.min(clientWidth - right, clientWidth - minWidth - edge));
      const top = Math.max(edge, Math.min(bottom + edge, clientHeight / 2));
      panel.style.top = `${top}px`;
      panel.style.right = `${rightInset}px`;
      panel.style.maxInlineSize = `${Math.max(0, clientWidth - rightInset - edge)}px`;
      panel.style.maxBlockSize = `${Math.max(0, clientHeight - top - edge)}px`;
    };
    const beforeToggle = (event: ToggleEvent) => {
      if (event.newState === 'open') position();
    };
    const repositionIfOpen = () => {
      if (panel.matches(':popover-open')) position();
    };
    panel.addEventListener('beforetoggle', beforeToggle);
    window.addEventListener('resize', repositionIfOpen);
    return () => {
      panel.removeEventListener('beforetoggle', beforeToggle);
      window.removeEventListener('resize', repositionIfOpen);
    };
  }, []);

  function backupAction(action: () => void) {
    menuPanel.current?.hidePopover?.();
    summary.current?.focus({ preventScroll: true });
    action();
  }

  return (
    <header className="site-header" data-scrolled={scrolled ? '' : undefined}>
      <div className="cmyk-proof-bar" aria-hidden="true" />
      <div className="shell header-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-wordmark mixed-type" aria-label="ColorMemo">COLOR<em>Memo.</em></span>
          <span className="brand-abbreviation" aria-hidden="true">CM</span>
          <span className="brand-issue">ISSUE № 01 / 影像调色志</span>
        </div>
        <div className="header-actions">
          <button type="button" className="library-shortcut magnetic-button" {...libraryMagnet} onClick={onLibrary}>配方库</button>
          <button type="button" className="button button-quiet header-control header-rocker sfx-rocker" aria-label="机械音效" title="机械音效" aria-pressed={sfx} onClick={onSfx}>
            {sfx ? <Volume2 size={16} /> : <VolumeX size={16} />}<span>SFX</span><i className="rocker-led" aria-hidden="true" />
          </button>
          <button type="button" className="button button-quiet header-control header-rocker" aria-label={theme === 'dark' ? '切换到纸本模式' : '切换到暗房模式'} title={theme === 'dark' ? '切换到纸本模式' : '切换到暗房模式'} onClick={onTheme}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}<span>{theme === 'dark' ? '暗房' : '纸本'}</span>
          </button>
          <button type="button" className="button button-quiet header-control header-rocker clipper-rocker" aria-haspopup="dialog"
            aria-label={`剪报暗匣${clipFiles ? `，${clipFiles} 张截图` : ''}${hasDraft ? '，有草稿' : ''}`} title="剪报暗匣" onClick={onClipper}>
            <Scissors size={16} /><span>剪报暗匣</span>{(clipFiles > 0 || hasDraft) && <b className="clipper-badge" aria-hidden="true">{clipFiles || '•'}</b>}
          </button>
          <button type="button" ref={summary} className="button button-quiet header-control backup-trigger" aria-label="更多" title="更多" {...({ popoverTarget: menuId } as Record<string, unknown>)}>
            <Ellipsis size={19} /><span>更多</span>
          </button>
          <div id={menuId} ref={menuPanel} className="backup-options" {...({ popover: 'auto' } as Record<string, unknown>)}>
            <p className="menu-counts">{counts.total} 条配方 · {counts.categories} 种风格 · {counts.favorites} 条收藏</p>
            <button type="button" onClick={() => backupAction(onCommand)}><Search size={15} />快速指令 <kbd>{commandHint}</kbd></button>
            <button type="button" onClick={() => backupAction(onDemo)}><Aperture size={15} />调色效果演示</button>
            <button type="button" onClick={() => backupAction(onTheme)}>{theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}{theme === "dark" ? "切换到纸本模式" : "切换到暗房模式"}</button>
            <button type="button" onClick={() => backupAction(onSettings)}><SlidersHorizontal size={15} />AI 识图设置{visionConfigured && " · 已配置"}</button>
            <button type="button" disabled={busy} onClick={() => backupAction(onExport)}><Download size={15} />导出备份包</button>
            <button type="button" disabled={busy} onClick={() => backupAction(onImport)}><Upload size={15} />导入恢复备份</button>
            <button type="button" disabled={busy} onClick={() => backupAction(onRestore)}><RotateCcw size={15} />恢复示例</button>
            <button type="button" className="danger-text" disabled={busy} onClick={() => backupAction(onClear)}><Trash2 size={15} />清空备忘录</button>
          </div>
          <button type="button" className="button button-primary new-memo magnetic-button" {...magnet} onClick={onNew} aria-label="新建配方"><Plus size={17} /><span>新建配方</span></button>
        </div>
      </div>
    </header>
  );
}
