import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const NOTE_DOMAINS = ['xhslink.com', 'xhslink.cn', 'xiaohongshu.com', 'rednote.com', 'douyin.com', 'iesdouyin.com'];
const IMAGE_DOMAINS = ['xhscdn.com', 'xiaohongshu.com', 'douyinpic.com', 'byteimg.com'];
const MOBILE_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

function allowedUrl(input: string, domains: string[], base?: URL): URL | undefined {
  if (!URL.canParse(input, base)) return;
  const url = new URL(input, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) return;
  if (!domains.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))) return;
  url.hash = '';
  return url;
}

async function fetchPublic(url: URL, domains: string[], headers: HeadersInit, signal: AbortSignal) {
  let target = url;
  for (let count = 0; count <= 5; count++) {
    const response = await fetch(target, { headers, signal, redirect: 'manual' });
    if (![301, 302, 303, 307, 308].includes(response.status)) return { response, url: target };
    await response.body?.cancel();
    const location = response.headers.get('location');
    const next = location && allowedUrl(location, domains, target);
    if (!next) throw new Error('Unsupported redirect');
    target = next;
  }
  throw new Error('Too many redirects');
}

async function readBounded(response: Response, limit: number) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > limit) throw new Error('Response is too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeHtml(input: string) {
  return input.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, entity: string) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? original;
    const value = entity.slice(1).toLowerCase();
    const point = value.startsWith('x') ? Number.parseInt(value.slice(1), 16) : Number(value);
    return point <= 0x10ffff ? String.fromCodePoint(point) : original;
  });
}

function parseMetadata(html: string) {
  const meta = new Map<string, string[]>();
  for (const match of html.matchAll(/<meta\b((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi)) {
    const attrs = new Map(Array.from(match[1].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g),
      ([, key, double, single, bare]) => [key.toLowerCase(), double ?? single ?? bare]));
    const key = (attrs.get('property') ?? attrs.get('name'))?.toLowerCase();
    const content = attrs.get('content');
    if (key && content) meta.set(key, [...(meta.get(key) ?? []), decodeHtml(content).trim()]);
  }
  return {
    title: (meta.get('og:title')?.[0] || decodeHtml(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ''))
      .trim().replace(/\s*[-–—|·]\s*(?:小红书|抖音|RedNote)\s*$/i, ''),
    description: meta.get('og:description')?.[0] || meta.get('description')?.[0] || '',
    images: ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image'].flatMap(key => meta.get(key) ?? []),
  };
}

interface RawNoteImage {
  index: number;
  url: string;
  width: number;
  height: number;
}

function selectTutorialImageUrls(rawImages: RawNoteImage[], desc: string, maxCount = 7): string[] {
  const valid = rawImages.filter(item => Boolean(item.url));
  if (valid.length <= maxCount) return valid.map(item => item.url);

  const total = valid.length;
  const chosen = new Set<number>([0]);

  // 1. Parse explicit page ranges or tail counts mentioned in the note description (e.g. "12-16页", "最后5张", "图3-6")
  for (const match of desc.matchAll(/(?:第|最后|图|页|[Pp])\s*(\d{1,2})\s*[-~～到至]\s*(\d{1,2})/g)) {
    const start = Math.max(1, Number(match[1]));
    const end = Math.min(total, Number(match[2]));
    if (start <= end && end - start <= 10) {
      for (let p = start; p <= end; p++) chosen.add(p - 1);
    }
  }
  for (const match of desc.matchAll(/最后\s*(\d{1,2})\s*[张页图]/g)) {
    const tail = Math.min(total, Math.max(1, Number(match[1])));
    for (let i = total - tail; i < total; i++) chosen.add(i);
  }

  // 2. Prioritize screenshot-sized images when mixed with high-res camera photos
  const maxDim = Math.max(...valid.map(item => Math.max(item.width, item.height)), 0);
  if (maxDim >= 2600) {
    for (let i = 1; i < total; i++) {
      const dim = Math.max(valid[i].width, valid[i].height);
      if (dim > 0 && dim <= 2200) chosen.add(i);
    }
  }

  // 3. Fill remaining slots from the end of the carousel (most tutorials place parameter screenshots on the last pages)
  for (let i = total - 1; i >= 1 && chosen.size < maxCount; i--) {
    chosen.add(i);
  }

  const ordered = [...chosen].sort((a, b) => a - b);
  // If more than maxCount were matched, always keep cover (0) plus the last (maxCount - 1) parameter pages
  const finalIndices = ordered.length <= maxCount
    ? ordered
    : [0, ...ordered.filter(i => i !== 0).slice(-(maxCount - 1))];
  return finalIndices.map(i => valid[i].url);
}

function parseXiaohongshuState(html: string): { title: string; description: string; images: string[] } | undefined {
  const match = /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i.exec(html);
  if (!match) return;
  try {
    const sanitized = match[1].replace(/([:[,]\s*)undefined\b/g, '$1null');
    const state = JSON.parse(sanitized) as Record<string, unknown>;
    const noteDataWrapper = (state.noteData as { data?: { noteData?: Record<string, unknown> } } | undefined)?.data?.noteData;
    const desktopMap = (state.note as { noteDetailMap?: Record<string, { note?: Record<string, unknown> }> } | undefined)?.noteDetailMap;
    const desktopNote = desktopMap ? Object.values(desktopMap).find(entry => entry?.note)?.note : undefined;
    const note = noteDataWrapper ?? desktopNote;
    if (!note) return;

    const title = typeof note.title === 'string' ? note.title.trim() : '';
    const desc = typeof note.desc === 'string' ? note.desc.trim() : '';
    const rawTags = Array.isArray(note.tagList)
      ? note.tagList.map(item => (typeof (item as { name?: unknown })?.name === 'string' ? (item as { name: string }).name.trim() : '')).filter(Boolean)
      : [];
    const tagLine = rawTags.length && !desc.includes('#') ? '\n' + rawTags.map(tag => `#${tag}`).join(' ') : '';
    const description = (desc + tagLine).trim();

    const imageList = Array.isArray(note.imageList) ? note.imageList : [];
    const rawImages: RawNoteImage[] = imageList.map((item, index) => {
      const record = item as {
        width?: unknown;
        height?: unknown;
        url?: unknown;
        urlDefault?: unknown;
        infoList?: { imageScene?: unknown; url?: unknown }[];
      };
      const preferred = Array.isArray(record.infoList)
        ? record.infoList.find(info => info?.imageScene === 'H5_DTL' || info?.imageScene === 'WB_DFT')?.url ?? record.infoList[0]?.url
        : undefined;
      const rawUrl = typeof preferred === 'string' ? preferred
        : typeof record.urlDefault === 'string' ? record.urlDefault
        : typeof record.url === 'string' ? record.url : '';
      return {
        index,
        url: rawUrl.replace(/^http:\/\//i, 'https://'),
        width: typeof record.width === 'number' ? record.width : 0,
        height: typeof record.height === 'number' ? record.height : 0,
      };
    });

    if (!title && !description && !rawImages.some(item => item.url)) return;
    return { title, description, images: selectTutorialImageUrls(rawImages, description, 7) };
  } catch {
    return;
  }
}

async function fetchImage(url: URL, referer: string): Promise<string | undefined> {
  try {
    const { response } = await fetchPublic(url, IMAGE_DOMAINS, {
      Referer: referer, 'User-Agent': MOBILE_AGENT,
    }, AbortSignal.timeout(10_000));
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || !type || !/^image\/(?:jpeg|png|webp|avif|gif)$/.test(type)) {
      await response.body?.cancel();
      return;
    }
    const data = await readBounded(response, 10_000_000);
    return data.length ? 'data:' + type + ';base64,' + data.toString('base64') : undefined;
  } catch {
    // A failed CDN image leaves the note and other images available.
  }
}

function sendJson(res: ServerResponse, status: number, body: object) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function handleSocialNote(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: '仅支持 POST 请求。' });
    return;
  }

  let input: unknown;
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 8_192) {
        req.resume();
        sendJson(res, 413, { error: '分享链接请求过长。' });
        return;
      }
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    input = body?.url;
  } catch {
    sendJson(res, 400, { error: '请提供有效的分享链接。' });
    return;
  }

  const target = typeof input === 'string' && allowedUrl(input, NOTE_DOMAINS);
  if (!target) {
    sendJson(res, 400, { error: '仅支持小红书或抖音公开分享链接。' });
    return;
  }

  try {
    const { response, url } = await fetchPublic(target, NOTE_DOMAINS, {
      'User-Agent': MOBILE_AGENT,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    }, AbortSignal.timeout(10_000));
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Note page unavailable');
    }
    const html = (await readBounded(response, 4_000_000)).toString('utf8');
    const xhs = parseXiaohongshuState(html);
    const meta = xhs ?? parseMetadata(html);
    const urls = new Map<string, URL>();
    for (const raw of meta.images) {
      const image = allowedUrl(raw, IMAGE_DOMAINS, url);
      if (image) urls.set(image.href, image);
      if (urls.size === 7) break;
    }
    const images = await Promise.all([...urls.values()].map(image => fetchImage(image, url.origin + '/')));
    sendJson(res, 200, { title: meta.title, description: meta.description, images: images.filter(Boolean), resolvedUrl: url.href });
  } catch {
    sendJson(res, 200, { title: '', description: '', images: [], fallbackOnly: true });
  }
}

function resolveOcrAssetMap(): Map<string, { file: string; type: string }> {
  const rootPath = resolve(process.cwd(), 'package.json');
  const req = createRequire(rootPath);
  const map = new Map<string, { file: string; type: string }>();
  const workerPkgJson = req.resolve('tesseract.js/package.json');
  const workerPkg = dirname(workerPkgJson);
  const tesseractReq = createRequire(workerPkgJson);
  const corePkg = dirname(tesseractReq.resolve('tesseract.js-core/package.json'));
  const chiPkg = dirname(req.resolve('@tesseract.js-data/chi_sim/package.json'));
  const engPkg = dirname(req.resolve('@tesseract.js-data/eng/package.json'));

  map.set('/ocr/worker.min.js', { file: join(workerPkg, 'dist/worker.min.js'), type: 'text/javascript; charset=utf-8' });
  for (const name of readdirSync(corePkg)) {
    if (!name.includes('lstm.wasm')) continue;
    map.set('/ocr/core/' + name, {
      file: join(corePkg, name),
      type: name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8',
    });
  }
  map.set('/ocr/lang/chi_sim.traineddata.gz', { file: join(chiPkg, '4.0.0_best_int/chi_sim.traineddata.gz'), type: 'application/gzip' });
  map.set('/ocr/lang/eng.traineddata.gz', { file: join(engPkg, '4.0.0_best_int/eng.traineddata.gz'), type: 'application/gzip' });
  return map;
}

function localOcrAssetsPlugin(): Plugin {
  let assets: Map<string, { file: string; type: string }> | undefined;
  const getAssets = () => (assets ??= resolveOcrAssetMap());
  let outDir = 'dist';
  let basePrefix = '/';
  const serveOcr = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawPathname = req.url?.split('?', 1)[0] ?? '';
    const pathname = basePrefix !== '/' && rawPathname.startsWith(basePrefix)
      ? '/' + rawPathname.slice(basePrefix.length)
      : rawPathname;
    if (!pathname.startsWith('/ocr/')) { next(); return; }
    const entry = getAssets().get(pathname);
    if (!entry || !existsSync(entry.file)) { next(); return; }
    const body = readFileSync(entry.file);
    res.writeHead(200, {
      'Content-Type': entry.type,
      'Content-Length': body.byteLength,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    res.end(body);
  };
  return {
    name: 'colormemo-local-ocr-assets',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      basePrefix = config.base.endsWith('/') ? config.base : `${config.base}/`;
    },
    configureServer(server) {
      server.middlewares.use(serveOcr);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveOcr);
    },
    closeBundle() {
      for (const [route, { file }] of getAssets()) {
        if (!existsSync(file)) continue;
        const target = join(outDir, route.replace(/^\/+/, ''));
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(file, target);
      }
    },
  };
}

function socialNoteProxyPlugin(): Plugin {
  return {
    name: 'colormemo-social-note-proxy',
    configureServer(server) {
      server.middlewares.use('/api/parse-social-note', handleSocialNote);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/parse-social-note', handleSocialNote);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), localOcrAssetsPlugin(), socialNoteProxyPlugin()],
  build: {
    target: 'esnext',
  },
});
