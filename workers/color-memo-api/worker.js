import { Buffer } from 'node:buffer';

const DOMESTIC_XHS_DOMAINS = ['xhslink.com', 'xhslink.cn', 'xiaohongshu.com'];
const NOTE_DOMAINS = [...DOMESTIC_XHS_DOMAINS, 'rednote.com', 'douyin.com', 'iesdouyin.com'];
const IMAGE_DOMAINS = ['xhscdn.com', 'xiaohongshu.com', 'douyinpic.com', 'byteimg.com'];
const DOMESTIC_NOTES_ENDPOINT = 'http://127.0.0.1:17853/api/parse-social-note';
const NOTE_FOUND_HEADER = 'X-ColorMemo-Note-Found';
const MOBILE_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UPSTREAM_QWEN_URL = 'https://maas.qianwenaiapi.com/compatible-mode/v1/chat/completions';
const ENFORCED_MODEL = 'qwen3.8-flash';

const ENTITY_MAP = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.origin === 'https://cascatyy.github.io') return true;
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.cascatyy.workers.dev')) return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) return true;
    return false;
  } catch {
    return false;
  }
}

function corsHeaders(origin) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  if (origin && isAllowedOrigin(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    headers.set('Access-Control-Max-Age', '86400');
  }
  return headers;
}

function jsonResponse(body, status, origin) {
  const headers = corsHeaders(origin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

function allowedUrl(input, domains, base) {
  let url;
  try {
    url = base ? new URL(input, base) : new URL(input);
  } catch {
    return undefined;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) return undefined;
  if (!domains.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))) return undefined;
  url.hash = '';
  return url;
}

async function fetchPublic(url, domains, headers, signal) {
  let target = url;
  for (let count = 0; count <= 5; count++) {
    const response = await fetch(target.href, { headers, signal, redirect: 'manual' });
    if (![301, 302, 303, 307, 308].includes(response.status)) return { response, url: target };
    await response.body?.cancel();
    const location = response.headers.get('location');
    const next = location && allowedUrl(location, domains, target);
    if (!next) throw new Error('Unsupported redirect');
    target = next;
  }
  throw new Error('Too many redirects');
}

async function readBounded(response, limit) {
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        const merged = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return merged;
      }
      length += value.byteLength;
      if (length > limit) throw new Error('Response is too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function decodeHtml(input) {
  return input.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, entity) => {
    if (!entity.startsWith('#')) return ENTITY_MAP[entity.toLowerCase()] ?? original;
    const value = entity.slice(1).toLowerCase();
    const point = value.startsWith('x') ? Number.parseInt(value.slice(1), 16) : Number(value);
    return point <= 0x10ffff ? String.fromCodePoint(point) : original;
  });
}

function parseMetadata(html) {
  const meta = new Map();
  for (const match of html.matchAll(/<meta\b((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi)) {
    const attrs = new Map(
      Array.from(
        match[1].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g),
        ([, key, dbl, sgl, bare]) => [key.toLowerCase(), dbl ?? sgl ?? bare],
      ),
    );
    const key = (attrs.get('property') ?? attrs.get('name'))?.toLowerCase();
    const content = attrs.get('content');
    if (key && content) meta.set(key, [...(meta.get(key) ?? []), decodeHtml(content).trim()]);
  }
  return {
    title: (meta.get('og:title')?.[0] || decodeHtml(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ''))
      .trim()
      .replace(/\s*[-–—|·]\s*(?:小红书|抖音|RedNote)\s*$/i, ''),
    description: meta.get('og:description')?.[0] || meta.get('description')?.[0] || '',
    images: ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image'].flatMap(key => meta.get(key) ?? []),
  };
}

function selectTutorialImageUrls(rawImages, desc, maxCount = 7) {
  const valid = rawImages.filter(item => Boolean(item.url));
  if (valid.length <= maxCount) return valid.map(item => item.url);

  const total = valid.length;
  const chosen = new Set([0]);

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

  const maxDim = Math.max(...valid.map(item => Math.max(item.width, item.height)), 0);
  if (maxDim >= 2600) {
    for (let i = 1; i < total; i++) {
      const dim = Math.max(valid[i].width, valid[i].height);
      if (dim > 0 && dim <= 2200) chosen.add(i);
    }
  }

  for (let i = total - 1; i >= 1 && chosen.size < maxCount; i--) {
    chosen.add(i);
  }

  const ordered = [...chosen].sort((a, b) => a - b);
  const finalIndices = ordered.length <= maxCount ? ordered : [0, ...ordered.filter(i => i !== 0).slice(-(maxCount - 1))];
  return finalIndices.map(i => valid[i].url);
}

function parseXiaohongshuState(html) {
  const match = /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i.exec(html);
  if (!match) return undefined;
  try {
    const sanitized = match[1].replace(/([:[,]\s*)undefined\b/g, '$1null');
    const state = JSON.parse(sanitized);
    const noteDataWrapper = state?.noteData?.data?.noteData;
    const desktopMap = state?.note?.noteDetailMap;
    const desktopNote = desktopMap ? Object.values(desktopMap).find(entry => entry?.note)?.note : undefined;
    const note = noteDataWrapper ?? desktopNote;
    if (!note) return undefined;

    const title = typeof note.title === 'string' ? note.title.trim() : '';
    const desc = typeof note.desc === 'string' ? note.desc.trim() : '';
    const rawTags = Array.isArray(note.tagList)
      ? note.tagList.map(item => (typeof item?.name === 'string' ? item.name.trim() : '')).filter(Boolean)
      : [];
    const tagLine = rawTags.length && !desc.includes('#') ? '\n' + rawTags.map(tag => `#${tag}`).join(' ') : '';
    const description = (desc + tagLine).trim();

    const imageList = Array.isArray(note.imageList) ? note.imageList : [];
    const rawImages = imageList.map((record, index) => {
      const preferred = Array.isArray(record?.infoList)
        ? record.infoList.find(info => info?.imageScene === 'H5_DTL' || info?.imageScene === 'WB_DFT')?.url ??
          record.infoList[0]?.url
        : undefined;
      const rawUrl =
        typeof preferred === 'string'
          ? preferred
          : typeof record?.urlDefault === 'string'
            ? record.urlDefault
            : typeof record?.url === 'string'
              ? record.url
              : '';
      return {
        index,
        url: rawUrl.replace(/^http:\/\//i, 'https://'),
        width: typeof record?.width === 'number' ? record.width : 0,
        height: typeof record?.height === 'number' ? record.height : 0,
      };
    });

    if (!title && !description && !rawImages.some(item => item.url)) return undefined;
    return { title, description, images: selectTutorialImageUrls(rawImages, description, 7) };
  } catch {
    return undefined;
  }
}

async function fetchImageDataUrl(url, referer) {
  try {
    const { response } = await fetchPublic(
      url,
      IMAGE_DOMAINS,
      { Referer: referer, 'User-Agent': MOBILE_AGENT },
      AbortSignal.timeout(10_000),
    );
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || !type || !/^image\/(?:jpeg|png|webp|avif|gif)$/.test(type)) {
      await response.body?.cancel();
      return undefined;
    }
    const bytes = await readBounded(response, 8_000_000);
    return bytes.byteLength ? `data:${type};base64,${Buffer.from(bytes).toString('base64')}` : undefined;
  } catch {
    return undefined;
  }
}

async function fetchDomesticNote(service, target, signal) {
  try {
    const timeout = AbortSignal.timeout(18_000);
    const response = await service.fetch(new Request(DOMESTIC_NOTES_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: target.href }),
      signal: AbortSignal.any([signal, timeout]),
    }));
    if (response.ok && response.headers.get(NOTE_FOUND_HEADER) === '1') return response;
    await response.body?.cancel();
    console.log(JSON.stringify({ event: 'domestic_note_unavailable', status: response.status }));
  } catch (error) {
    console.log(JSON.stringify({ event: 'domestic_note_request_failed', error: error instanceof Error ? error.name : 'UnknownError' }));
  }
}

async function handleParseSocialNote(request, origin, domesticNotes) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: '仅支持 POST 请求。' }, 405, origin);
  }
  if (!isAllowedOrigin(origin)) {
    return jsonResponse({ error: '不允许的请求来源。' }, 403, origin);
  }

  let input;
  try {
    const raw = await readBounded(request, 8_192);
    const body = JSON.parse(new TextDecoder().decode(raw));
    input = body?.url;
  } catch {
    return jsonResponse({ error: '请提供有效的分享链接。' }, 400, origin);
  }

  const target = typeof input === 'string' ? allowedUrl(input, NOTE_DOMAINS) : undefined;
  if (!target) {
    return jsonResponse({ error: '仅支持小红书或抖音公开分享链接。' }, 400, origin);
  }

  if (domesticNotes && allowedUrl(target.href, DOMESTIC_XHS_DOMAINS)) {
    const result = await fetchDomesticNote(domesticNotes, target, request.signal);
    if (result) {
      const headers = corsHeaders(origin);
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return new Response(result.body, { status: 200, headers });
    }
  }

  try {
    const { response, url } = await fetchPublic(
      target,
      NOTE_DOMAINS,
      {
        'User-Agent': MOBILE_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      AbortSignal.timeout(12_000),
    );
    if (!response.ok || url.pathname.startsWith('/website-login/')) {
      await response.body?.cancel();
      const event = response.ok ? 'social_note_login_required' : 'social_note_http_error';
      console.error(JSON.stringify({ event, status: response.status, host: url.hostname }));
      return jsonResponse({ title: '', description: '', images: [], fallbackOnly: true }, 200, origin);
    }
    const htmlBytes = await readBounded(response, 4_000_000);
    const html = new TextDecoder().decode(htmlBytes);
    const xhs = parseXiaohongshuState(html);
    const meta = xhs ?? parseMetadata(html);
    const urls = new Map();
    for (const raw of meta.images) {
      const image = allowedUrl(raw, IMAGE_DOMAINS, url);
      if (image) urls.set(image.href, image);
      if (urls.size === 7) break;
    }
    const images = (await Promise.all([...urls.values()].map(img => fetchImageDataUrl(img, `${url.origin}/`)))).filter(Boolean);
    console.log(
      JSON.stringify({
        event: 'social_note_parsed',
        host: url.hostname,
        usedState: Boolean(xhs),
        imageCount: images.length,
        hasTitle: Boolean(meta.title),
      }),
    );
    const result = jsonResponse(
      {
        title: meta.title,
        description: meta.description,
        images,
        resolvedUrl: url.href,
      },
      200,
      origin,
    );
    if (images.length || meta.description) result.headers.set(NOTE_FOUND_HEADER, '1');
    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'social_note_failed',
        error: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
    return jsonResponse({ title: '', description: '', images: [], fallbackOnly: true }, 200, origin);
  }
}

async function handleVisionProxy(request, env, origin) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: '仅支持 POST 请求。' }, 405, origin);
  }
  if (!isAllowedOrigin(origin)) {
    return jsonResponse({ error: '不允许的请求来源。' }, 403, origin);
  }
  if (!env.QWEN_API_KEY) {
    return jsonResponse({ error: '服务端未配置视觉模型密钥。' }, 503, origin);
  }

  let payload;
  try {
    const raw = await readBounded(request, 8_500_000);
    payload = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return jsonResponse({ error: '请求体格式错误或体积超限。' }, 400, origin);
  }

  if (!payload || !Array.isArray(payload.messages) || payload.messages.length === 0 || payload.messages.length > 6) {
    return jsonResponse({ error: '无效的识别消息结构。' }, 400, origin);
  }

  const forwarded = {
    model: ENFORCED_MODEL,
    messages: payload.messages,
    temperature: typeof payload.temperature === 'number' ? Math.max(0, Math.min(1, payload.temperature)) : 0.1,
    max_tokens: Math.min(Math.max(256, Number(payload.max_tokens) || 2000), 2600),
    enable_thinking: false,
    stream: false,
  };
  if (payload.response_format && typeof payload.response_format === 'object') {
    forwarded.response_format = payload.response_format;
  }

  try {
    const upstream = await fetch(UPSTREAM_QWEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.QWEN_API_KEY}`,
      },
      body: JSON.stringify(forwarded),
      signal: AbortSignal.timeout(105_000),
    });

    const headers = corsHeaders(origin);
    headers.set('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    console.log(
      JSON.stringify({
        event: 'vision_proxy_complete',
        status: upstream.status,
        model: ENFORCED_MODEL,
      }),
    );
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'vision_proxy_error',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return jsonResponse({ error: '云端视觉识别上游响应超时或异常，请重试。' }, 502, origin);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse(
        {
          ok: true,
          service: 'color-memo-api',
          model: ENFORCED_MODEL,
          visionReady: Boolean(env.QWEN_API_KEY),
        },
        200,
        origin,
      );
    }

    if (url.pathname === '/api/parse-social-note') {
      return handleParseSocialNote(request, origin, env.DOMESTIC_NOTES);
    }

    if (url.pathname === '/api/vision/chat/completions') {
      return handleVisionProxy(request, env, origin);
    }

    return jsonResponse({ error: 'Not Found' }, 404, origin);
  },
};
