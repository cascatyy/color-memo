import { Search, type LucideIcon } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo, type FilmRoll } from '../types/memo';
import { playDetentTick } from '../utils/darkroomAudio';
import { DialogShell } from './DialogShell';
import { RecipePreview } from './RecipeCompareDialog';

export interface PaletteAction {
  id: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  keywords?: string;
  run: () => void;
}

function searchScore(text: string, terms: string[]) {
  let score = 0;
  for (const term of terms) {
    if (text.includes(term)) {
      score += 2;
    } else {
      let index = 0;
      for (const character of term) {
        index = text.indexOf(character, index) + 1;
        if (!index) return -1;
      }
      score++;
    }
  }
  return score;
}

function ranked<T>(items: readonly T[], keywords: (item: T) => string, terms: string[]) {
  if (!terms.length) return items;
  return items.map(item => ({ item, score: searchScore(keywords(item).normalize('NFKC').toLowerCase(), terms) }))
    .filter(match => match.score >= 0).sort((a, b) => b.score - a.score).map(match => match.item);
}

export const commandShortcut = () => /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl+K';

export function CommandPaletteDialog({ actions, memos, rolls, onRecipe, onClose }: {
  actions: readonly PaletteAction[];
  memos: readonly ColorMemo[];
  rolls: readonly FilmRoll[];
  onRecipe: (memo: ColorMemo) => void;
  onClose: () => void;
}) {
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const selected = useRef<() => void>(undefined);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const terms = useMemo(() => query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const actionResults = ranked(actions, action => [action.label, action.shortcut, action.keywords].join(' '), terms);
  const rollNames = useMemo(() => new Map(rolls.map(roll => [roll.id, roll.name])), [rolls]);
  const recipes = ranked(memos, memo => [
    memo.title, memo.frameCode, memo.category, STYLE_CATEGORY_META[memo.category].label, memo.sourceApp, SOURCE_APP_META[memo.sourceApp].label,
    memo.rollId && rollNames.get(memo.rollId), ...memo.tags, ...memo.groups.flatMap(group => group.params.map(param => param.key)),
  ].join(' '), terms);
  const total = actionResults.length + recipes.length;
  const activeIndex = Math.min(active, total - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeIndex, query]);

  function execute(action: () => void, close: () => void) {
    if (selected.current) return;
    selected.current = action;
    playDetentTick();
    close();
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      const physicalKey = /^(?:Key|Digit)([A-Z0-9])$/.exec(event.code)?.[1];
      const action = actions.find(item => item.shortcut === (physicalKey ?? event.key.toUpperCase()));
      if (action) {
        event.preventDefault();
        execute(action.run, close);
      }
      return;
    }
    if (event.target !== search.current || !total) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + total) % total);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const action = actionResults[activeIndex];
      if (action) execute(action.run, close);
      else execute(() => onRecipe(recipes[activeIndex - actionResults.length]), close);
    }
  }

  return <DialogShell className="command-dialog" eyebrow="DARKROOM COMMAND" title="快速指令与配方检索" initialFocus="content" onClose={() => {
    onClose();
    selected.current?.();
  }}>
    {close => <div className="command-body" onKeyDown={event => handleKey(event, close)}>
      <div className="command-search search-box"><Search size={19} aria-hidden="true" />
        <input ref={search} type="text" role="combobox" aria-label="检索指令和配方" aria-autocomplete="list" aria-controls={id}
          aria-expanded={true} aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
          data-initial-focus placeholder="输入指令、配方编号或参数…" value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} />
        <kbd aria-hidden="true">Esc</kbd>
      </div>
      <div className="command-results dialog-scroll" id={id} ref={list} role="listbox" aria-label="指令与配方">
        {actionResults.length > 0 && <div role="group" aria-labelledby={id + '-actions'}>
          <p id={id + '-actions'} className="command-group-title">快捷动作 <span className="mono">ACTIONS</span></p>
          {actionResults.map(({ id: actionId, label, icon: Icon, shortcut, run }, index) =>
            <button type="button" role="option" id={optionId(index)} key={actionId} tabIndex={-1} aria-selected={activeIndex === index}
              aria-keyshortcuts={shortcut ? 'Alt+' + shortcut : undefined} className="command-option" onClick={() => execute(run, close)}>
              <span className="command-icon"><Icon size={16} aria-hidden="true" /></span><strong>{label}</strong>
              {shortcut && <kbd title={`Alt+${shortcut}`}>{shortcut}</kbd>}
            </button>)}
        </div>}
        {recipes.length > 0 && <div role="group" aria-labelledby={id + '-recipes'}>
          <p id={id + '-recipes'} className="command-group-title">直达配方 <span className="mono">RECIPES</span></p>
          {recipes.map((memo, index) => {
            const ordinal = index + actionResults.length;
            return <button type="button" role="option" id={optionId(ordinal)} key={memo.id} tabIndex={-1}
              aria-selected={activeIndex === ordinal} className="command-option command-recipe" onClick={() => execute(() => onRecipe(memo), close)}>
              <RecipePreview memo={memo} />
              <span className="command-recipe-label"><strong>{memo.title}</strong><small><b>{memo.frameCode}</b> {SOURCE_APP_META[memo.sourceApp].label}</small></span>
              <b className="command-param-count mono">{memo.groups.reduce((sum, group) => sum + group.params.length, 0)} 项</b>
            </button>;
          })}
        </div>}
      </div>
      {!total && <p className="command-empty" role="status">没有匹配的指令或配方。</p>}
      <div className="command-guide" aria-hidden="true"><span><kbd>↑</kbd> <kbd>↓</kbd> 选择</span><span><kbd>↵</kbd> 打开</span><span><kbd>Alt</kbd> + 字母或数字执行快捷动作</span></div>
    </div>}
  </DialogShell>;
}
