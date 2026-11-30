import { Aperture, ArrowUpRight, Check, CircleAlert, Film, ImagePlus, LayoutGrid, List, Plus, SearchX, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ApiSettingsDialog } from './components/ApiSettingsDialog';
import { DialogShell } from './components/DialogShell';
import { FilterBar, type CategoryFilter, type GalleryFilter } from './components/FilterBar';
import { FollowAlongDialog } from './components/FollowAlongDialog';
import { HeaderBar, type Theme } from './components/HeaderBar';
import { HeroSplitStage } from './components/HeroSplitStage';
import { ImportEditDialog } from './components/ImportEditDialog';
import { SmartNoteBento } from './components/SmartNoteBento';
import { useSpotlight } from './utils/pointerPosition';
import { InteractiveBackdrop } from './components/InteractiveBackdrop';
import { MemoCard } from './components/MemoCard';
import { SlidingTabs } from './components/SlidingTabs';
import { isVisionReady, loadAISettings, saveAISettings } from './services/aiVision';
import { clearActiveDraft, clearAllMemos, deleteMemo, exportBackupJson, getActiveDraft, getAllMemos, importBackupJson, restoreSeedMemos, saveMemo, toggleFavorite } from './services/db';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo, type ExtractedMemo, type MemoDraft, type StoredImage } from './types/memo';
import { assetUrl, formatMemo, imageFilesFromClipboard, runWithViewTransition } from './utils/webPlatform';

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

interface Workbench { fromClip?: boolean; initialText?: string; isSampleInit?: boolean; draft?: MemoDraft; memo?: ColorMemo; pastedFiles: File[] }
interface Notice { text: string; error: boolean; id: number }
interface ArchiveReceipt { id: string; seq: number }
interface CardHighlight { id: string; seq: number }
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
  const [clipText, setClipText] = useState('');
  const [clipFiles, setClipFiles] = useState<File[]>([]);
  const spotlight = useSpotlight();
  const [demoOpen, setDemoOpen] = useState(false);
  const [favorites, setFavorites] = useState(false);
  const [savedDraft, setSavedDraft] = useState<MemoDraft>();
  const [receipt, setReceipt] = useState<ArchiveReceipt>();
  const [cardHighlight, setCardHighlight] = useState<CardHighlight>();
  const receiptSeq = useRef(0);
  const highlightSeq = useRef(0);
  const lastSaved = receipt ? memos.find(memo => memo.id === receipt.id) : undefined;

  const notify = useCallback((text: string, error = false) => setToast({ text, error, id: ++toastIndex.current }), []);
  const refresh = useCallback(async () => {
    const [allMemos, draft] = await Promise.all([getAllMemos(), getActiveDraft().catch(() => undefined)]);
    setMemos(allMemos);
    setSavedDraft(draft);
  }, []);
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
      : setTimeout(() => setClosingToast(toast.id), 3600);
    return () => clearTimeout(timeout);
  }, [toast, holdToast, closingToast]);

  useEffect(() => {
    if (!cardHighlight) return;
    const timer = setTimeout(() => {
      setCardHighlight(current => current?.seq === cardHighlight.seq ? undefined : current);
    }, 2400);
    return () => clearTimeout(timer);
  }, [cardHighlight]);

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
      const modals = document.querySelectorAll('dialog[open]');
      if (modals.length && !modals[modals.length - 1].classList.contains('edit-dialog')) return;
      event.preventDefault();
      setWorkbench(previous => previous
        ? { ...previous, pastedFiles: [...previous.pastedFiles, ...files] }
        : { fromClip: true, initialText: clipText, pastedFiles: [...clipFiles, ...files] });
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
  }, [clipFiles, clipText]);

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

  function openClip() {
    setWorkbench({ fromClip: true, initialText: clipText, pastedFiles: [...clipFiles] });
  }
  async function saveAutoClipped(result: ExtractedMemo & { images: StoredImage[]; usedAI: boolean; aiWarning?: string }) {
    const { coverImageIndex, usedAI, aiWarning, ...data } = result;
    const now = new Date().toISOString();
    const saved = await saveMemo({
      ...data,
      id: crypto.randomUUID(),
      frameCode: '',
      coverImageId: data.images[coverImageIndex]?.id ?? data.images[0]?.id ?? '',
      favorite: false,
      createdAt: now,
      updatedAt: now,
    });
    const seq = ++receiptSeq.current;
    const paramCount = saved.groups.reduce((sum, group) => sum + group.params.length, 0);
    setMemos(previous => [saved, ...previous]);
    setReceipt({ id: saved.id, seq });
    setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false);
    setClipText(''); setClipFiles([]);
    notify(
      aiWarning
        ? `已归入「${STYLE_CATEGORY_META[saved.category].label}」（${aiWarning}）`
        : `${usedAI ? '千问 3.8 已识别并' : '已'}归入「${STYLE_CATEGORY_META[saved.category].label}」· 提取 ${paramCount} 项参数`,
    );
    requestAnimationFrame(() => document.querySelector('.saved-receipt')?.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant',
    }));
  }
  const openNew = openClip;
  const stats = [['配方归档', memos.length], ['风格分类', new Set(memos.map(m => m.category)).size], ['灵感收藏', memos.filter(m => m.favorite).length]] as const;

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = memos.filter(memo => (category === 'all' || category === memo.category) &&
    (!favorites || memo.favorite) && (filter === 'all' || memo.sourceApp === filter) && matches(memo, terms));
  const isFiltered = favorites || filter !== 'all' || category !== 'all' || Boolean(query.trim());


  return <>
    <InteractiveBackdrop />
    <HeaderBar theme={theme} counts={{total: memos.length, categories: new Set(memos.map(m => m.category)).size, favorites: memos.filter(m => m.favorite).length}} visionConfigured={isVisionReady(settings)} onDemo={() => setDemoOpen(true)} onLibrary={() => { searchRef.current?.focus({preventScroll:true}); document.getElementById('library')?.scrollIntoView({ block: 'start' }); }} onTheme={toggleTheme} onNew={openNew} onSettings={() => setSettingsOpen(true)} busy={busy}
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
        <SmartNoteBento
          text={clipText}
          files={clipFiles}
          settings={settings}
          onText={setClipText}
          onFiles={setClipFiles}
          onOpen={openClip}
          onAutoSave={saveAutoClipped}
          onSample={text => setWorkbench({ initialText: text, isSampleInit: true, pastedFiles: [] })}
          draft={savedDraft}
          onResumeDraft={() => savedDraft && setWorkbench({ draft: savedDraft, pastedFiles: [] })}
          onDiscardDraft={() => { void clearActiveDraft().catch(() => {}); setSavedDraft(undefined); notify('已清除未完草稿'); }}
        />
      </div>

      <section id="library" className="contact-sheet" aria-labelledby="contact-title">
        <header className="library-masthead">
          <div className="sheet-title-lockup mixed-type"><h2 id="contact-title">我的配方<span> / 精选印相集</span></h2>
            <p lang="en">Curated Contact Prints</p>
          </div>
          <button type="button" className="sample-fan" onClick={() => setDemoOpen(true)}>
            <span className="fan-prints" aria-hidden="true">{['tokyo-neon', 'golden-cafe', 'kamakura-daylight'].map(name => <i key={name}><img alt="" src={assetUrl(`samples/${name}.jpg`)} /></i>)}</span>
            <span>调色效果演示 <ArrowUpRight size={15} /></span>
          </button>
        </header>
        <FilterBar value={filter} category={category} favorites={favorites} onFavorites={() => runWithViewTransition(() => setFavorites(current => !current))}
          onChange={next => runWithViewTransition(() => setFilter(next))}
          onCategory={next => runWithViewTransition(() => setCategory(next))}
          search={search} onSearch={setSearch} searchRef={searchRef} />
        {lastSaved && receipt && <div key={receipt.seq} className="saved-receipt" role="status"><Check size={19} /><div><strong>已保存 · {lastSaved.title}</strong><small>{STYLE_CATEGORY_META[lastSaved.category].label} · {lastSaved.groups.reduce((n, g) => n + g.params.length, 0)} 项参数</small></div>
          <span className="archive-stamp mono" aria-label={`归档编号 ${lastSaved.frameCode}`}>
            <i>ARCHIVED</i>
            <b>{lastSaved.frameCode}</b>
          </span>
          <button type="button" onClick={() => {
            const targetId = lastSaved.id;
            const seq = ++highlightSeq.current;
            setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false);
            setCardHighlight({ id: targetId, seq });
            requestAnimationFrame(() => {
              const target = document.getElementById('recipe-' + targetId);
              target?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant' });
              target?.focus({ preventScroll: true });
            });
          }}>在配方库查看</button>
          <button type="button" onClick={() => setDetail(lastSaved)}>查看参数</button>
          <button type="button" onClick={() => setWorkbench({memo: lastSaved, pastedFiles: []})}>编辑</button>
          <button type="button" aria-label="收起保存反馈" onClick={() => setReceipt(undefined)}><X size={15} /></button></div>}
        <div className="sheet-heading">
          <h2 className="result-count" aria-live="polite"><Film size={16} />{isFiltered ? '搜索与筛选结果' : '最近配方'} <b>{formatCount(visible.length)}</b></h2>
          <SlidingTabs label="视图密度" value={density} options={densityOptions} onChange={next => {
            if (next !== density) runWithViewTransition(() => setDensity(next));
          }} />
        </div>
        {!loaded || loadFailed || !visible.length ? <div className="gallery-empty">
          {loadFailed ? <CircleAlert size={28} /> : isFiltered ? <SearchX size={30} /> : <ImagePlus size={30} />}
          <h3>{!loaded ? '正在读取图库…' : loadFailed ? '无法读取本地图库' : isFiltered ? '没有匹配的配方' : '来记录第一条调色配方'}</h3>
          {loadFailed && <button type="button" className="button button-quiet" onClick={() => void load()}>重试</button>}
          {loaded && !loadFailed && (isFiltered ? <button type="button" className="button button-quiet" onClick={() => {
            setSearch(''); runWithViewTransition(() => { setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false); }, searchRef.current);
          }}>清除筛选</button> : <button type="button" className="button button-primary" onClick={openNew}><Plus size={16} />新建配方</button>)}
        </div> : <div className="memo-grid" data-density={density} data-featured={visible.length >= 3 ? '' : undefined} data-entering={enteringGallery ? '' : undefined}>
          {visible.map((memo, index) => <MemoCard key={memo.id} memo={memo} index={index} highlightSeq={cardHighlight?.id === memo.id ? cardHighlight.seq : undefined} onOpen={() => setDetail(memo)} onCopy={() => void copyRecipe(memo)}
            onFavorite={() => void favorite(memo.id)} pending={pendingFavorites.has(memo.id)} />)}
        </div>}
      </section>

      <footer className="site-footer">
        <span><Aperture size={14} /> ColorMemo</span>
        <button type="button" onClick={openNew}>粘贴截图即可开始 <ArrowUpRight size={13} /></button>
      </footer>
    </main>

    {demoOpen && <DialogShell title="调色效果演示" className="demo-dialog" onClose={() => setDemoOpen(false)}>
      {() => <div className="dialog-scroll"><HeroSplitStage /><p className="demo-tip">拖动分界线比较色调，打开底片放大镜可以查看照片细节。</p></div>}
    </DialogShell>}
    {detail && <FollowAlongDialog memo={detail} onClose={() => setDetail(undefined)} onEdit={() => { setWorkbench({ memo: detail, pastedFiles: [] }); setDetail(undefined); }}
      onDelete={async () => { await deleteMemo(detail.id); setMemos(previous => previous.filter(memo => memo.id !== detail.id)); notify('备忘录已删除'); }} />}
    {settingsOpen && <ApiSettingsDialog settings={settings} onSave={next => { saveAISettings(next); setSettings(next); notify('API 设置已保存'); }} onClose={() => setSettingsOpen(false)} />}
    {clearOpen && <DialogShell title="清空备忘录" className="confirm-dialog" dismiss="closerequest" onClose={() => setClearOpen(false)}>
      {close => <><div className="dialog-scroll confirm-body"><p>将从此浏览器删除全部调色备忘录。你可以先在备份菜单中导出一份 JSON 备份。</p></div>
        <footer className="dialog-footer footer-actions"><button type="button" className="button button-quiet" onClick={close}>取消</button><button type="button" className="button button-danger" disabled={busy} onClick={() => void backupAction(async () => {
          await clearAllMemos(); setMemos([]); setSavedDraft(undefined); setReceipt(undefined); notify('已清空全部备忘录'); close();
        })}>确认清空</button></footer></>}
    </DialogShell>}
    {workbench && <ImportEditDialog initialText={workbench.initialText} isSampleInit={workbench.isSampleInit} draft={workbench.draft} memo={workbench.memo} pastedFiles={workbench.pastedFiles} consumePastedFiles={consumePastedFiles}
      settings={settings} onDraftChange={setSavedDraft} onClose={() => setWorkbench(undefined)} onSave={async memo => {
        const saved = await saveMemo(memo);
        const seq = ++receiptSeq.current;
        setMemos(previous => previous.some(item => item.id === saved.id)
          ? previous.map(item => item.id === saved.id ? saved : item)
          : [saved, ...previous]);
        setReceipt({ id: saved.id, seq });
        setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false);
        if (workbench.fromClip || workbench.draft) { setClipText(''); setClipFiles([]); }
        requestAnimationFrame(() => document.querySelector('.saved-receipt')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant' }));
      }} />}
    {toast && <div className={`toast${toast.error ? ' is-error' : ''}`} key={toast.id} data-closing={closingToast === toast.id ? '' : undefined}
      onMouseEnter={() => setHoldToast(true)} onMouseLeave={() => setHoldToast(false)}
      onFocus={() => setHoldToast(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHoldToast(false); }}>
      <div className="island-status" role="status">
        <span className="island-icon">{toast.error ? <CircleAlert size={17} /> : <Check size={17} />}</span>
        <span>{toast.text}</span>
      </div>
      <button type="button" className="island-dismiss" aria-label="关闭通知" onClick={() => { setHoldToast(false); setClosingToast(toast.id); }}><X size={15} /></button>
    </div>}
  </>;
}
