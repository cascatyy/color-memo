import { Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { useState, type CSSProperties, type Ref } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, isStyleCategory, type SourceApp, type StyleCategory } from '../types/memo';
import { playDetentTick } from '../utils/darkroomAudio';

export type GalleryFilter = 'all' | SourceApp;
export type CategoryFilter = 'all' | StyleCategory;
export type SortOrder = 'newest' | 'most_params' | 'favorites_first' | 'title';

const sources = Object.keys(SOURCE_APP_META) as SourceApp[];
const categories = Object.keys(STYLE_CATEGORY_META).filter(isStyleCategory);
const sortLabels: Record<SortOrder, string> = {
  newest: '最新归档', most_params: '最多参数', favorites_first: '收藏优先', title: '按名称',
};
const sortOrders = Object.keys(sortLabels) as SortOrder[];

interface FilterBarProps {
  value: GalleryFilter;
  onChange: (filter: GalleryFilter) => void;
  category: CategoryFilter;
  onCategory: (category: CategoryFilter) => void;
  styleCounts: ReadonlyMap<StyleCategory, number>;
  styleTotal: number;
  sort: SortOrder;
  onSort: (sort: SortOrder) => void;
  favorites: boolean;
  onFavorites: () => void;
  search: string;
  onSearch: (search: string) => void;
  onClearSearch: () => void;
  onReset: () => void;
  searchRef: Ref<HTMLInputElement>;
  onCommand: () => void;
  commandHint: string;
  rollName?: string;
  onClearRoll: () => void;
}

export function FilterBar({
  value, onChange, category, onCategory, styleCounts, styleTotal, sort, onSort, favorites, onFavorites,
  search, onSearch, onClearSearch, onReset, searchRef, onCommand, commandHint, rollName, onClearRoll,
}: FilterBarProps) {
  const [expanded, setExpanded] = useState(false);
  const activeOptions = Number(value !== 'all') + Number(sort !== 'newest');
  const chips = [
    { label: value !== 'all' && '软件：' + SOURCE_APP_META[value].label, clear: () => onChange('all') },
    { label: category !== 'all' && '风格：' + STYLE_CATEGORY_META[category].label, clear: () => onCategory('all') },
    { label: rollName && '胶卷：' + rollName, clear: onClearRoll },
    { label: favorites && '仅收藏', clear: onFavorites },
    { label: search.trim() && '搜索：' + search.trim(), clear: onClearSearch },
    { label: sort !== 'newest' && '排序：' + sortLabels[sort], clear: () => onSort('newest') },
  ].filter(chip => chip.label);
  function detent(action: () => void) { playDetentTick(); action(); }

  return <div className="library-tools">
    <div className="library-search-row">
      <div className="search-box" role="search">
        <Search size={16} aria-hidden="true" />
        <label htmlFor="library-search" className="sr-only">搜索调色备忘录</label>
        <input id="library-search" ref={searchRef} type="search" placeholder="搜索标题、标签、参数…" value={search} onChange={event => onSearch(event.target.value)} />
        {search && <button type="button" className="search-clear" aria-label="清除搜索" onClick={onClearSearch}><X size={14} /></button>}
        {!search && <kbd className="search-slash" aria-hidden="true">/</kbd>}
        <button type="button" className="command-launch" aria-haspopup="dialog" aria-label={`快速指令与配方检索（${commandHint}）`} onClick={onCommand}><kbd>{commandHint}</kbd></button>
      </div>
      <button type="button" className="filter-trigger" aria-expanded={expanded} aria-controls="library-selects"
        aria-label={activeOptions ? `筛选，${activeOptions} 个选项已启用` : undefined}
        onClick={() => detent(() => setExpanded(!expanded))}>
        <SlidersHorizontal size={16} />筛选{activeOptions > 0 && <i className="filter-indicator" aria-hidden="true" />}
      </button>
      <button type="button" className="filter-trigger favorite-filter" aria-pressed={favorites} onClick={() => detent(onFavorites)}><Star size={16} />仅收藏</button>
    </div>
    <div className="style-rail" role="group" aria-label="风格筛选">
      {(['all', ...categories] as const).map(id => {
        const meta = id === 'all' ? undefined : STYLE_CATEGORY_META[id];
        const count = id === 'all' ? styleTotal : styleCounts.get(id) ?? 0;
        return <button type="button" key={id} className="filter-pill" aria-pressed={id === category}
          data-empty={id !== 'all' && count === 0 ? '' : undefined}
          onClick={() => detent(() => onCategory(id === category ? 'all' : id))}>
          {meta && <i className="style-swatch" style={{ '--style-swatch': meta.swatches[2] } as CSSProperties} aria-hidden="true" />}
          <span>{meta?.label ?? '全部风格'}</span>
          <b>{String(count).padStart(2, '0')}</b>
        </button>;
      })}
    </div>
    <div className="library-selects-drawer" id="library-selects" data-open={expanded ? '' : undefined} inert={!expanded}>
      <div className="library-selects">
        <div className="filter-set" role="group" aria-label="适用软件">
          <span>适用软件</span>
          <div>{(['all', ...sources] as const).map(id => <button key={id} className="filter-pill" type="button" aria-pressed={id === value}
            onClick={() => detent(() => onChange(id === value ? 'all' : id))}>{id === 'all' ? '全部软件' : SOURCE_APP_META[id].label}</button>)}</div>
        </div>
        <div className="filter-set" role="group" aria-label="排序">
          <span>排序</span>
          <div>{sortOrders.map(id => <button key={id} className="filter-pill" type="button" aria-pressed={id === sort}
            onClick={() => detent(() => onSort(id))}>{sortLabels[id]}</button>)}</div>
        </div>
      </div>
    </div>
    {chips.length > 0 && <div className="active-filters" role="group" aria-label="当前筛选">
      {chips.map(({ label, clear }) => <button type="button" className="filter-chip" key={String(label)} aria-label={`移除${label}`} onClick={() => detent(clear)}>
        <span>{label}</span><X size={13} aria-hidden="true" />
      </button>)}
      <button type="button" className="filter-chip filter-reset" onClick={() => detent(onReset)}>清空全部</button>
    </div>}
  </div>;
}
