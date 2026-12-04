import type { ColorMemo, ColorParamItem } from '../types/memo';

const storageKey = (memo: ColorMemo) => 'colormemo-follow-' + memo.id;

export function paramCheckKey(groupId: string, param: ColorParamItem): string {
  return JSON.stringify([groupId, param.id, param.value]);
}

export function readFollowChecks(memo: ColorMemo): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(memo)) ?? '[]');
    if (!Array.isArray(saved)) return new Set();
    const valid = new Set(memo.groups.flatMap(group => group.params.map(param => paramCheckKey(group.id, param))));
    return new Set(saved.filter((id): id is string => typeof id === 'string' && valid.has(id)));
  } catch {
    return new Set();
  }
}

export function saveFollowChecks(memo: ColorMemo, checked: ReadonlySet<string>): void {
  if (checked.size) localStorage.setItem(storageKey(memo), JSON.stringify([...checked]));
  else localStorage.removeItem(storageKey(memo));
}

export function readFollowProgress(memo: ColorMemo): { done: number; total: number } {
  return { done: readFollowChecks(memo).size, total: memo.groups.reduce((sum, group) => sum + group.params.length, 0) };
}
