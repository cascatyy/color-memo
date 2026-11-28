import { Search, Star, X } from 'lucide-react';
import type { Ref } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, isStyleCategory, type SourceApp, type StyleCategory } from '../types/memo';
import { SlidingTabs } from './SlidingTabs';

export type GalleryFilter = 'all' | 'favorites' | SourceApp;
export type CategoryFilter = 'all' | StyleCategory;

interface FilterBarProps {
  value: GalleryFilter;
  onChange: (filter: GalleryFilter) => void;
  category: CategoryFilter;
  onCategory: (category: CategoryFilter) => void;
  search: string;
  onSearch: (search: string) => void;
  searchRef: Ref<HTMLInputElement>;
}

export function FilterBar({ value, onChange, category, onCategory, search, onSearch, searchRef }: FilterBarProps) {
  const sources = Object.keys(SOURCE_APP_META) as SourceApp[];
  const options = [
    { id: 'all', label: '全部软件' },
    { id: 'favorites', label: <><Star size={14} />收藏</> },
    ...sources.map(id => ({ id, label: SOURCE_APP_META[id].label })),
  ] as const;
  const categories = [
    { id: 'all' as const, label: '全部风格' },
    ...Object.keys(STYLE_CATEGORY_META).filter(isStyleCategory).map(id => ({ id, label: STYLE_CATEGORY_META[id].label })),
  ];

  return (
    <div className="gallery-filters bento-enter">
      <SlidingTabs label="风格分类" value={category} options={categories} onChange={onCategory} />
      <div className="filter-bar">
        <SlidingTabs label="软件与收藏筛选" value={value} options={options} onChange={onChange} />
        <div className="search-box" role="search">
          <Search size={16} />
          <input ref={searchRef} type="search" aria-label="搜索调色备忘录" placeholder="搜索标题、标签、参数…" value={search} onChange={event => onSearch(event.target.value)} />
          {search ? <button type="button" className="search-clear" aria-label="清除搜索" onClick={() => onSearch('')}><X size={14} /></button> : <kbd>/</kbd>}
        </div>
      </div>
    </div>
  );
}
