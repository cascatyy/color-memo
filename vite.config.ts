import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const NOTE_DOMAINS = ['xhslink.com', 'xiaohongshu.com', 'douyin.com', 'iesdouyin.com'];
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
      .trim().replace(/\s*[-–—|·]\s*(?:小红书|抖音)\s*$/, ''),
    description: meta.get('og:description')?.[0] || meta.get('description')?.[0] || '',
    images: ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image'].flatMap(key => meta.get(key) ?? []),
  };
}

async function fetchImage(url: URL, referer: string): Promise<string | undefined> {
  try {
    const { response } = await fetchPublic(url, IMAGE_DOMAINS, {
      Referer: referer, 'User-Agent': MOBILE_AGENT,
    }, AbortSignal.timeout(6_000));
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || !type || !/^image\/(?:jpeg|png|webp|avif|gif)$/.test(type)) {
      await response.body?.cancel();
      return;
    }
    const data = await readBounded(response, 5_000_000);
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
    const meta = parseMetadata((await readBounded(response, 4_000_000)).toString('utf8'));
    const urls = new Map<string, URL>();
    for (const raw of meta.images) {
      const image = allowedUrl(raw, IMAGE_DOMAINS, url);
      if (image) urls.set(image.href, image);
      if (urls.size === 4) break;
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
