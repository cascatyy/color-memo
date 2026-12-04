import { Check, Film } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { FilmRoll } from '../types/memo';
import { playDetentTick } from '../utils/darkroomAudio';

export type RollAssignment = {
  rolls: readonly FilmRoll[];
  onAssign: (memoId: string, rollId?: string) => Promise<void>;
};

export function RollStamps({ roll, proofed }: { roll?: FilmRoll; proofed: boolean }) {
  return <>
    {roll && <span className="memo-roll-stamp mono" title={roll.name}><Film size={12} aria-hidden="true" />{roll.name}</span>}
    {proofed && <span className="memo-roll-stamp mono" data-graded="">已试色</span>}
  </>;
}

export function RollPicker({ memoId, rollId, rolls, onAssign }: RollAssignment & { memoId: string; rollId?: string }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const anchor = { '--roll-anchor': '--roll-' + id.replace(/[^a-z\d-]/gi, '_') } as CSSProperties;

  useEffect(() => {
    const button = trigger.current;
    const popover = panel.current;
    if (!button || !popover || CSS.supports('position-area: block-end')) return;
    const position = () => {
      const rect = button.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const below = innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const useAbove = below < 180 && above > below;
      const width = Math.min(256, viewportWidth - 24);
      const left = Math.max(12, Math.min(rect.right - width, viewportWidth - width - 12));
      popover.style.left = left + 'px';
      popover.style.top = useAbove ? 'auto' : rect.bottom + 6 + 'px';
      popover.style.bottom = useAbove ? innerHeight - rect.top + 6 + 'px' : 'auto';
      popover.style.maxHeight = Math.max(0, Math.min(310, useAbove ? above : below)) + 'px';
    };
    const beforeToggle = (event: ToggleEvent) => { if (event.newState === 'open') position(); };
    const reposition = (event: Event) => {
      if (popover.matches(':popover-open') && !(event.target instanceof Node && popover.contains(event.target))) position();
    };
    popover.addEventListener('beforetoggle', beforeToggle);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      popover.removeEventListener('beforetoggle', beforeToggle);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, []);

  async function choose(next?: string) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      if (next !== rollId) await onAssign(memoId, next);
      playDetentTick();
      if (panel.current?.matches(':popover-open')) panel.current.hidePopover();
    } catch {
      setError('无法更新胶卷，请重试。');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <div className="roll-picker">
    <button type="button" className="button button-quiet roll-trigger" ref={trigger} style={anchor}
      popoverTarget={id} aria-controls={id} onClick={() => setError('')}><Film size={15} aria-hidden="true" />胶卷</button>
    <div id={id} className="roll-options" ref={panel} style={anchor} popover="auto" role="group" aria-label="归入胶卷">
      <button type="button" aria-pressed={!rollId} disabled={saving} onClick={() => void choose()}>
        <span>不归入胶卷</span>{!rollId && <Check size={16} aria-hidden="true" />}
      </button>
      {rolls.map(roll => <button type="button" key={roll.id} aria-pressed={rollId === roll.id} disabled={saving} onClick={() => void choose(roll.id)}>
        <span>{roll.name}</span>{rollId === roll.id && <Check size={16} aria-hidden="true" />}
      </button>)}
      {error && <p role="status" className="danger-text">{error}</p>}
    </div>
  </div>;
}
