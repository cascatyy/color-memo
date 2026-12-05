import { ArrowDown, Film, Plus, Settings2, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type { ColorMemo, FilmRoll } from '../types/memo';
import { playDetentTick } from '../utils/darkroomAudio';
import { DialogShell } from './DialogShell';

export function FilmRollShelf({ rolls, memos, selectedRollId, onSelect, onNew, onEdit, onJumpLibrary }: {
  rolls: readonly FilmRoll[];
  memos: readonly ColorMemo[];
  selectedRollId?: string;
  onSelect: (id?: string) => void;
  onNew: () => void;
  onEdit: (roll: FilmRoll) => void;
  onJumpLibrary?: () => void;
}) {
  const counts = new Map<string, number>();
  for (const { rollId } of memos) if (rollId) counts.set(rollId, (counts.get(rollId) ?? 0) + 1);
  const selected = rolls.find(roll => roll.id === selectedRollId);
  function select(id?: string) { playDetentTick(); onSelect(id); }

  return <section className="film-shelf" aria-label="胶卷架">
    <div className="film-shelf-head">
      <h3><Film size={17} aria-hidden="true" />胶卷架 <span className="mono">35MM</span></h3>
      <div className="film-shelf-tools">
        {selected && onJumpLibrary && <button type="button" className="button button-quiet" onClick={onJumpLibrary}>
          查看配方 <ArrowDown size={14} aria-hidden="true" />
        </button>}
        {selected && <button type="button" className="button button-quiet" aria-label={'管理胶卷「' + selected.name + '」'} onClick={() => onEdit(selected)}>
          <Settings2 size={15} aria-hidden="true" />管理
        </button>}
        <button type="button" className="button button-quiet" onClick={onNew}><Plus size={16} aria-hidden="true" />新建胶卷</button>
      </div>
    </div>
    <div className="film-shelf-rail" role="group" aria-label="按胶卷筛选">
      <button type="button" className="film-shelf-all filter-pill" aria-pressed={!selectedRollId} onClick={() => select()}>全部胶卷</button>
      {rolls.map(roll => <button type="button" className="film-canister" key={roll.id} aria-pressed={roll.id === selectedRollId} onClick={() => select(roll.id)}>
        <span className="film-stock mono">{roll.stockCode || '35MM'}</span>
        <strong>{roll.name}</strong>
        <span className="film-exposures mono">{String(counts.get(roll.id) ?? 0).padStart(2, '0')} / 36 EXP</span>
      </button>)}
    </div>
  </section>;
}

export function FilmRollEditor({ roll, onSave, onDelete, onClose }: {
  roll?: FilmRoll;
  onSave: (roll: FilmRoll) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(roll?.name ?? '');
  const [stockCode, setStockCode] = useState(roll?.stockCode ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function commit(action: () => Promise<void>, close: () => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      pending.current = false;
      close();
    } catch {
      setError('无法更新胶卷，请重试。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault();
    if (!name.trim()) { setError('请输入胶卷名称。'); return; }
    const now = new Date().toISOString();
    void commit(() => onSave({
      id: roll?.id ?? crypto.randomUUID(), name: name.trim(), stockCode: stockCode.trim() || undefined,
      createdAt: roll?.createdAt ?? now, updatedAt: now,
    }), close);
  }

  return <DialogShell title={roll ? '管理胶卷' : '新建胶卷'} eyebrow="35MM FILM ROLL" className="roll-dialog" dismiss="closerequest"
    initialFocus="content" allowDismiss={() => !pending.current} onClose={onClose}>
    {close => <form className="dialog-scroll roll-form" onSubmit={event => save(event, close)}>
      <label>胶卷名称<input data-initial-focus value={name} required maxLength={60} onChange={event => setName(event.target.value)} /></label>
      <label>胶片型号 <small>可选</small><input className="mono" value={stockCode} placeholder="250D" maxLength={24} onChange={event => setStockCode(event.target.value)} /></label>
      {error && <p className="danger-text" role="status">{error}</p>}
      {confirmDelete && roll ? <div className="roll-confirm">
        <p>删除「{roll.name}」？其中的配方将移到未归卷状态。</p>
        <div className="footer-actions">
          <button className="button button-quiet" type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>取消</button>
          <button className="button button-danger" type="button" disabled={busy} onClick={() => void commit(() => onDelete(roll.id), close)}>确认删除胶卷</button>
        </div>
      </div> : <div className="roll-form-actions">
        {roll && <button className="button button-quiet danger-text" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 size={15} />删除胶卷</button>}
        <button className="button button-primary" type="submit" disabled={busy || !name.trim()}>{busy ? '保存中…' : '保存胶卷'}</button>
      </div>}
    </form>}
  </DialogShell>;
}
