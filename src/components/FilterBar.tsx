import { Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { useState, type Ref } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, isStyleCategory, type SourceApp, type StyleCategory } from '../types/memo';


export type GalleryFilter = 'all' | SourceApp;
export type CategoryFilter = 'all' | StyleCategory;

interface FilterBarProps {
  value: GalleryFilter;
  onChange: (filter: GalleryFilter) => void;
  category: CategoryFilter;
  onCategory: (category: CategoryFilter) => void;
  favorites: boolean;
  onFavorites: () => void;
  search: string;
  onSearch: (search: string) => void;
  searchRef: Ref<HTMLInputElement>;
}

export function FilterBar({ value, onChange, category, onCategory, favorites, onFavorites, search, onSearch, searchRef }: FilterBarProps) {
  const sources = Object.keys(SOURCE_APP_META) as SourceApp[];
  const [expanded, setExpanded] = useState(false);
  const selected = [value !== 'all' && SOURCE_APP_META[value].label, category !== 'all' && STYLE_CATEGORY_META[category].label].filter(Boolean).join(' · ');
  return <div className="library-tools">
    <div className="library-search-row">
        <div className="search-box" role="search">
          <Search size={16} />
          <input ref={searchRef} type="search" aria-label="搜索调色备忘录" placeholder="搜索标题、标签、参数…" value={search} onChange={event => onSearch(event.target.value)} />
          {search ? <button type="button" className="search-clear" aria-label="清除搜索" onClick={() => onSearch('')}><X size={14} /></button> : <kbd>/</kbd>}
        </div>
      <button type="button" className="filter-trigger" aria-expanded={expanded} aria-controls="library-selects" onClick={() => setExpanded(!expanded)}><SlidersHorizontal size={16} />筛选</button>
      <button type="button" className="filter-trigger favorite-filter" aria-pressed={favorites} onClick={onFavorites}><Star size={16} />仅收藏</button>
    </div>
    {selected && <p className="active-filters">{selected}</p>}
    {expanded && <div className="library-selects" id="library-selects">
      <label>适用软件<select value={value} onChange={event => onChange(event.target.value as GalleryFilter)}><option value="all">全部软件</option>{sources.map(id => <option key={id} value={id}>{SOURCE_APP_META[id].label}</option>)}</select></label>
      <label>风格<select value={category} onChange={event => onCategory(event.target.value as CategoryFilter)}><option value="all">全部风格</option>{Object.keys(STYLE_CATEGORY_META).filter(isStyleCategory).map(id => <option key={id} value={id}>{STYLE_CATEGORY_META[id].label}</option>)}</select></label>
    </div>}
  </div>;
}
