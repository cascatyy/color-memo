import { Aperture, ArrowUpRight, Check, CircleAlert, Film, ImagePlus, LayoutGrid, List, Plus, SearchX, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ApiSettingsDialog } from './components/ApiSettingsDialog';
import { DialogShell } from './components/DialogShell';
import { FilterBar, type CategoryFilter, type GalleryFilter } from './components/FilterBar';
import { FollowAlongDialog } from './components/FollowAlongDialog';
import { HeaderBar, type Theme } from './components/HeaderBar';
import { HeroSplitStage } from './components/HeroSplitStage';
import { ImportEditDialog } from './components/ImportEditDialog';
import { InteractiveBackdrop } from './components/InteractiveBackdrop';
import { MemoCard } from './components/MemoCard';
import { SlidingTabs } from './components/SlidingTabs';
import { SmartNoteBento } from './components/SmartNoteBento';
import { loadAISettings, saveAISettings } from './services/aiVision';
import { clearAllMemos, deleteMemo, exportBackupJson, getAllMemos, importBackupJson, restoreSeedMemos, saveMemo, toggleFavorite } from './services/db';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo, type ExtractedMemo, type StoredImage } from './types/memo';
import { useSpotlight } from './utils/pointerPosition';
import { formatMemo, imageFilesFromClipboard, runWithViewTransition } from './utils/webPlatform';

const THEME_KEY = 'colormemo-theme';

function loadTheme(): Theme {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; }
  catch { return 'light'; }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function matches(memo: ColorMemo, terms: string[]) {
  if (!terms.length) return true;
  const searchable = [memo.title, memo.frameCode, memo.note, SOURCE_APP_META[memo.sourceApp].label, STYLE_CATEGORY_META[memo.category].label,
    ...memo.tags, ...memo.groups.flatMap(group => [group.groupName, ...group.params.flatMap(param => [param.key, param.value])]),
  ].join(' ').toLowerCase();
  return terms.every(term => searchable.includes(term));
}

interface Workbench { memo?: ColorMemo; pastedFiles: File[] }
interface Notice { text: string; error: boolean; id: number; memo?: ColorMemo }
const densityOptions = [
  { id: 'comfortable', label: <><LayoutGrid size={15} /><span>画报特辑</span></>, title: '画报特辑' },
  { id: 'compact', label: <><List size={16} /><span>紧凑底片</span></>, title: '紧凑底片' },
] as const;
const formatCount = (value: number) => String(value).padStart(2, '0');

function AnimatedCount({ value }: { value: number }) {
  const number = useRef<HTMLElement>(null);
  const shown = useRef(0);
  useLayoutEffect(() => {
    const element = number.current;
    if (!element) return;
    const from = shown.current;
    const show = (count: number) => { shown.current = count; element.textContent = formatCount(count); };
    if (from === value || !matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      show(value);
      return;
    }
    const started = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 420);
      show(Math.round(from + (value - from) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <><strong ref={number} aria-hidden="true" /><span className="sr-only">{value}</span></>;
}

export default function App() {
  const [memos, setMemos] = useState<ColorMemo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [enteringGallery, setEnteringGallery] = useState(true);
  const [theme, setTheme] = useState(loadTheme);
  const [settings, setSettings] = useState(loadAISettings);
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<ColorMemo>();
  const [workbench, setWorkbench] = useState<Workbench>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingFavorites, setPendingFavorites] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<Notice>();
  const [closingToast, setClosingToast] = useState<number>();
  const [holdToast, setHoldToast] = useState(false);
  const toastIndex = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const backupBusy = useRef(false);
  const favoriteQueue = useRef(new Set<string>());
  const spotlight = useSpotlight();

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
    if (!loaded || !enteringGallery) return;
    const timeout = setTimeout(() => setEnteringGallery(false), 1000);
    return () => clearTimeout(timeout);
  }, [loaded, enteringGallery]);
  useEffect(() => {
    if (!toast || (holdToast && closingToast !== toast.id)) return;
    const timeout = closingToast === toast.id
      ? setTimeout(() => setToast(current => current?.id === toast.id ? undefined : current), 280)
      : setTimeout(() => setClosingToast(toast.id), toast.memo ? 9000 : 3600);
    return () => clearTimeout(timeout);
  }, [toast, holdToast, closingToast]);

  useEffect(() => {
    if (search === query) return;
    const timer = setTimeout(() => runWithViewTransition(() => setQuery(search)), 140);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const clipboard = event.clipboardData;
      if (event.defaultPrevented || !clipboard) return;
      const files = imageFilesFromClipboard(clipboard);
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
    const next = theme === 'dark' ? 'light' : 'dark';
    runWithViewTransition(() => {
      applyTheme(next);
      setTheme(next);
      try { localStorage.setItem(THEME_KEY, next); }
      catch { notify('浏览器无法保存主题偏好。', true); }
    }, null, true);
  }

  async function saveSocialMemo(result: ExtractedMemo & { images: StoredImage[] }) {
    const { coverImageIndex, ...data } = result;
    const now = new Date().toISOString();
    const memo = await saveMemo({
      ...data, id: crypto.randomUUID(), frameCode: '',
      coverImageId: data.images[coverImageIndex]?.id ?? data.images[0]?.id ?? '',
      favorite: false, createdAt: now, updatedAt: now,
    });
    const count = memo.groups.reduce((total, group) => total + group.params.length, 0);
    runWithViewTransition(() => {
      setMemos(previous => [memo, ...previous]);
      setCategory(memo.category);
      setFilter('all');
      setSearch(''); setQuery('');
      setToast({ text: `已归入「${STYLE_CATEGORY_META[memo.category].label}」 · 提取 ${count} 项参数`, error: false, id: ++toastIndex.current, memo });
    });
  }

  async function copyRecipe(memo: ColorMemo) {
    try {
      await navigator.clipboard.writeText(formatMemo(memo));
      notify('已复制调色配方');
    } catch {
      notify('无法访问剪贴板，请检查浏览器权限。', true);
    }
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
  const visible = memos.filter(memo => (category === 'all' || category === memo.category) &&
    (filter === 'all' || (filter === 'favorites' ? memo.favorite : memo.sourceApp === filter)) && matches(memo, terms));
  const isFiltered = filter !== 'all' || category !== 'all' || Boolean(query.trim());
  const stats = [['配方归档', memos.length], ['风格分类', new Set(memos.map(memo => memo.category)).size], ['灵感收藏', favoriteCount]] as const;

  return <>
    <InteractiveBackdrop />
    <HeaderBar theme={theme} hasApiKey={Boolean(settings.apiKey.trim())} onTheme={toggleTheme} onNew={openNew} onSettings={() => setSettingsOpen(true)} busy={busy}
      onExport={exportBackup} onImport={() => importRef.current?.click()} onClear={() => setClearOpen(true)}
      onRestore={() => void backupAction(async () => { const restored = await restoreSeedMemos(); await refresh(); notify(restored ? `已恢复 ${restored} 条示例配方` : '示例配方已齐全'); })} />
    <input type="file" ref={importRef} accept=".json,application/json" hidden onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) void backupAction(async () => { const imported = await importBackupJson(file); await refresh(); notify(`已导入 ${imported} 条备忘录`); });
    }} />

    <main className="shell main-shell">
      <div className="hero-grid" {...spotlight}>
        <div className="spotlight-blueprint" aria-hidden="true" />
        <section className="archive-hero print-enter" aria-labelledby="archive-title">
          <div className="hero-copy">
            <p className="eyebrow issue-kicker"><span>№ 01</span><span>EDITORIAL COLOR ARCHIVE &amp; RECIPE CLIPPER</span></p>
            <h1 id="archive-title" className="hero-headline mixed-type">
              <span className="hero-line"><span className="serif-light">把散落的</span> <strong className="serif-black highlight-brush">光影配方
                <svg viewBox="0 0 240 17" preserveAspectRatio="none" aria-hidden="true">
                  <path pathLength="1" d="M3 13C56 5 145 0 236 5M54 14c46-5 109-9 161-6" />
                </svg>
              </strong></span>
              <span className="hero-line hero-line-sub"><em className="en-italic" lang="en">Pinned as</em> <span className="serif-bold">一册私人暗房画报。</span></span>
            </h1>
          </div>
          <HeroSplitStage />
          <dl className="archive-stats print-enter" aria-label="图库统计" style={{ '--stagger': 2 } as CSSProperties}>
            {stats.map(([label, value]) => <div className="stat" key={label}><dt>{label}</dt><dd><AnimatedCount value={value} /></dd></div>)}
          </dl>
        </section>
        <SmartNoteBento settings={settings} onSave={saveSocialMemo} />
      </div>

      <section className="contact-sheet" aria-labelledby="contact-title">
        <div className="sheet-heading">
          <div className="sheet-title-lockup mixed-type">
            <div className="sheet-title-line"><h2 id="contact-title">精选印相集</h2><span className="result-count" aria-live="polite"><Film size={14} />{formatCount(visible.length)} 条配方</span></div>
            <p lang="en">Curated Contact Prints</p>
          </div>
          <SlidingTabs label="视图密度" value={density} options={densityOptions} onChange={next => {
            if (next !== density) runWithViewTransition(() => setDensity(next));
          }} />
        </div>
        <FilterBar value={filter} category={category}
          onChange={next => { if (next !== filter) runWithViewTransition(() => setFilter(next)); }}
          onCategory={next => { if (next !== category) runWithViewTransition(() => setCategory(next)); }}
          search={search} onSearch={setSearch} searchRef={searchRef} />
        {!loaded || loadFailed || !visible.length ? <div className="gallery-empty">
          {loadFailed ? <CircleAlert size={28} /> : isFiltered ? <SearchX size={30} /> : <ImagePlus size={30} />}
          <h3>{!loaded ? '正在读取图库…' : loadFailed ? '无法读取本地图库' : isFiltered ? '没有匹配的配方' : '来记录第一条调色配方'}</h3>
          {loadFailed && <button type="button" className="button button-quiet" onClick={() => void load()}>重试</button>}
          {loaded && !loadFailed && (isFiltered ? <button type="button" className="button button-quiet" onClick={() => {
            setSearch(''); runWithViewTransition(() => { setQuery(''); setFilter('all'); setCategory('all'); }, searchRef.current);
          }}>清除筛选</button> : <button type="button" className="button button-primary" onClick={openNew}><Plus size={16} />新建备忘录</button>)}
        </div> : <div className="memo-grid" data-density={density} data-featured={visible.length >= 3 ? '' : undefined} data-entering={enteringGallery ? '' : undefined}>
          {visible.map((memo, index) => <MemoCard key={memo.id} memo={memo} index={index} onOpen={() => setDetail(memo)} onCopy={() => void copyRecipe(memo)}
            onFavorite={() => void favorite(memo.id)} pending={pendingFavorites.has(memo.id)} />)}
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
    {workbench && <ImportEditDialog memo={workbench.memo} pastedFiles={workbench.pastedFiles} consumePastedFiles={consumePastedFiles}
      settings={settings} onClose={() => setWorkbench(undefined)} onSave={async memo => {
        const saved = await saveMemo(memo);
        runWithViewTransition(() => {
          setMemos(previous => previous.some(item => item.id === saved.id)
            ? previous.map(item => item.id === saved.id ? saved : item)
            : [saved, ...previous]);
          if (category === workbench.memo?.category && category !== saved.category) setCategory(saved.category);
        });
        notify('备忘录已保存');
      }} />}
    {toast && <div className={`toast${toast.error ? ' is-error' : ''}`} key={toast.id} data-closing={closingToast === toast.id ? '' : undefined}
      onMouseEnter={() => setHoldToast(true)} onMouseLeave={() => setHoldToast(false)}
      onFocus={() => setHoldToast(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHoldToast(false); }}>
      <div className="island-status" role="status">
        <span className="island-icon">{toast.error ? <CircleAlert size={17} /> : <Check size={17} />}</span>
        <span>{toast.text}</span>
      </div>
      {toast.memo && <div className="island-actions">
        <button type="button" onClick={() => { setHoldToast(false); setClosingToast(toast.id); setDetail(toast.memo); }}>立即跟调</button>
        <button type="button" onClick={() => { setHoldToast(false); setClosingToast(toast.id); setWorkbench({ memo: toast.memo, pastedFiles: [] }); }}>编辑微调</button>
      </div>}
      <button type="button" className="island-dismiss" aria-label="关闭通知" onClick={() => { setHoldToast(false); setClosingToast(toast.id); }}><X size={15} /></button>
    </div>}
  </>;
}
