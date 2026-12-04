import { openDB, type DBSchema } from 'idb';
import { SEED_MEMOS } from '../data/seedMemos';
import { inferStyleCategory, isSourceApp, isStyleCategory, MAX_MEMO_IMAGES, type ColorMemo, type FilmRoll, type GradingProof, type MemoDraft, type StoredImage } from '../types/memo';
import { blobToDataUrl, resolveImageUrl } from '../utils/webPlatform';

type StoredMemo = Omit<ColorMemo, 'category'> & { category?: ColorMemo['category'] };

function normalizeMemo(memo: StoredMemo): ColorMemo {
  return { ...memo, category: isStyleCategory(memo.category) ? memo.category : inferStyleCategory(memo) };
}

interface ColorMemoDB extends DBSchema {
  memos: { key: string; value: StoredMemo; indexes: { 'by-roll': string } };
  meta: { key: 'gallery-initialized' | 'last-frame-number' | 'rolls-seeded'; value: true | number };
  drafts: { key: 'active-new-draft'; value: MemoDraft };
  rolls: { key: string; value: FilmRoll };
  proofs: { key: string; value: GradingProof };
}

const starterRolls = [
  { id: 'roll-summer-daylight', name: '夏日晴空卷', stockCode: '250D', memoIds: ['seed-kamakura-daylight', 'seed-kamakura', 'seed-misty-cedar'] },
  { id: 'roll-warm-night', name: '胶片光影卷', stockCode: 'PORTRA 400', memoIds: ['seed-golden-cafe', 'seed-tokyo-neon'] },
];

function addSeedMemos(store: { add(memo: ColorMemo): Promise<string> }, existingIds: string[]) {
  const existing = new Set(existingIds);
  return SEED_MEMOS.filter(memo => !existing.has(memo.id)).map(memo => store.add(memo));
}

let database: ReturnType<typeof initialize> | undefined;

async function initialize() {
  let blockedTimer: number | undefined;
  let timedOut = false;
  let openReject: ((reason: Error) => void) | undefined;
  let opened: Awaited<ReturnType<typeof openDB<ColorMemoDB>>> | undefined;

  const openPromise = openDB<ColorMemoDB>('colormemo-db', 3, {
    upgrade(connection, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        connection.createObjectStore('memos', { keyPath: 'id' });
        connection.createObjectStore('meta');
      }
      if (!connection.objectStoreNames.contains('drafts')) {
        connection.createObjectStore('drafts', { keyPath: 'id' });
      }
      if (oldVersion < 3) {
        tx.objectStore('memos').createIndex('by-roll', 'rollId', { unique: false });
        connection.createObjectStore('rolls', { keyPath: 'id' });
        connection.createObjectStore('proofs', { keyPath: 'memoId' });
      }
    },
    blocked() {
      if (blockedTimer !== undefined) return;
      blockedTimer = window.setTimeout(() => {
        timedOut = true;
        openReject?.(new Error('其他标签页正在使用旧版图库，请刷新或关闭其他 ColorMemo 标签页后点击重试。'));
      }, 2500);
    },
    blocking(_currentVersion, _blockedVersion, event) {
      opened?.close();
      (event.target as IDBDatabase | null)?.close();
      database = undefined;
    },
    terminated() {
      database = undefined;
    },
  });

  const db = await new Promise<Awaited<ReturnType<typeof openDB<ColorMemoDB>>>>((resolve, reject) => {
    openReject = reject;
    const fallbackTimer = window.setTimeout(() => {
      timedOut = true;
      reject(new Error('其他标签页正在使用旧版图库，请刷新或关闭其他 ColorMemo 标签页后点击重试。'));
    }, 4500);
    openPromise.then(connection => {
      clearTimeout(blockedTimer);
      clearTimeout(fallbackTimer);
      if (timedOut) {
        connection.close();
        return;
      }
      opened = connection;
      resolve(connection);
    }, error => {
      clearTimeout(blockedTimer);
      clearTimeout(fallbackTimer);
      if (!timedOut) reject(error);
    });
  });

  try {
    const tx = db.transaction(['memos', 'meta', 'rolls'], 'readwrite');
    const memos = tx.objectStore('memos');
    const meta = tx.objectStore('meta');
    const [initialized, count] = await Promise.all([meta.get('gallery-initialized'), memos.count()]);
    if (!initialized) {
      await Promise.all([...(count === 0 ? addSeedMemos(memos, []) : []), meta.put(true, 'gallery-initialized')]);
    }
    if (!await meta.get('rolls-seeded')) {
      const rolls = tx.objectStore('rolls');
      if (await rolls.count() === 0) {
        const now = new Date().toISOString();
        for (const { memoIds, ...roll } of starterRolls) {
          const matches = (await Promise.all(memoIds.map(id => memos.get(id)))).filter(memo => memo !== undefined);
          if (!matches.length) continue;
          await Promise.all([
            rolls.add({ ...roll, createdAt: now, updatedAt: now }),
            ...matches.filter(memo => !memo.rollId).map(memo => memos.put({ ...memo, rollId: roll.id })),
          ]);
        }
      }
      await meta.put(true, 'rolls-seeded');
    }
    await tx.done;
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

function sortMemos(memos: StoredMemo[]) {
  return memos.map(normalizeMemo).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.frameCode.localeCompare(b.frameCode));
}

export async function getAllMemos(): Promise<ColorMemo[]> {
  return sortMemos(await (await getDatabase()).getAll('memos'));
}

export async function getGallerySnapshot() {
  const db = await getDatabase();
  const tx = db.transaction(['memos', 'rolls', 'proofs']);
  const [memos, rolls, proofs] = await Promise.all([
    tx.objectStore('memos').getAll(), tx.objectStore('rolls').getAll(), tx.objectStore('proofs').getAll(), tx.done,
  ]);
  return { memos: sortMemos(memos), rolls, proofs };
}

export async function getAllRolls(): Promise<FilmRoll[]> {
  return (await getDatabase()).getAll('rolls');
}

export async function saveRoll(roll: FilmRoll): Promise<FilmRoll> {
  await (await getDatabase()).put('rolls', roll);
  return roll;
}

export async function deleteRoll(rollId: string): Promise<void> {
  const db = await getDatabase();
  const tx = db.transaction(['rolls', 'memos'], 'readwrite');
  const memos = tx.objectStore('memos');
  const assigned = await memos.index('by-roll').getAll(rollId);
  const updatedAt = new Date().toISOString();
  await Promise.all([
    tx.objectStore('rolls').delete(rollId),
    ...assigned.map(memo => memos.put({ ...memo, rollId: undefined, updatedAt })),
    tx.done,
  ]);
}

export async function assignMemoRoll(memoId: string, rollId?: string): Promise<ColorMemo | undefined> {
  const db = await getDatabase();
  const tx = db.transaction(['rolls', 'memos'], 'readwrite');
  const memos = tx.objectStore('memos');
  const [memo, roll] = await Promise.all([memos.get(memoId), rollId ? tx.objectStore('rolls').get(rollId) : undefined]);
  if (rollId && !roll) throw new Error('该胶卷已不存在。');
  if (!memo || memo.rollId === rollId) { await tx.done; return memo && normalizeMemo(memo); }
  const saved = { ...normalizeMemo(memo), rollId, updatedAt: new Date().toISOString() };
  await Promise.all([memos.put(saved), tx.done]);
  return saved;
}

export async function getAllProofs(): Promise<GradingProof[]> {
  return (await getDatabase()).getAll('proofs');
}

export async function getProof(memoId: string): Promise<GradingProof | undefined> {
  return (await getDatabase()).get('proofs', memoId);
}

export async function saveProof(proof: GradingProof): Promise<GradingProof> {
  const db = await getDatabase();
  const tx = db.transaction(['memos', 'proofs'], 'readwrite');
  if (!await tx.objectStore('memos').getKey(proof.memoId)) throw new Error('配方已不存在，无法保存样片。');
  await Promise.all([tx.objectStore('proofs').put(proof), tx.done]);
  return proof;
}

export async function deleteProof(memoId: string): Promise<void> {
  await (await getDatabase()).delete('proofs', memoId);
}

function frameNumber(code: string): number {
  const number = Number(code.match(/^FRM (\d+)[A-Z]$/)?.[1]);
  return Number.isSafeInteger(number) && number < 1_000_000_000 ? number : 0;
}
const formatFrame = (value: number) => `FRM ${String(value).padStart(2, '0')}A`;
const highestFrame = (memos: readonly Pick<ColorMemo, 'frameCode'>[], start = 4) =>
  memos.reduce((highest, memo) => Math.max(highest, frameNumber(memo.frameCode)), start);

export async function saveMemo(memo: ColorMemo, { restoreFrame = false, proof }: { restoreFrame?: boolean; proof?: GradingProof } = {}): Promise<ColorMemo> {
  if (proof && proof.memoId !== memo.id) throw new Error('个人样片与配方不匹配。');
  const db = await getDatabase();
  const tx = db.transaction(['memos', 'meta', 'rolls', 'proofs'], 'readwrite');
  const store = tx.objectStore('memos');
  const meta = tx.objectStore('meta');
  const existing = await store.get(memo.id);
  const rollId = Object.hasOwn(memo, 'rollId') ? memo.rollId : existing?.rollId;
  const assigned = rollId && await tx.objectStore('rolls').getKey(rollId) ? rollId : undefined;
  const saveProofWithMemo = () => proof ? tx.objectStore('proofs').put(proof) : undefined;
  if (existing) {
    const saved = { ...memo, rollId: assigned, frameCode: existing.frameCode, favorite: existing.favorite };
    await Promise.all([store.put(saved), saveProofWithMemo(), tx.done]);
    return saved;
  }
  const last = await meta.get('last-frame-number');
  const archived = restoreFrame || typeof last !== 'number' ? await store.getAll() : [];
  const latest = typeof last === 'number' ? last : highestFrame(archived);
  const frame = frameNumber(memo.frameCode);
  const keepFrame = restoreFrame && frame > 0 && !archived.some(item => item.frameCode === memo.frameCode);
  const number = keepFrame ? Math.max(latest, frame) : latest + 1;
  const saved = { ...memo, rollId: assigned, frameCode: keepFrame ? memo.frameCode : formatFrame(number) };
  await Promise.all([store.put(saved), saveProofWithMemo(), meta.put(number, 'last-frame-number'), tx.done]);
  return saved;
}

export async function deleteMemo(id: string): Promise<{ memo: ColorMemo; proof?: GradingProof } | undefined> {
  const db = await getDatabase();
  const tx = db.transaction(['memos', 'proofs'], 'readwrite');
  const memos = tx.objectStore('memos');
  const proofs = tx.objectStore('proofs');
  const [memo, proof] = await Promise.all([memos.get(id), proofs.get(id)]);
  await Promise.all([memos.delete(id), proofs.delete(id), tx.done]);
  return memo && { memo: normalizeMemo(memo), proof };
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
  const tx = db.transaction(['memos', 'meta', 'drafts', 'rolls', 'proofs'], 'readwrite');
  const meta = tx.objectStore('meta');
  await Promise.all([
    tx.objectStore('memos').clear(),
    tx.objectStore('drafts').clear(),
    tx.objectStore('rolls').clear(),
    tx.objectStore('proofs').clear(),
    meta.put(true, 'gallery-initialized'),
    meta.put(true, 'rolls-seeded'),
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
const imageDataUrl = /^data:image\/(?:jpe?g|png|webp|avif|gif);base64,[a-z\d+/]+={0,2}$/i;
function validImageUrl(url: string): boolean {
  if (url.length > 16 * 1024 * 1024 || url.trim() !== url) return false;
  if (sampleUrl.test(url)) return true;
  if (!imageDataUrl.test(url)) return false;
  const remainder = (url.length - url.indexOf(',') - 1) % 4;
  return url.endsWith('=') ? remainder === 0 : remainder !== 1;
}

async function embedSample(image: StoredImage): Promise<StoredImage> {
  if (!sampleUrl.test(image.dataUrl)) return image;
  try {
    const response = await fetch(resolveImageUrl(image.dataUrl), { signal: AbortSignal.timeout(8_000) });
    if (response.ok) {
      const encoded = await blobToDataUrl(await response.blob());
      if (validImageUrl(encoded)) return { ...image, dataUrl: encoded };
    }
  } catch {
    // The bundled sample path remains usable when the asset is unavailable during export.
  }
  return image;
}

export async function exportBackupJson(): Promise<File> {
  const { memos, rolls, proofs } = await getGallerySnapshot();
  const exportedAt = new Date().toISOString();
  const embedded = await Promise.all(memos.map(async memo => ({ ...memo, images: await Promise.all(memo.images.map(embedSample)) })));
  const embeddedProofs = await Promise.all(proofs.map(async proof => ({
    ...proof, original: await embedSample(proof.original), graded: await embedSample(proof.graded),
  })));
  return new File([JSON.stringify({ version: 2, exportedAt, memos: embedded, rolls, proofs: embeddedProofs }, null, 2)],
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
    typeof value.dataUrl === 'string' && validImageUrl(value.dataUrl) &&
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

const isDate = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const inRange = (value: unknown, max: number) => typeof value === 'number' && value >= 0 && value <= max;

function isRoll(value: unknown): value is FilmRoll {
  return isRecord(value) && nonEmptyString(value.id) && nonEmptyString(value.name) &&
    (value.stockCode === undefined || nonEmptyString(value.stockCode)) &&
    isDate(value.createdAt) && isDate(value.updatedAt);
}

function isProof(value: unknown): value is GradingProof {
  return isRecord(value) && nonEmptyString(value.memoId) && isImage(value.original) && isImage(value.graded) &&
    inRange(value.intensity, 150) && inRange(value.split, 100) && isDate(value.updatedAt);
}

function mergeRecords<T extends { updatedAt: string }>(current: T[], incoming: T[], key: (record: T) => string, prepare = (record: T, _existing?: T) => record) {
  const merged = new Map(current.map(record => [key(record), record]));
  const writes: T[] = [];
  for (const record of incoming) {
    const id = key(record);
    const existing = merged.get(id);
    if (existing && Date.parse(existing.updatedAt) > Date.parse(record.updatedAt)) continue;
    const saved = prepare(record, existing);
    merged.set(id, saved);
    writes.push(saved);
  }
  return { merged, writes };
}

export async function importBackupJson(file: File): Promise<{ memos: number; rolls: number; proofs: number }> {
  let backup: unknown;
  try {
    backup = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法读取备份，请选择有效的 JSON 文件。');
  }
  if (!isRecord(backup) || (backup.version !== 1 && backup.version !== 2) || !Array.isArray(backup.memos)) {
    throw new Error('备份格式或版本不受支持。');
  }
  const legacy = backup.version === 1;
  if (!backup.memos.every(isMemo) || !uniqueIds(backup.memos) ||
    (!legacy && backup.memos.some(memo => memo.rollId !== undefined && !nonEmptyString(memo.rollId)))) {
    throw new Error('备份中的备忘录不完整或含有重复记录。未导入数据。');
  }

  const incomingRolls = legacy ? [] : backup.rolls;
  const incomingProofs = legacy ? [] : backup.proofs;
  if (!Array.isArray(incomingRolls) || !incomingRolls.every(isRoll) || !uniqueIds(incomingRolls) ||
    !Array.isArray(incomingProofs) || !incomingProofs.every(isProof) ||
    new Set(incomingProofs.map(proof => proof.memoId)).size !== incomingProofs.length) {
    throw new Error('备份中的胶卷或个人样片格式无效，或含有重复记录。未导入数据。');
  }

  const db = await getDatabase();
  const tx = db.transaction(['memos', 'rolls', 'proofs', 'meta'], 'readwrite');
  const memoStore = tx.objectStore('memos');
  const rollStore = tx.objectStore('rolls');
  const proofStore = tx.objectStore('proofs');
  const meta = tx.objectStore('meta');
  const [localMemos, localRolls, localProofs, last] = await Promise.all([
    memoStore.getAll(), rollStore.getAll(), proofStore.getAll(), meta.get('last-frame-number'),
  ]);
  const rolls = mergeRecords(localRolls, incomingRolls, roll => roll.id);
  const memos = mergeRecords(localMemos, backup.memos, memo => memo.id, (memo, existing) =>
    normalizeMemo(legacy ? { ...memo, rollId: existing?.rollId } : memo));
  const proofs = mergeRecords(localProofs, incomingProofs, proof => proof.memoId);
  if (!legacy && (backup.memos.some(memo => memo.rollId && !rolls.merged.has(memo.rollId)) ||
    incomingProofs.some(proof => !memos.merged.has(proof.memoId)))) {
    await tx.done;
    throw new Error('备份引用了不存在的胶卷或配方。未导入数据。');
  }
  // Keep the previous high-water mark even when an imported update replaces its frame code.
  const highWater = highestFrame([...localMemos, ...memos.writes], typeof last === 'number' ? last : 4);
  await Promise.all([
    ...rolls.writes.map(roll => rollStore.put(roll)),
    ...memos.writes.map(memo => memoStore.put(memo)),
    ...proofs.writes.map(proof => proofStore.put(proof)),
    meta.put(highWater, 'last-frame-number'),
    tx.done,
  ]);
  return { memos: memos.writes.length, rolls: rolls.writes.length, proofs: proofs.writes.length };
}
