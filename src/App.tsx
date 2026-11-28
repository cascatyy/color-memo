import { Aperture, ArrowUpRight, CheckCircle2, CircleAlert, Film, ImagePlus, Plus, SearchX, Star, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiSettingsDialog } from './components/ApiSettingsDialog';
import { DialogShell } from './components/DialogShell';
import { FilterBar, type GalleryFilter } from './components/FilterBar';
import { FollowAlongDialog } from './components/FollowAlongDialog';
import { HeaderBar, type Theme } from './components/HeaderBar';
import { ImportEditDialog } from './components/ImportEditDialog';
import { MemoCard } from './components/MemoCard';
import { loadAISettings, saveAISettings } from './services/aiVision';
import { clearAllMemos, deleteMemo, exportBackupJson, getAllMemos, importBackupJson, restoreSeedMemos, saveMemo, toggleFavorite } from './services/db';
import { SOURCE_APP_META, type ColorMemo } from './types/memo';
import { runWithViewTransition } from './utils/webPlatform';

const THEME_KEY = 'colormemo-theme';

function loadTheme(): Theme {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; }
  catch { return 'dark'; }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function nextFrameCode(memos: ColorMemo[]) {
  const last = memos.reduce((highest, memo) => Math.max(highest, Number(memo.frameCode.match(/^FRM (\d+)[A-Z]$/)?.[1]) || 0), 4);
  return `FRM ${String(last + 1).padStart(2, '0')}A`;
}

function matches(memo: ColorMemo, terms: string[]) {
  if (!terms.length) return true;
  const searchable = [memo.title, memo.frameCode, memo.note, SOURCE_APP_META[memo.sourceApp].label,
    ...memo.tags, ...memo.groups.flatMap(group => [group.groupName, ...group.params.flatMap(param => [param.key, param.value])]),
  ].join(' ').toLowerCase();
  return terms.every(term => searchable.includes(term));
}

interface Workbench { memo?: ColorMemo; pastedFiles: File[] }

export default function App() {
  const [memos, setMemos] = useState<ColorMemo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [theme, setTheme] = useState(loadTheme);
  const [settings, setSettings] = useState(loadAISettings);
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<ColorMemo>();
  const [workbench, setWorkbench] = useState<Workbench>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingFavorites, setPendingFavorites] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<{ text: string; error: boolean; id: number }>();
  const toastIndex = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const backupBusy = useRef(false);
  const favoriteQueue = useRef(new Set<string>());

  const notify = useCallback((text: string, error = false) => setToast({ text, error, id: ++toastIndex.current }), []);
  const refresh = useCallback(async () => { setMemos(await getAllMemos()); }, []);
  const load = useCallback(async () => {
    setLoadFailed(false);
    setLoaded(false);
    try { await refresh(); }
    catch { setLoadFailed(true); }
    finally { setLoaded(true); }
  }, [refresh]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(undefined), 3800);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (search === query) return;
    const timer = setTimeout(() => runWithViewTransition(() => setQuery(search)), 140);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const fromItems = Array.from(clipboard.items).flatMap(item => {
        const file = item.kind === 'file' && item.type.startsWith('image/') ? item.getAsFile() : null;
        return file ? [file] : [];
      });
      const files = fromItems.length ? fromItems : Array.from(clipboard.files).filter(file => file.type.startsWith('image/'));
      if (!files.length) return;
      event.preventDefault();
      setWorkbench(previous => ({ ...previous, pastedFiles: [...(previous?.pastedFiles ?? []), ...files] }));
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || event.isComposing ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement &&
          (event.target.matches('input, textarea, select') || event.target.isContentEditable))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('paste', paste);
    window.addEventListener('keydown', keydown);
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('keydown', keydown); };
  }, []);

  const consumePastedFiles = useCallback((count: number) => {
    setWorkbench(previous => previous && { ...previous, pastedFiles: previous.pastedFiles.slice(count) });
  }, []);

  function toggleTheme() {
    runWithViewTransition(() => {
      const next = theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      setTheme(next);
      try { localStorage.setItem(THEME_KEY, next); }
      catch { notify('浏览器无法保存主题偏好。', true); }
    });
  }

  async function favorite(id: string) {
    if (favoriteQueue.current.has(id)) return;
    favoriteQueue.current.add(id);
    setPendingFavorites(new Set(favoriteQueue.current));
    try {
      const updated = await toggleFavorite(id);
      if (updated) {
        setMemos(previous => previous.map(memo => memo.id === id ? updated : memo));
        notify(updated.favorite ? '已加入收藏' : '已取消收藏');
      }
    } catch { notify('更新收藏失败，请重试。', true); }
    finally {
      favoriteQueue.current.delete(id);
      setPendingFavorites(new Set(favoriteQueue.current));
    }
  }

  async function backupAction(action: () => Promise<void>) {
    if (backupBusy.current) return;
    backupBusy.current = true;
    setBusy(true);
    try { await action(); }
    catch (error) { notify(error instanceof Error ? error.message : '备份操作失败，请重试。', true); }
    finally { setBusy(false); backupBusy.current = false; }
  }

  function exportBackup() {
    void backupAction(async () => {
      const file = await exportBackupJson();
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('备份包已生成');
    });
  }

  const openNew = () => setWorkbench({ pastedFiles: [] });
  const favoriteCount = memos.filter(memo => memo.favorite).length;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = memos.filter(memo => (filter === 'all' || (filter === 'favorites' ? memo.favorite : memo.sourceApp === filter)) && matches(memo, terms));
  const isFiltered = filter !== 'all' || Boolean(query.trim());
  const count = (value: number) => String(value).padStart(2, '0');

  return <>
    <HeaderBar theme={theme} hasApiKey={Boolean(settings.apiKey.trim())} onTheme={toggleTheme} onNew={openNew} onSettings={() => setSettingsOpen(true)} busy={busy}
      onExport={exportBackup} onImport={() => importRef.current?.click()} onClear={() => setClearOpen(true)}
      onRestore={() => void backupAction(async () => { const restored = await restoreSeedMemos(); await refresh(); notify(restored ? `已恢复 ${restored} 条示例配方` : '示例配方已齐全'); })} />
    <input type="file" ref={importRef} accept=".json,application/json" hidden onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) void backupAction(async () => { const imported = await importBackupJson(file); await refresh(); notify(`已导入 ${imported} 条备忘录`); });
    }} />

    <main className="shell main-shell">
      <section className="archive-hero" aria-labelledby="archive-title">
        <div className="hero-copy">
          <p className="eyebrow hero-kicker"><span />THE COLOR ARCHIVE</p>
          <h1 id="archive-title">调色备忘录<span>。</span></h1>
          <p className="hero-description">收藏喜欢的调色配方，随时对照原图跟调。</p>
        </div>
        <div className="archive-stats" aria-label="图库统计">
          <div className="stat"><div><Film size={14} />配方归档</div><strong>{count(memos.length)}</strong></div>
          <div className="stat"><div><Star size={14} />灵感收藏</div><strong>{count(favoriteCount)}</strong></div>
        </div>
      </section>

      <FilterBar value={filter} total={memos.length} onChange={next => { if (next !== filter) runWithViewTransition(() => setFilter(next)); }} search={search} onSearch={setSearch} searchRef={searchRef} />

      <section className="contact-sheet" aria-labelledby="contact-title">
        <div className="sheet-heading">
          <div><Film size={17} /><h2 id="contact-title">配方图库</h2><span className="eyebrow">CONTACT SHEET</span></div>
          <span className="result-count" aria-live="polite">{count(visible.length)} <span>条配方</span></span>
        </div>
        {!loaded || loadFailed || !visible.length ? <div className="gallery-empty">
          {loadFailed ? <CircleAlert size={28} /> : isFiltered ? <SearchX size={30} /> : <ImagePlus size={30} />}
          <h3>{!loaded ? '正在读取图库…' : loadFailed ? '无法读取本地图库' : isFiltered ? '没有匹配的配方' : '来记录第一条调色配方'}</h3>
          {loadFailed && <button type="button" className="button button-quiet" onClick={() => void load()}>重试</button>}
          {loaded && !loadFailed && (isFiltered ? <button type="button" className="button button-quiet" onClick={() => {
            setSearch(''); runWithViewTransition(() => { setQuery(''); setFilter('all'); }, searchRef.current);
          }}>清除筛选</button> : <button type="button" className="button button-primary" onClick={openNew}><Plus size={16} />新建备忘录</button>)}
        </div> : <div className="memo-grid">
          {visible.map(memo => <MemoCard key={memo.id} memo={memo} onOpen={() => setDetail(memo)} onFavorite={() => void favorite(memo.id)} pending={pendingFavorites.has(memo.id)} />)}
        </div>}
      </section>

      <footer className="site-footer">
        <span><Aperture size={14} /> ColorMemo</span>
        <button type="button" onClick={openNew}>粘贴截图即可开始 <ArrowUpRight size={13} /></button>
      </footer>
    </main>

    {detail && <FollowAlongDialog memo={detail} onClose={() => setDetail(undefined)} onEdit={() => { setWorkbench({ memo: detail, pastedFiles: [] }); setDetail(undefined); }}
      onDelete={async () => { await deleteMemo(detail.id); setMemos(previous => previous.filter(memo => memo.id !== detail.id)); notify('备忘录已删除'); }} notify={notify} />}
    {settingsOpen && <ApiSettingsDialog settings={settings} onSave={next => { saveAISettings(next); setSettings(next); notify('API 设置已保存'); }} onClose={() => setSettingsOpen(false)} />}
    {clearOpen && <DialogShell title="清空备忘录" className="confirm-dialog" dismiss="closerequest" onClose={() => setClearOpen(false)}>
      {close => <><div className="dialog-scroll confirm-body"><p>将从此浏览器删除全部调色备忘录。你可以先在备份菜单中导出一份 JSON 备份。</p></div>
        <footer className="dialog-footer footer-actions"><button type="button" className="button button-quiet" onClick={close}>取消</button><button type="button" className="button button-danger" disabled={busy} onClick={() => void backupAction(async () => {
          await clearAllMemos(); setMemos([]); notify('已清空全部备忘录'); close();
        })}>确认清空</button></footer></>}
    </DialogShell>}
    {workbench && <ImportEditDialog memo={workbench.memo} frameCode={nextFrameCode(memos)} pastedFiles={workbench.pastedFiles} consumePastedFiles={consumePastedFiles}
      settings={settings} onClose={() => setWorkbench(undefined)} onSave={async memo => {
        await saveMemo(memo);
        setMemos(previous => previous.some(item => item.id === memo.id)
          ? previous.map(item => item.id === memo.id ? memo : item)
          : [memo, ...previous]);
        notify('备忘录已保存');
      }} />}
    {toast && <div className={`toast${toast.error ? ' is-error' : ''}`} key={toast.id} role="status">
      {toast.error ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}<span>{toast.text}</span><button type="button" className="icon-button" aria-label="关闭通知" onClick={() => setToast(undefined)}><X size={15} /></button>
    </div>}
  </>;
}
