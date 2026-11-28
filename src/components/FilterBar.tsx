import { LayoutGrid, Search, Star, X } from 'lucide-react';
import type { Ref } from 'react';
import { SOURCE_APP_META, type SourceApp } from '../types/memo';

export type GalleryFilter = 'all' | 'favorites' | SourceApp;

interface FilterBarProps {
  value: GalleryFilter;
  total: number;
  onChange: (filter: GalleryFilter) => void;
  search: string;
  onSearch: (search: string) => void;
  searchRef: Ref<HTMLInputElement>;
}

export function FilterBar({ value, total, onChange, search, onSearch, searchRef }: FilterBarProps) {
  const sources = Object.keys(SOURCE_APP_META) as SourceApp[];
  const options = [
    { id: 'all', label: '全部', icon: <LayoutGrid size={14} /> },
    { id: 'favorites', label: '收藏', icon: <Star size={14} /> },
    ...sources.map(id => ({ id, label: SOURCE_APP_META[id].label, icon: null })),
  ] as const;

  return (
    <div className="filter-bar">
      <div className="filter-options" role="group" aria-label="筛选调色备忘录">
        {options.map(({ id, label, icon }) => (
          <button type="button" key={id} className="filter-option" aria-pressed={id === value} onClick={() => onChange(id)}>
            {icon}{label}{id === 'all' && <span className="filter-count">{total}</span>}
          </button>
        ))}
      </div>
      <div className="search-box" role="search">
        <Search size={16} />
        <input ref={searchRef} type="search" aria-label="搜索调色备忘录" placeholder="搜索标题、标签、参数…" value={search} onChange={event => onSearch(event.target.value)} />
        {search ? <button type="button" className="search-clear" aria-label="清除搜索" onClick={() => onSearch('')}><X size={14} /></button> : <kbd>/</kbd>}
      </div>
    </div>
  );
}
