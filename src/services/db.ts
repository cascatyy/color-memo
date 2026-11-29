import { openDB, type DBSchema } from 'idb';
import { SEED_MEMOS } from '../data/seedMemos';
import { inferStyleCategory, isSourceApp, isStyleCategory, MAX_MEMO_IMAGES, type ColorMemo, type MemoDraft, type StoredImage } from '../types/memo';
import { blobToDataUrl, resolveImageUrl } from '../utils/webPlatform';

type StoredMemo = Omit<ColorMemo, 'category'> & { category?: ColorMemo['category'] };

function normalizeMemo(memo: StoredMemo): ColorMemo {
  return { ...memo, category: isStyleCategory(memo.category) ? memo.category : inferStyleCategory(memo) };
}

interface ColorMemoDB extends DBSchema {
  memos: { key: string; value: StoredMemo };
  meta: { key: 'gallery-initialized' | 'last-frame-number'; value: true | number };
  drafts: { key: 'active-new-draft'; value: MemoDraft };
}

function addSeedMemos(store: { add(memo: ColorMemo): Promise<string> }, existingIds: string[]) {
  const existing = new Set(existingIds);
  return SEED_MEMOS.filter(memo => !existing.has(memo.id)).map(memo => store.add(memo));
}

let database: ReturnType<typeof initialize> | undefined;

async function initialize() {
  const db = await openDB<ColorMemoDB>('colormemo-db', 2, {
    upgrade(connection, oldVersion) {
      if (oldVersion < 1) {
        connection.createObjectStore('memos', { keyPath: 'id' });
        connection.createObjectStore('meta');
      }
      if (!connection.objectStoreNames.contains('drafts')) {
        connection.createObjectStore('drafts', { keyPath: 'id' });
      }
    },
  });

  try {
    const tx = db.transaction(['memos', 'meta'], 'readwrite');
    const memos = tx.objectStore('memos');
    const meta = tx.objectStore('meta');
    const [initialized, count] = await Promise.all([meta.get('gallery-initialized'), memos.count()]);
    if (!initialized) {
      await Promise.all([
        ...(count === 0 ? addSeedMemos(memos, []) : []),
        meta.put(true, 'gallery-initialized'),
        tx.done,
      ]);
    } else {
      await tx.done;
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function getDatabase() {
  database ??= initialize().catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}

export async function getAllMemos(): Promise<ColorMemo[]> {
  const db = await getDatabase();
  const memos = await db.getAll('memos');
  return memos.map(normalizeMemo).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.frameCode.localeCompare(b.frameCode));
}

function frameNumber(code: string): number {
  const number = Number(code.match(/^FRM (\d+)[A-Z]$/)?.[1]);
  return Number.isSafeInteger(number) && number < 1_000_000_000 ? number : 0;
}
const formatFrame = (value: number) => `FRM ${String(value).padStart(2, '0')}A`;
const highestFrame = (memos: readonly Pick<ColorMemo, 'frameCode'>[], start = 4) =>
  memos.reduce((highest, memo) => Math.max(highest, frameNumber(memo.frameCode)), start);

export async function saveMemo(memo: ColorMemo): Promise<ColorMemo> {
  const db = await getDatabase();
  const tx = db.transaction(['memos', 'meta'], 'readwrite');
  const store = tx.objectStore('memos');
  const meta = tx.objectStore('meta');
  const existing = await store.get(memo.id);
  if (existing) {
    const saved = { ...memo, frameCode: existing.frameCode, favorite: existing.favorite };
    await Promise.all([store.put(saved), tx.done]);
    return saved;
  }
  const last = await meta.get('last-frame-number');
  const number = (typeof last === 'number' ? last : highestFrame(await store.getAll())) + 1;
  const saved = { ...memo, frameCode: formatFrame(number) };
  await Promise.all([store.put(saved), meta.put(number, 'last-frame-number'), tx.done]);
  return saved;
}

export async function deleteMemo(id: string): Promise<void> {
  const db = await getDatabase();
  await db.delete('memos', id);
}

export async function toggleFavorite(id: string): Promise<ColorMemo | undefined> {
  const db = await getDatabase();
  const tx = db.transaction('memos', 'readwrite');
  const memo = await tx.store.get(id);
  if (!memo) {
    await tx.done;
    return undefined;
  }
  const updated = { ...normalizeMemo(memo), favorite: !memo.favorite, updatedAt: new Date().toISOString() };
  await Promise.all([tx.store.put(updated), tx.done]);
  return updated;
}

export async function clearAllMemos(): Promise<void> {
  const db = await getDatabase();
  const tx = db.transaction(['memos', 'meta', 'drafts'], 'readwrite');
  const meta = tx.objectStore('meta');
  await Promise.all([
    tx.objectStore('memos').clear(),
    tx.objectStore('drafts').clear(),
    meta.put(true, 'gallery-initialized'),
    meta.delete('last-frame-number'),
    tx.done,
  ]);
}

export async function getActiveDraft(): Promise<MemoDraft | undefined> {
  const db = await getDatabase();
  return db.get('drafts', 'active-new-draft');
}

export async function saveActiveDraft(draft: Omit<MemoDraft, 'id'>): Promise<MemoDraft> {
  const db = await getDatabase();
  const record: MemoDraft = { ...draft, id: 'active-new-draft' };
  await db.put('drafts', record);
  return record;
}

export async function clearActiveDraft(): Promise<void> {
  const db = await getDatabase();
  await db.delete('drafts', 'active-new-draft');
}

export async function restoreSeedMemos(): Promise<number> {
  const db = await getDatabase();
  const tx = db.transaction('memos', 'readwrite');
  const existing = await tx.store.getAllKeys();
  const additions = addSeedMemos(tx.store, existing);
  await Promise.all([...additions, tx.done]);
  return additions.length;
}

const sampleUrl = /^\/samples\/[\w-]+\.(?:jpe?g|png|webp)$/i;
const imageDataUrl = /^data:image\/(?:jpe?g|png|webp|avif|gif);base64,[a-z\d+/]+=*$/i;

async function embedSample(image: StoredImage): Promise<StoredImage> {
  if (!sampleUrl.test(image.dataUrl)) return image;
  try {
    const response = await fetch(resolveImageUrl(image.dataUrl), { signal: AbortSignal.timeout(8_000) });
    if (response.ok) {
      const encoded = await blobToDataUrl(await response.blob());
      if (imageDataUrl.test(encoded)) return { ...image, dataUrl: encoded };
    }
  } catch {
    // The bundled sample path remains usable when the asset is unavailable during export.
  }
  return image;
}

export async function exportBackupJson(): Promise<File> {
  const memos = await getAllMemos();
  const exportedAt = new Date().toISOString();
  const embedded = await Promise.all(memos.map(async memo => ({ ...memo, images: await Promise.all(memo.images.map(embedSample)) })));
  return new File([JSON.stringify({ version: 1, exportedAt, memos: embedded }, null, 2)],
    `colormemo-${exportedAt.slice(0, 10)}.json`, { type: 'application/json' });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validDimension(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0);
}

function isImage(value: unknown): value is StoredImage {
  return isRecord(value) && nonEmptyString(value.id) && nonEmptyString(value.name) &&
    typeof value.dataUrl === 'string' && (sampleUrl.test(value.dataUrl) || imageDataUrl.test(value.dataUrl)) &&
    validDimension(value.width) && validDimension(value.height) && (value.kind === undefined || value.kind === 'palette');
}

function isParam(value: unknown): boolean {
  return isRecord(value) && nonEmptyString(value.id) && nonEmptyString(value.key) && nonEmptyString(value.value) &&
    (value.hint === undefined || typeof value.hint === 'string');
}

function uniqueIds(values: { id: string }[]): boolean {
  return new Set(values.map(value => value.id)).size === values.length;
}

function isMemo(value: unknown): value is StoredMemo {
  if (!isRecord(value)) return false;
  const { id, frameCode, title, sourceApp, tags, coverImageId, images, groups, note, favorite, createdAt, updatedAt } = value;
  if (!nonEmptyString(id) || !nonEmptyString(frameCode) || !nonEmptyString(title) || !isSourceApp(sourceApp) ||
    !Array.isArray(tags) || !tags.every(nonEmptyString) || typeof coverImageId !== 'string' ||
    !Array.isArray(images) || images.length > MAX_MEMO_IMAGES || !images.every(isImage) || !uniqueIds(images) ||
    typeof note !== 'string' || typeof favorite !== 'boolean' ||
    typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
    typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) return false;

  if (images.length ? !images.some(image => image.id === coverImageId) : coverImageId !== '') return false;
  if (value.category !== undefined && !isStyleCategory(value.category)) return false;
  if (value.sourceUrl !== undefined && (typeof value.sourceUrl !== 'string' || !URL.canParse(value.sourceUrl) ||
    !['http:', 'https:'].includes(new URL(value.sourceUrl).protocol))) return false;
  return Array.isArray(groups) && groups.every(group => isRecord(group) && nonEmptyString(group.id) &&
    nonEmptyString(group.groupName) && Array.isArray(group.params) && group.params.every(isParam) && uniqueIds(group.params)) &&
    uniqueIds(groups);
}

export async function importBackupJson(file: File): Promise<number> {
  let backup: unknown;
  try {
    backup = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法读取备份，请选择有效的 JSON 文件。');
  }
  if (!isRecord(backup) || backup.version !== 1 || !Array.isArray(backup.memos)) {
    throw new Error('备份格式或版本不受支持。');
  }
  if (!backup.memos.every(isMemo) || !uniqueIds(backup.memos)) {
    throw new Error('备份中的备忘录不完整或含有重复记录。未导入数据。');
  }

  const db = await getDatabase();
  const tx = db.transaction(['memos', 'meta'], 'readwrite');
  const store = tx.objectStore('memos');
  const meta = tx.objectStore('meta');
  const candidates = await Promise.all(backup.memos.map(async memo => ({ memo, existing: await store.get(memo.id) })));
  const writes = candidates.filter(({ memo, existing }) => !existing || Date.parse(memo.updatedAt) >= Date.parse(existing.updatedAt));
  const pending = writes.map(({ memo }) => store.put(normalizeMemo(memo)));
  const last = await meta.get('last-frame-number');
  if (typeof last === 'number' && writes.length) pending.push(meta.put(highestFrame(writes.map(({ memo }) => memo), last), 'last-frame-number'));
  await Promise.all([...pending, tx.done]);
  return writes.length;
}
