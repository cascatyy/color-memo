import { Aperture, Check, CircleAlert, Columns2, Download, Film, ImagePlus, LayoutGrid, List, Moon, Plus, Scissors, SearchX, SlidersHorizontal, Sun, TableCellsSplit, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ApiSettingsDialog } from './components/ApiSettingsDialog';
import { CommandPaletteDialog, commandShortcut, type PaletteAction } from './components/CommandPaletteDialog';
import { DialogShell } from './components/DialogShell';
import { FilmRollEditor, FilmRollShelf } from './components/FilmRollShelf';
import { FilmTelemetryRibbon } from './components/FilmTelemetryRibbon';
import { FilterBar, type CategoryFilter, type GalleryFilter, type SortOrder } from './components/FilterBar';
import { FollowAlongDialog, type FollowTab } from './components/FollowAlongDialog';
import { HeaderBar, type Theme } from './components/HeaderBar';
import { HeroSplitStage, type HeroSceneMeta } from './components/HeroSplitStage';
import { ImportEditDialog } from './components/ImportEditDialog';
import { SmartNoteBento, useClipper } from './components/SmartNoteBento';
import { LightTableDesk } from './components/LightTableDesk';
import { isSfxEnabled, playDetentTick, playShutterClack, setSfxEnabled } from './utils/darkroomAudio';
import { useSpotlight } from './utils/pointerPosition';
import { useLiquidType } from './utils/liquidType';
import { InteractiveBackdrop } from './components/InteractiveBackdrop';
import { MemoCard } from './components/MemoCard';
import { RecipeCompareDialog, RecipePreview } from './components/RecipeCompareDialog';
import { SlidingTabs } from './components/SlidingTabs';
import { isVisionReady, loadAISettings, saveAISettings } from './services/aiVision';
import { assignMemoRoll, clearActiveDraft, clearAllMemos, deleteMemo, deleteProof, deleteRoll, exportBackupJson, getActiveDraft, getGallerySnapshot,
  importBackupJson, restoreSeedMemos, saveMemo, saveProof, saveRoll, toggleFavorite } from './services/db';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo, type ExtractedMemo, type FilmRoll, type GradingProof, type MemoDraft, type StoredImage, type StyleCategory } from './types/memo';
import { closeTopLayer, downloadBlob, formatMemo, imageFilesFromClipboard, runWithViewTransition, sampleThumbUrl } from './utils/webPlatform';
import { readFollowProgress } from './utils/followProgress';

const THEME_KEY = 'colormemo-theme';

function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Keep the Darkroom default when storage is unavailable.
  }
  return 'dark';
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
interface Notice { text: string; error: boolean; id: number; action?: { label: string; onAction: () => void } }
interface ArchiveReceipt { id: string; seq: number }
interface CardHighlight { id: string; seq: number; restored?: boolean }
const densityOptions = [
  { id: 'comfortable', label: <><LayoutGrid size={15} /><span>画报特辑</span></>, title: '画报特辑' },
  { id: 'compact', label: <><List size={16} /><span>紧凑底片</span></>, title: '紧凑底片' },
  { id: 'lighttable', label: <><TableCellsSplit size={15} /><span>灯箱桌台</span></>, title: '灯箱桌台' },
] as const;
const formatCount = (value: number) => String(value).padStart(2, '0');
const countParams = (memo: ColorMemo) => memo.groups.reduce((sum, group) => sum + group.params.length, 0);
const newestFirst = (a: ColorMemo, b: ColorMemo) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.frameCode.localeCompare(b.frameCode);
const searchTerms = (value: string) => value.trim().toLowerCase().split(/\s+/).filter(Boolean);
const compareSlot = (ids: string[], id: string) => ids[0] === id ? 'A' : ids[1] === id ? 'B' : undefined;

function scrollToLibrary() {
  document.getElementById('library')?.scrollIntoView({
    block: 'start',
    behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant',
  });
}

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
  const [rolls, setRolls] = useState<FilmRoll[]>([]);
  const [selectedRollId, setSelectedRollId] = useState<string>();
  const [proofs, setProofs] = useState<ReadonlyMap<string, GradingProof>>(() => new Map());
  const [rollEditor, setRollEditor] = useState<{ roll?: FilmRoll }>();
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [enteringGallery, setEnteringGallery] = useState(true);
  const [theme, setTheme] = useState(loadTheme);
  const [settings, setSettings] = useState(loadAISettings);
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [density, setDensity] = useState<(typeof densityOptions)[number]['id']>('comfortable');
  const [sfx, setSfx] = useState(isSfxEnabled);
  const [sceneColor, setSceneColor] = useState<string>();
  const [activeScene, setActiveScene] = useState<{ rebate: string; label: string }>({ rebate: 'PORTRA 400 · 25A', label: '琥珀咖啡' });
  const [hoverColor, setHoverColor] = useState<{ id: string; hex: string }>();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<ColorMemo>();
  const [followTab, setFollowTab] = useState<FollowTab>('checklist');
  const [followArchive, setFollowArchive] = useState(false);
  const [followRevision, setFollowRevision] = useState(0);
  const [commandOpen, setCommandOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [workbench, setWorkbench] = useState<Workbench>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingFavorites, setPendingFavorites] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<Notice>();
  const [closingToast, setClosingToast] = useState<number>();
  const [holdToast, setHoldToast] = useState(false);
  const toastIndex = useRef(0);
  const toastRef = useRef<HTMLDivElement>(null);
  const toastPreviousFocus = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const backupBusy = useRef(false);
  const favoriteQueue = useRef(new Set<string>());
  const [clipText, setClipText] = useState('');
  const [clipFiles, setClipFiles] = useState<File[]>([]);
  const [fileDrag, setFileDrag] = useState(false);
  const spotlight = useSpotlight();
  const liquidWordmark = useLiquidType<HTMLSpanElement>();
  const [demoOpen, setDemoOpen] = useState(false);
  const [favorites, setFavorites] = useState(false);
  const [savedDraft, setSavedDraft] = useState<MemoDraft>();
  const [receipt, setReceipt] = useState<ArchiveReceipt>();
  const [cardHighlight, setCardHighlight] = useState<CardHighlight>();
  const receiptSeq = useRef(0);
  const highlightSeq = useRef(0);
  const revealedRestore = useRef(0);
  const lastSaved = receipt ? memos.find(memo => memo.id === receipt.id) : undefined;
  const clipper = useClipper({ text: clipText, files: clipFiles, settings, onText: setClipText, onFiles: setClipFiles, onAutoSave: saveAutoClipped });
  const modalOpen = Boolean(commandOpen || compareOpen || demoOpen || detail || settingsOpen || clearOpen || workbench || rollEditor);

  const restoreToastFocus = useCallback(() => {
    if (!toastRef.current?.contains(document.activeElement)) return;
    const previous = toastPreviousFocus.current;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
    if (toastRef.current.contains(document.activeElement)) searchRef.current?.focus({ preventScroll: true });
  }, []);

  const notify = useCallback((text: string, error = false, action?: Notice['action']) => {
    restoreToastFocus();
    setHoldToast(false);
    setToast({ text, error, action, id: ++toastIndex.current });
    (document as Document & { ariaNotify?: (msg: string) => void }).ariaNotify?.(action ? `${text}，有可用操作` : text);
  }, [restoreToastFocus]);
  const refresh = useCallback(async () => {
    const [gallery, draft] = await Promise.all([getGallerySnapshot(), getActiveDraft().catch(() => undefined)]);
    setMemos(gallery.memos);
    setRolls(gallery.rolls);
    setProofs(new Map(gallery.proofs.map(proof => [proof.memoId, proof])));
    setSelectedRollId(id => gallery.rolls.some(roll => roll.id === id) ? id : undefined);
    setSavedDraft(draft);
  }, []);
  const load = useCallback(async () => {
    setLoadFailed(false);
    setLoadError('');
    setLoaded(false);
    try { await refresh(); }
    catch (error) {
      setLoadFailed(true);
      setLoadError(error instanceof Error ? error.message : '');
    }
    finally { setLoaded(true); }
  }, [refresh]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => { if (modalOpen) setFileDrag(false); }, [modalOpen]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (event.repeat) return;
      const palette = document.querySelector<HTMLDialogElement>('.command-dialog[open]');
      if (palette) void closeTopLayer(palette);
      else if (!modalOpen && !document.querySelector('dialog[open], dialog[data-closing]')) setCommandOpen(true);
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [modalOpen]);

  useEffect(() => {
    const existing = new Set(memos.map(memo => memo.id));
    setCompareIds(ids => ids.every(id => existing.has(id)) ? ids : ids.filter(id => existing.has(id)));
  }, [memos]);
  useEffect(() => {
    if (!loaded || !enteringGallery) return;
    const timeout = setTimeout(() => setEnteringGallery(false), 1000);
    return () => clearTimeout(timeout);
  }, [loaded, enteringGallery]);
  useEffect(() => {
    if (!toast || (holdToast && closingToast !== toast.id)) return;
    const timeout = closingToast === toast.id
      ? setTimeout(() => setToast(current => current?.id === toast.id ? undefined : current), 280)
      : setTimeout(() => setClosingToast(toast.id), toast.action ? 5500 : 3600);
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
    const canImportScreenshots = () => !document.querySelector('dialog[open]:not(.edit-dialog), dialog[data-closing]');
    const isOverClipper = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('#clipper'));
    const importScreenshots = (files: File[]) => {
      setWorkbench(previous => previous
        ? { ...previous, pastedFiles: [...previous.pastedFiles, ...files] }
        : { fromClip: true, initialText: clipText, pastedFiles: [...clipFiles, ...files] });
    };
    let dragTimer: number | undefined;
    const clearDrag = () => { clearTimeout(dragTimer); setFileDrag(false); };
    const overFiles = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      if (!transfer?.types.includes('Files')) return false;
      const items = Array.from(transfer.items);
      return !items.length || items.some(item => item.kind === 'file' && (!item.type || item.type.startsWith('image/')));
    };
    const showDrop = () => {
      if (document.querySelector('dialog[open], dialog[data-closing]')) { clearDrag(); return; }
      setFileDrag(true);
      clearTimeout(dragTimer);
      dragTimer = window.setTimeout(clearDrag, 900);
    };
    const paste = (event: ClipboardEvent) => {
      const clipboard = event.clipboardData;
      if (event.defaultPrevented || !clipboard || !canImportScreenshots()) return;
      const files = imageFilesFromClipboard(clipboard);
      if (!files.length) return;
      event.preventDefault();
      importScreenshots(files);
    };
    const dragover = (event: DragEvent) => {
      if (event.defaultPrevented || !overFiles(event) || !event.dataTransfer) return;
      if (isOverClipper(event.target)) { clearDrag(); return; }
      event.preventDefault();
      event.dataTransfer.dropEffect = canImportScreenshots() ? 'copy' : 'none';
      showDrop();
    };
    const dragenter = (event: DragEvent) => {
      if (!overFiles(event)) return;
      if (isOverClipper(event.target)) { clearDrag(); return; }
      showDrop();
    };
    const dragleave = (event: DragEvent) => {
      if (!event.relatedTarget && (event.target === document.documentElement || event.target === document.body ||
        event.clientX <= 0 || event.clientY <= 0 || event.clientX >= innerWidth || event.clientY >= innerHeight)) clearDrag();
    };
    const drop = (event: DragEvent) => {
      clearDrag();
      if (event.defaultPrevented || !event.dataTransfer) return;
      const files = Array.from(event.dataTransfer.files).filter(file => file.type.startsWith('image/'));
      if (!files.length) return;
      event.preventDefault();
      if (canImportScreenshots()) importScreenshots(files);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clearDrag();
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || event.isComposing ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement &&
          (event.target.matches('input, textarea, select') || event.target.isContentEditable))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('paste', paste);
    window.addEventListener('dragenter', dragenter);
    window.addEventListener('dragleave', dragleave);
    window.addEventListener('dragover', dragover);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('blur', clearDrag);
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('paste', paste);
      window.removeEventListener('dragenter', dragenter);
      window.removeEventListener('dragleave', dragleave);
      window.removeEventListener('dragover', dragover);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('blur', clearDrag);
      window.removeEventListener('keydown', keydown);
      clearTimeout(dragTimer);
    };
  }, [clipFiles, clipText]);

  const consumePastedFiles = useCallback((count: number) => {
    setWorkbench(previous => previous && { ...previous, pastedFiles: previous.pastedFiles.slice(count) });
  }, []);

  function toggleTheme(origin?: { x: number; y: number }) {
    const next = theme === 'dark' ? 'light' : 'dark';
    const root = document.documentElement;
    if (origin) {
      root.style.setProperty('--iris-x', `${origin.x}px`);
      root.style.setProperty('--iris-y', `${origin.y}px`);
    } else {
      root.style.removeProperty('--iris-x');
      root.style.removeProperty('--iris-y');
    }
    playDetentTick(next === 'dark' ? 0.82 : 1.14);
    runWithViewTransition(() => {
      applyTheme(next);
      setTheme(next);
      try { localStorage.setItem(THEME_KEY, next); }
      catch { notify('浏览器无法保存主题偏好。', true); }
    }, null, true);
  }

  const handleSceneChange = useCallback((scene: HeroSceneMeta, userInitiated: boolean) => {
    setSceneColor(scene.color);
    setActiveScene({ rebate: scene.rebate, label: scene.label });
    if (userInitiated) liquidWordmark.pulse(13);
  }, [liquidWordmark.pulse]);

  function toggleSfx() {
    const next = !sfx;
    setSfxEnabled(next);
    setSfx(next);
    if (next) playDetentTick(1.16);
  }

  const setRecipeMood = useCallback((id: string, hex?: string) => {
    setHoverColor(current => hex ? (current?.id === id ? current : { id, hex }) : current?.id === id ? undefined : current);
  }, []);

  function notifyClipboardError() {
    notify('无法访问剪贴板，请检查浏览器权限。', true);
  }

  async function copyRecipe(memo: ColorMemo) {
    try {
      await navigator.clipboard.writeText(formatMemo(memo));
      notify('已复制调色配方');
    } catch {
      notifyClipboardError();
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
      downloadBlob(file, file.name);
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
    playShutterClack();
    const seq = ++receiptSeq.current;
    const paramCount = saved.groups.reduce((sum, group) => sum + group.params.length, 0);
    setMemos(previous => [saved, ...previous]);
    setReceipt({ id: saved.id, seq });
    setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false); setSelectedRollId(undefined);
    setClipText(current => current === clipText ? '' : current);
    setClipFiles(current => current === clipFiles ? [] : current);
    notify(
      aiWarning
        ? `已归入「${STYLE_CATEGORY_META[saved.category].label}」（${aiWarning}）`
        : `${usedAI ? '已识别并' : '已'}归入「${STYLE_CATEGORY_META[saved.category].label}」，提取 ${paramCount} 项参数`,
    );
    requestAnimationFrame(() => {
      if (!document.querySelector('dialog[open]')) document.querySelector('.saved-receipt')?.scrollIntoView({
        block: 'center',
        behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant',
      });
    });
  }
  const openNew = openClip;
  const categoryCount = new Set(memos.map(m => m.category)).size;
  const favoriteCount = memos.filter(m => m.favorite).length;
  const stats = [
    ['recipes', '配方', memos.length],
    ['styles', '风格', categoryCount],
    ['favorites', '收藏', favoriteCount],
  ] as const;

  const { visible, styleCounts, styleTotal } = useMemo(() => {
    const terms = searchTerms(query);
    const candidates = memos.filter(memo => (!favorites || memo.favorite) &&
      (!selectedRollId || memo.rollId === selectedRollId) &&
      (filter === 'all' || memo.sourceApp === filter) && matches(memo, terms));
    const counts = new Map<StyleCategory, number>();
    for (const memo of candidates) counts.set(memo.category, (counts.get(memo.category) ?? 0) + 1);
    const sorted = candidates.filter(memo => category === 'all' || category === memo.category);
    const paramCounts = sort === 'most_params' ? new Map(sorted.map(memo => [memo.id, countParams(memo)])) : undefined;
    sorted.sort((a, b) => {
      switch (sort) {
        case 'most_params': return (paramCounts?.get(b.id) ?? 0) - (paramCounts?.get(a.id) ?? 0) || newestFirst(a, b);
        case 'favorites_first': return Number(b.favorite) - Number(a.favorite) || newestFirst(a, b);
        case 'title': return a.title.localeCompare(b.title, 'zh-CN', { numeric: true }) || newestFirst(a, b);
        default: return newestFirst(a, b);
      }
    });
    return { visible: sorted, styleCounts: counts, styleTotal: candidates.length };
  }, [memos, filter, category, favorites, query, sort, selectedRollId]);
  const followProgress = useMemo(() => new Map(visible.map(memo => [memo.id, readFollowProgress(memo)])), [visible, followRevision]);
  const archiveOrder = useMemo(() => [...memos].sort(newestFirst), [memos]);
  const compareMemos = compareIds.flatMap(id => {
    const memo = memos.find(item => item.id === id);
    return memo ? [memo] : [];
  });
  const detailList = followArchive ? archiveOrder : visible;
  const detailIndex = detail ? detailList.findIndex(memo => memo.id === detail.id) : -1;
  const detailMemo = detail ? memos.find(memo => memo.id === detail.id) ?? detail : undefined;
  const isFiltered = favorites || filter !== 'all' || category !== 'all' || Boolean(query.trim() || selectedRollId);
  const mood = hoverColor && visible.some(memo => memo.id === hoverColor.id) ? hoverColor.hex : sceneColor;
  const resume = () => { if (savedDraft) setWorkbench({ draft: savedDraft, pastedFiles: [] }); };

  useLayoutEffect(() => {
    if (!cardHighlight?.restored || revealedRestore.current === cardHighlight.seq || !memos.some(memo => memo.id === cardHighlight.id)) return;
    revealedRestore.current = cardHighlight.seq;
    if (!visible.some(memo => memo.id === cardHighlight.id)) {
      runWithViewTransition(() => { setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false); setSelectedRollId(undefined); });
    }
  }, [cardHighlight, memos, visible]);

  function changeSearch(value: string) {
    setSearch(value);
    runWithViewTransition(() => setQuery(value));
  }

  function resetFilters() {
    setSearch('');
    runWithViewTransition(() => {
      setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false); setSort('newest'); setSelectedRollId(undefined);
    }, searchRef.current);
  }

  function switchDensity(next: (typeof densityOptions)[number]['id']) {
    if (next === density) return;
    playDetentTick(next === 'lighttable' ? 1.15 : next === 'compact' ? 0.95 : 0.82);
    const update = () => { setDensity(next); setHoverColor(undefined); };
    if (next === 'lighttable' || density === 'lighttable') update();
    else runWithViewTransition(update, null, 'layout');
  }

  function toggleCompare(id: string) {
    playDetentTick(compareIds.includes(id) ? 0.85 : 1.06);
    setCompareIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids.slice(-1), id]);
  }

  function startCompare() {
    const next = [...new Set([...compareMemos, ...visible, ...archiveOrder].map(memo => memo.id))].slice(0, 2);
    if (next.length < 2) return;
    setCompareIds(next);
    setCompareOpen(true);
  }

  function leaveFollow(next?: ColorMemo, tab: FollowTab = 'checklist') {
    setFollowRevision(revision => revision + 1);
    setDetail(next);
    setFollowTab(tab);
  }

  function openFollow(memo: ColorMemo, fromArchive = false, tab: FollowTab = 'checklist') {
    setFollowArchive(fromArchive);
    setDetail(memo);
    setFollowTab(tab);
  }

  function deriveVariant(memo: ColorMemo) {
    const now = new Date().toISOString();
    const clone = { ...structuredClone(memo), id: crypto.randomUUID(), frameCode: '', title: memo.title + ' · 变体', favorite: false, createdAt: now, updatedAt: now };
    leaveFollow();
    setWorkbench({ memo: clone, pastedFiles: [] });
  }

  async function removeDetail(memo: ColorMemo) {
    const deleted = await deleteMemo(memo.id);
    setMemos(previous => previous.filter(item => item.id !== memo.id));
    setCompareIds(ids => ids.filter(id => id !== memo.id));
    updateProofState(memo.id);
    if (!deleted) {
      notify('此配方已从本地图库移除');
      return;
    }
    let restoring = false;
    const { memo: original, proof } = deleted;
    async function restore() {
      if (restoring) return;
      restoring = true;
      try {
        const restored = await saveMemo(original, { restoreFrame: true, proof });
        setMemos(previous => [restored, ...previous.filter(item => item.id !== restored.id)]);
        updateProofState(restored.id, proof);
        setCardHighlight({ id: restored.id, seq: ++highlightSeq.current, restored: true });
        notify('已恢复配方');
      } catch {
        restoring = false;
        notify('无法恢复配方，请重试。', true, { label: '重试', onAction: () => void restore() });
      }
    }
    notify(`已删除「${original.title}」`, false, { label: '撤销', onAction: () => void restore() });
  }

  function updateProofState(memoId: string, proof?: GradingProof) {
    setProofs(current => {
      const next = new Map(current);
      if (proof) next.set(memoId, proof);
      else next.delete(memoId);
      return next;
    });
  }

  async function persistProof(proof: GradingProof) {
    const saved = await saveProof(proof);
    updateProofState(saved.memoId, saved);
  }

  async function clearProof(memoId: string) {
    await deleteProof(memoId);
    updateProofState(memoId);
  }

  async function assignRoll(memoId: string, rollId?: string) {
    const saved = await assignMemoRoll(memoId, rollId);
    if (!saved) throw new Error('配方已不存在。');
    setMemos(current => current.map(memo => memo.id === memoId ? saved : memo));
  }

  const selectedRoll = rolls.find(roll => roll.id === selectedRollId);
  const selectRoll = (id?: string) => runWithViewTransition(() => setSelectedRollId(id));
  const createRoll = () => setRollEditor({});
  const jumpToClipper = () => {
    const behavior = matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant';
    document.getElementById('clipper')?.scrollIntoView({ block: 'start', behavior });
    document.getElementById('clipper-note')?.focus({ preventScroll: true });
  };
  const sandboxMemo = visible[0] ?? archiveOrder[0];
  const commandHint = commandShortcut();
  const commandActions: PaletteAction[] = commandOpen ? [
    { id: 'new', label: '新建配方', icon: Plus, shortcut: 'N', keywords: 'new', run: openNew },
    { id: 'new-roll', label: '新建胶卷', icon: Film, shortcut: 'R', keywords: 'new roll film', run: createRoll },
    ...(sandboxMemo ? [{ id: 'sandbox', label: '打开实时试色', icon: Aperture, keywords: 'grading sandbox 试色', run: () => openFollow(sandboxMemo, !visible.length, 'sandbox') }] : []),
    { id: 'clipper', label: '定位笔记拆解器', icon: Scissors, shortcut: 'C', keywords: 'clipper 剪报暗匣 识图 导入', run: jumpToClipper },
    { id: 'theme', label: theme === 'dark' ? '切换到纸本模式' : '切换到暗房模式', icon: theme === 'dark' ? Sun : Moon, shortcut: 'T', keywords: 'theme 暗房 纸本', run: toggleTheme },
    { id: 'sfx', label: sfx ? '关闭机械音效' : '开启机械音效', icon: sfx ? VolumeX : Volume2, shortcut: 'M', keywords: 'sound sfx mute', run: toggleSfx },
    { id: 'editorial', label: '切换画报特辑', icon: LayoutGrid, shortcut: '1', run: () => { switchDensity('comfortable'); scrollToLibrary(); } },
    { id: 'compact', label: '切换紧凑底片', icon: List, shortcut: '2', run: () => { switchDensity('compact'); scrollToLibrary(); } },
    { id: 'lighttable', label: '切换灯箱桌台', icon: TableCellsSplit, shortcut: '3', run: () => { switchDensity('lighttable'); scrollToLibrary(); } },
    ...(memos.length >= 2 ? [{ id: 'compare', label: '双配方参数对照', icon: Columns2, keywords: 'compare 比较 对比', run: startCompare }] : []),
    ...(busy ? [] : [{ id: 'export', label: '导出 JSON 备份', icon: Download, keywords: 'backup export', run: exportBackup }]),
    { id: 'demo', label: '调色效果演示', icon: Aperture, keywords: 'demo', run: () => setDemoOpen(true) },
    { id: 'settings', label: 'AI 识图设置', icon: SlidersHorizontal, keywords: 'API settings', run: () => setSettingsOpen(true) },
  ] : [];


  return <>
    <InteractiveBackdrop />
    <HeaderBar theme={theme} sfx={sfx} onSfx={toggleSfx} clipFiles={clipFiles.length} hasDraft={Boolean(savedDraft)} onClipper={jumpToClipper}
      counts={{total: memos.length, categories: categoryCount, favorites: favoriteCount}} visionConfigured={isVisionReady(settings)} onDemo={() => setDemoOpen(true)} onLibrary={() => { searchRef.current?.focus({preventScroll:true}); document.getElementById('library')?.scrollIntoView({ block: 'start' }); }} onTheme={toggleTheme} onNew={openNew} onSettings={() => setSettingsOpen(true)} busy={busy}
      onCommand={() => setCommandOpen(true)} commandHint={commandHint}
      onExport={exportBackup} onImport={() => importRef.current?.click()} onClear={() => setClearOpen(true)}
      onRestore={() => void backupAction(async () => { const restored = await restoreSeedMemos(); await refresh(); notify(restored ? `已恢复 ${restored} 条示例配方` : '示例配方已齐全'); })} />
    <input type="file" ref={importRef} accept=".json,application/json" hidden onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) void backupAction(async () => {
        const imported = await importBackupJson(file);
        await refresh();
        notify(`已导入 ${imported.memos} 条配方 · ${imported.rolls} 个胶卷 · ${imported.proofs} 份样片`);
      });
    }} />

    {fileDrag && !modalOpen && <div className="safelight-drop" aria-hidden="true"><div><span className="registration-target">⊕</span><strong>DROP NEGATIVE<br />TO DEVELOP</strong><span>松手显影识图</span></div></div>}

    <main className="shell main-shell" data-compare-dock={compareMemos.length && !modalOpen ? '' : undefined} style={mood ? { '--mood-glow': mood } as CSSProperties : undefined}>
      <div className="hero-grid" {...spotlight}>
        <div className="spotlight-blueprint" aria-hidden="true" />
        <div className="hero-left-column">
          <section className="archive-hero print-enter" aria-labelledby="archive-title">
            <div className="cover-spine">
              <span className="registration-target" aria-hidden="true">⊕</span>
              <span className="spine-lockup">
                <span className="spine-cn">影像暗房调色志</span>
                <span className="spine-meta">
                  <span className="spine-issue mono">NO. <b>01</b></span>
                </span>
              </span>
            </div>
            <div className="cover-content">
              <div className="cover-masthead halftone-corner">
                <div className="hero-copy">
                  <h1 id="archive-title" className="hero-headline mixed-type">
                    <span ref={liquidWordmark.ref} className="hero-line cover-wordmark" lang="en">
                      <span className="wordmark-glyphs">
                        <span className="wordmark-color">COLOR</span>
                        <span className="wordmark-memo">MEMO</span>
                        <i aria-hidden="true" />
                      </span>
                    </span>
                    <span className="hero-line hero-line-sub">
                      <strong>光影配方</strong> <span>暗房画报</span> <em className="en-italic" lang="en">A private darkroom.</em>
                    </span>
                  </h1>
                </div>
                <dl className="archive-stats" aria-label="图库统计">
                  {stats.map(([metric, label, value]) => (
                    <div className="stat" key={metric} data-metric={metric}>
                      <dt>{label}</dt>
                      <dd><AnimatedCount value={value} /></dd>
                    </div>
                  ))}
                </dl>
              </div>
              <HeroSplitStage onSceneChange={handleSceneChange} />
            </div>
          </section>
        </div>
        <SmartNoteBento
          clipper={clipper}
          visionReady={isVisionReady(settings)}
          draft={savedDraft}
          onOpen={openClip}
          onResumeDraft={resume}
          onDiscardDraft={() => {
            void clearActiveDraft().then(() => {
              setSavedDraft(undefined);
              notify('已清除未完草稿');
            }).catch(() => notify('无法清除草稿，请重试。', true));
          }}
        />
      </div>

      <FilmTelemetryRibbon
        activeRebate={activeScene.rebate}
        activeLabel={activeScene.label}
        onJumpClipper={jumpToClipper}
        onJumpLibrary={() => {
          const behavior = matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant';
          searchRef.current?.focus({ preventScroll: true });
          document.getElementById('library')?.scrollIntoView({ block: 'start', behavior });
        }}
        onOpenDemo={() => setDemoOpen(true)}
      />

      <section id="library" className="contact-sheet" aria-labelledby="contact-title">
        <header className="library-masthead">
          <div className="sheet-title-lockup mixed-type">
            <h2 id="contact-title">我的配方<span> / 精选印相集</span></h2>
            <p lang="en">Curated Contact Prints</p>
          </div>
          <button type="button" className="sample-fan" onClick={() => setDemoOpen(true)}>
            <span className="fan-prints" aria-hidden="true">{['tokyo-neon', 'golden-cafe', 'kamakura-daylight'].map(name => <i key={name}><img alt="" src={sampleThumbUrl(name)} width={240} height={161} loading="lazy" decoding="async" /></i>)}</span>
            <span>调色效果演示</span>
          </button>
        </header>
        {!loadFailed && <FilmRollShelf rolls={rolls} memos={memos} selectedRollId={selectedRollId}
          onSelect={selectRoll} onNew={createRoll} onEdit={roll => setRollEditor({ roll })} />}
        <FilterBar value={filter} category={category} favorites={favorites} onFavorites={() => runWithViewTransition(() => setFavorites(current => !current))}
          rollName={selectedRoll?.name} onClearRoll={() => selectRoll()}
          onChange={next => runWithViewTransition(() => setFilter(next))}
          onCategory={next => runWithViewTransition(() => setCategory(next))}
          styleCounts={styleCounts} styleTotal={styleTotal} sort={sort} onSort={next => runWithViewTransition(() => setSort(next))}
          search={search} onSearch={setSearch} searchRef={searchRef} onClearSearch={() => changeSearch('')} onReset={resetFilters}
          onCommand={() => setCommandOpen(true)} commandHint={commandHint} />
        {lastSaved && receipt && <div key={receipt.seq} className="saved-receipt" role="status"><Check size={19} /><div><strong>已保存 · {lastSaved.title}</strong><small>{STYLE_CATEGORY_META[lastSaved.category].label} · {lastSaved.groups.reduce((n, g) => n + g.params.length, 0)} 项参数</small></div>
          <span className="archive-stamp mono" aria-label={`归档编号 ${lastSaved.frameCode}`}>
            <i>ARCHIVED</i>
            <b>{lastSaved.frameCode}</b>
          </span>
          <button type="button" onClick={() => {
            const targetId = lastSaved.id;
            const seq = ++highlightSeq.current;
            setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false); setSelectedRollId(undefined);
            setCardHighlight({ id: targetId, seq });
            requestAnimationFrame(() => {
              const target = document.getElementById('recipe-' + targetId);
              target?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant' });
              target?.focus({ preventScroll: true });
            });
          }}>在配方库查看</button>
          <button type="button" onClick={() => openFollow(lastSaved, !visible.some(memo => memo.id === lastSaved.id))}>查看参数</button>
          <button type="button" onClick={() => setWorkbench({memo: lastSaved, pastedFiles: []})}>编辑</button>
          <button type="button" aria-label="收起保存反馈" onClick={() => setReceipt(undefined)}><X size={15} /></button></div>}
        <div className="sheet-heading">
          <p className="result-count" role="status" aria-live="polite"><Film size={16} aria-hidden="true" />{isFiltered ? '搜索与筛选结果' : '最近配方'} <b>{formatCount(visible.length)}</b></p>
          <SlidingTabs label="视图密度" value={density} options={densityOptions} onChange={switchDensity} />
        </div>
        {!loaded || loadFailed || !visible.length ? <div className="gallery-empty">
          {loadFailed ? <CircleAlert size={28} /> : isFiltered ? <SearchX size={30} /> : <ImagePlus size={30} />}
          <h3>{!loaded ? '正在读取图库…' : loadFailed ? '无法读取本地图库' : isFiltered ? '没有匹配的配方' : '来记录第一条调色配方'}</h3>
          {loadFailed && loadError && <p>{loadError}</p>}
          {loadFailed && <button type="button" className="button button-quiet" onClick={() => void load()}>重试</button>}
          {loaded && !loadFailed && (isFiltered ? <button type="button" className="button button-quiet" onClick={resetFilters}>清除筛选</button>
            : <button type="button" className="button button-primary" onClick={openNew}><Plus size={16} />新建配方</button>)}
        </div> : density === 'lighttable' ? <LightTableDesk memos={visible} pending={pendingFavorites} highlightedId={cardHighlight?.id}
          rolls={rolls} proofs={proofs} onAssign={assignRoll}
          progress={followProgress} compareIds={compareIds} onCompare={toggleCompare}
          onOpen={openFollow} onCopy={memo => void copyRecipe(memo)} onFavorite={id => void favorite(id)} onMood={setRecipeMood}
          onSwatchCopy={hex => notify('已复制色值 ' + hex)} onSwatchCopyError={notifyClipboardError} />
          : <div className="memo-grid" data-density={density}
            data-cols={visible.length === 2 || visible.length === 4 ? '2' : undefined}
            data-featured={visible.length >= 5 && (visible.length + 1) % 3 === 0 ? '' : undefined}
            data-entering={enteringGallery ? '' : undefined}>
          {visible.map((memo, index) => <MemoCard key={memo.id} memo={memo} index={index} highlightSeq={cardHighlight?.id === memo.id ? cardHighlight.seq : undefined} onOpen={() => openFollow(memo)} onCopy={() => void copyRecipe(memo)}
            rolls={rolls} onAssign={assignRoll} proofed={proofs.has(memo.id)}
            progress={followProgress.get(memo.id)!} compareSlot={compareSlot(compareIds, memo.id)} onCompare={() => toggleCompare(memo.id)}
            onTag={tag => { playDetentTick(0.82); changeSearch(tag); scrollToLibrary(); }}
            onSwatchCopy={hex => notify('已复制色值 ' + hex)}
            onSwatchCopyError={notifyClipboardError}
            onMood={hex => setRecipeMood(memo.id, hex)}
            onFavorite={() => void favorite(memo.id)} pending={pendingFavorites.has(memo.id)} />)}
        </div>}
      </section>

      <footer className="site-footer">
        <span><Aperture size={14} /> ColorMemo 影像调色志</span>
        <button type="button" onClick={openNew}>粘贴截图即可开始</button>
      </footer>
    </main>

    {demoOpen && <DialogShell title="调色效果演示" className="demo-dialog" onClose={() => setDemoOpen(false)}>
      {() => <div className="dialog-scroll"><HeroSplitStage /><p className="demo-tip">拖动分界线比较色调，打开底片放大镜可以查看照片细节。</p></div>}
    </DialogShell>}
    {commandOpen && <CommandPaletteDialog actions={commandActions} memos={archiveOrder} rolls={rolls} onRecipe={memo => openFollow(memo, true)} onClose={() => setCommandOpen(false)} />}
    {rollEditor && <FilmRollEditor roll={rollEditor.roll} onClose={() => setRollEditor(undefined)}
      onSave={async roll => {
        await saveRoll(roll);
        await refresh();
        notify(rollEditor.roll ? '胶卷已更新' : '胶卷已创建');
      }} onDelete={async id => {
        await deleteRoll(id);
        await refresh();
        notify('胶卷已删除，配方已移出胶卷');
      }} />}
    {compareOpen && compareMemos.length === 2 && <RecipeCompareDialog a={compareMemos[0]} b={compareMemos[1]}
      onSwap={() => { playDetentTick(); setCompareIds(ids => [...ids].reverse()); }} onClose={() => setCompareOpen(false)} />}
    {detailMemo && <FollowAlongDialog key={detailMemo.id} memo={detailMemo} onClose={() => leaveFollow()}
      theme={theme} initialTab={followTab} rolls={rolls} onAssign={assignRoll} proof={proofs.get(detailMemo.id)}
      onSaveProof={persistProof} onClearProof={() => clearProof(detailMemo.id)}
      previous={detailIndex > 0 ? detailList[detailIndex - 1] : undefined} next={detailIndex >= 0 ? detailList[detailIndex + 1] : undefined} onNavigate={leaveFollow}
      onEdit={() => { setWorkbench({ memo: detailMemo, pastedFiles: [] }); leaveFollow(); }}
      onDerive={() => deriveVariant(detailMemo)} onDelete={() => removeDetail(detailMemo)} />}
    {settingsOpen && <ApiSettingsDialog settings={settings} onSave={next => { saveAISettings(next); setSettings(next); notify('API 设置已保存'); }} onClose={() => setSettingsOpen(false)} />}
    {clearOpen && <DialogShell title="清空备忘录" className="confirm-dialog" dismiss="closerequest" onClose={() => setClearOpen(false)}>
      {close => <><div className="dialog-scroll confirm-body"><p>将从此浏览器删除全部配方、胶卷和个人样片。你可以先在备份菜单中导出一份 JSON 备份。</p></div>
        <footer className="dialog-footer footer-actions"><button type="button" className="button button-quiet" onClick={close}>取消</button><button type="button" className="button button-danger" disabled={busy} onClick={() => void backupAction(async () => {
          await clearAllMemos(); await refresh(); setCompareIds([]); setReceipt(undefined); notify('已清空配方、胶卷和样片'); close();
        })}>确认清空</button></footer></>}
    </DialogShell>}
    {workbench && <ImportEditDialog initialText={workbench.initialText} isSampleInit={workbench.isSampleInit} draft={workbench.draft} memo={workbench.memo} pastedFiles={workbench.pastedFiles} consumePastedFiles={consumePastedFiles}
      settings={settings} onDraftChange={setSavedDraft} onClose={() => setWorkbench(undefined)} onSave={async memo => {
        const saved = await saveMemo(memo);
        playShutterClack();
        const seq = ++receiptSeq.current;
        setMemos(previous => previous.some(item => item.id === saved.id)
          ? previous.map(item => item.id === saved.id ? saved : item)
          : [saved, ...previous]);
        setReceipt({ id: saved.id, seq });
        setSearch(''); setQuery(''); setFilter('all'); setCategory('all'); setFavorites(false); setSelectedRollId(undefined);
        if (workbench.fromClip || workbench.draft) { setClipText(''); setClipFiles([]); }
        requestAnimationFrame(() => document.querySelector('.saved-receipt')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant' }));
      }} />}
    <div className="floating-tickets" role="region" aria-label="通知与对照托盘">
      <div ref={toastRef} className={`toast${toast?.error ? ' is-error' : ''}`}
        data-visible={toast ? '' : undefined} data-closing={toast && closingToast === toast.id ? '' : undefined}
        onMouseEnter={() => setHoldToast(true)} onMouseLeave={event => { if (!event.currentTarget.contains(document.activeElement)) setHoldToast(false); }}
        onFocus={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            toastPreviousFocus.current = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
          }
          setHoldToast(true);
        }}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) setHoldToast(false); }}>
        <div className="island-status" role="status">
          {toast && <span className="island-icon" aria-hidden="true">{toast.error ? <CircleAlert size={17} /> : <Check size={17} />}</span>}
          <span className="island-message">{toast?.text}{toast?.action && <span className="sr-only">，有可用操作</span>}</span>
        </div>
        {toast?.action && <button type="button" className="island-action" disabled={closingToast === toast.id} onClick={toast.action.onAction}>{toast.action.label}</button>}
        {toast && <button type="button" className="island-dismiss" aria-label="关闭通知" disabled={closingToast === toast.id} onClick={() => {
          restoreToastFocus();
          setHoldToast(false);
          setClosingToast(toast.id);
        }}><X size={15} /></button>}
      </div>
      {compareMemos.length > 0 && !modalOpen && <section className="compare-dock" aria-label="配方对照选片">
        <div className="compare-dock-slots">
          {(['A', 'B'] as const).map((slot, index) => {
            const memo = compareMemos[index];
            return <div className="compare-dock-slot" key={slot} data-track={slot} data-empty={memo ? undefined : ''}>
              <b className="compare-letter">{slot}</b>
              {memo ? <><RecipePreview memo={memo} />
                <div className="compare-dock-caption" key={memo.id}><small className="mono">{memo.frameCode}</small><strong title={memo.title}>{memo.title}</strong></div>
                <button type="button" className="compare-remove" aria-label={`移除对比配方 ${slot}「${memo.title}」`} onClick={() => toggleCompare(memo.id)}><X size={15} /></button>
              </> : <span className="compare-dock-prompt">再选 1 条即可对照</span>}
            </div>;
          })}
        </div>
        <div className="compare-dock-actions">
          <button type="button" className="button button-quiet" onClick={() => { playDetentTick(0.85); setCompareIds([]); }}>清空</button>
          <button type="button" className="button button-primary" disabled={compareMemos.length < 2} onClick={startCompare}><Columns2 size={15} />开始参数对照</button>
        </div>
      </section>}
    </div>
  </>;
}
