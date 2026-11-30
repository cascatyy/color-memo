import { API_ORIGIN } from '../config/api';
import { inferStyleCategory, MAX_MEMO_IMAGES, SOURCE_APP_META, STYLE_CATEGORY_META, type AISettings, type ColorParamGroup, type ExtractedMemo, type SourceApp, type StoredImage } from '../types/memo';
import { assetUrl, compressImageFile } from '../utils/webPlatform';
import { extractParamsFromSocialNote, isVisionReady } from './aiVision';

type Parameter = [key: string, aliases: string, text?: true];
const MIXER = 'HSL / 混色器';
const parameterGroups: [group: string, parameters: Parameter[]][] = [
  ['光效', [
    ['曝光', '曝光度|exposure'], ['鲜明度', '鲜明|brilliance'], ['光感', 'light perception|light sense'],
    ['高光', '亮部|highlights?'], ['阴影', '暗部|shadows?'], ['对比度', '对比|contrast'],
    ['亮度', 'brightness'], ['黑点', 'black point'], ['白色色阶', '白色色调|白色|whites?'],
    ['黑色色阶', '黑色色调|黑色|blacks?'], ['高光色调', 'highlight tone'], ['阴影色调', 'shadow tone'],
    ['曝光补偿', 'exposure comp(?:ensation)?'], ['中间调', '中间色调|midtones?'], ['伽马', 'gamma'],
  ]],
  ['颜色', [
    ['饱和度', '饱和|saturation'], ['自然饱和度', '自然饱和|自然鲜艳度|自然鲜艳|鲜艳度|vibrance'],
    ['色温', '暖色调|暖色|warmth|temperature|temp'], ['色调', '色偏|tint'], ['色彩', 'colou?r'],
    ['色相', 'hue'], ['明度', 'luminance|lightness'], ['色彩平衡', 'colou?r balance', true],
    ['全局色相', 'global hue'], ['全局饱和度', 'global saturation'], ['全局明度', 'global luminance'],
    ['混合', 'blending'], ['平衡', 'balance'], ['红原色色相', 'red primary hue'],
    ['红原色饱和度', 'red primary saturation'], ['绿原色色相', 'green primary hue'],
    ['绿原色饱和度', 'green primary saturation'], ['蓝原色色相', 'blue primary hue'],
    ['蓝原色饱和度', 'blue primary saturation'],
  ]],
  ['曲线与细节', [
    ['曲线', '色调曲线|tone curve|curves?', true], ['色阶', 'levels?', true],
    ['锐度', 'sharpness'], ['锐化', 'sharpening'], ['清晰度', '清晰|clarity|definition'],
    ['纹理', 'texture'], ['去朦胧', '去雾霾|去雾|dehaze'], ['结构', 'structure'],
    ['降噪', '噪点消除|noise reduction|denoise'], ['明亮度降噪', '亮度降噪|luminance noise(?: reduction)?'],
    ['颜色降噪', '色彩降噪|彩色降噪|colou?r noise(?: reduction)?'], ['晕影', 'vignette'],
    ['暗角', 'vignetting'], ['暗角中点', 'midpoint'], ['圆度', 'roundness'], ['羽化', 'feather'],
    ['半径', 'radius'], ['细节', 'detail'], ['蒙版', 'masking'], ['颗粒', 'grain'],
    ['颗粒大小', 'grain size'], ['粗糙度', 'roughness'], ['滤镜', 'filter', true],
    ['滤镜强度', 'filter strength|filter intensity'], ['智能优化', '智能调节|自动增强|auto enhance', true],
    ['褪色', 'fade'], ['柔光', 'soft light'], ['辉光', 'glow'], ['锐化数量', 'sharpening amount'],
  ]],
  ['胶片配方', [
    ['胶片模拟', '胶片模式|film simulation', true], ['动态范围', 'dynamic range|dr(?=[ \\t]*[:=])', true],
    ['白平衡', 'white balance|wb', true], ['白平衡偏移', '白平衡漂移|white balance shift|wb shift', true],
    ['颗粒效果', 'grain effect', true], ['色彩效果', '彩色效果|color chrome effect', true],
    ['蓝色彩效果', '蓝色色彩效果|蓝色彩色效果|color chrome fx blue|blue color chrome effect', true],
    ['高 ISO 降噪', '高\\s*iso\\s*降噪|high iso nr|high iso noise reduction'],
    ['动态范围优先', 'd range priority|dr priority', true],
  ]],
];

const colors = [
  ['红', '红色?|reds?'], ['橙', '橙色?|oranges?'], ['黄', '黄色?|yellows?'], ['绿', '绿色?|greens?'],
  ['青', '青色?|水绿色?|aquas?|cyans?|teal'], ['蓝', '蓝色?|blues?'],
  ['紫', '紫色?|purples?|violet'], ['洋红', '洋红色?|品红色?|粉色?|magentas?|pink'],
];
const channels = [
  ['色相', '色相|hue|h'], ['饱和度', '饱和度?|saturation|s'], ['明度', '明度|亮度|luminance|lightness|l'],
];
const numericValue = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:\\/\\d+)?(?:[ \\t]*(?:ev\\b|k\\b|%|档|格))?';
const wordStart = '(?<![a-z])';
const separator = '[ \\t]*(?:[:=][ \\t]*)?';
const aliases = parameterGroups.flatMap(([groupName, entries]) =>
  entries.flatMap(([key, synonyms, text]) => [key, ...synonyms.split('|')].map(alias => ({ key, alias, text, groupName }))))
  .sort((a, b) => b.alias.length - a.alias.length);
const parameters = new RegExp(wordStart + '(?:' + aliases.map(item => item.alias).join('|') + ')(?![a-z])', 'giu');
const keyPatterns = aliases.map(item => ({ ...item, pattern: new RegExp('^(?:' + item.alias + ')$', 'iu') }));
const numberStart = new RegExp('^' + numericValue + '(?![\\d.a-z]|[+-]\\d)', 'i');
const colorPrefix = new RegExp(wordStart + '(' + colors.map(([, names]) => names).join('|') + ')(?:\\s*hsl|(?![a-z]))\\s*[:=]?[ \\t]*', 'giu');
const channelValues = new RegExp(wordStart + '(' + channels.map(([, names]) => names).join('|') + ')(?![a-z])' + separator + '(' + numericValue + ')(?![\\d.a-z])', 'giu');
const sourceLink = /(?:https?:\/\/)?(?:[a-z\d-]+\.)*(?:xhslink\.(?:com|cn)|xiaohongshu\.com|rednote\.com|douyin\.com|iesdouyin\.com)(?=[:/?#\s，。！、；,)]|$)(?:[:/?#][^\s<>“”‘’"'，。！、；【】\u3000-\u9fff]*)?/gi;
const anyUrl = /https?:\/\/[^\s<>“”‘’"'，。！、；【】\u3000-\u9fff]+/gi;
const shareNoise = /(?:复制(?:本条|此条|这条)?(?:信息|口令|链接)?(?:后)?[，,\s]*(?:打开|到|去).*(?:小红书|抖音).*|打开(?:小红书|抖音).*(?:查看|观看|搜索).*|来小红书[，,]?\s*发现.*)$/i;
const hashtag = /#([\p{L}\p{N}_-]+)(?:\[话题\])?#?/gu;
const ignoredTags = /^(?:小红书|抖音|调色|调色教程|修图教程|摄影|分享|教程|fyp)$/i;

function detectSource(text: string): SourceApp {
  const sources: [SourceApp, RegExp, RegExp][] = [
    ['ps_acr', /\b(?:photoshop|acr|camera raw|ps)\b|相机原始数据/i, /原色|primary hue/i],
    ['fujifilm', /富士|\b(?:fuji(?:film)?|classic neg|classic chrome|eterna|acros|velvia|provia)\b/i, /胶片模拟|色彩效果|白平衡偏移|\bDR(?:100|200|400)\b/i],
    ['iphone', /\biphone\b|苹果相册|(?:原生|自带)相册|苹果手机/i, /鲜明度|黑点|晕影|brilliance|black point/i],
    ['xingtu', /醒图|xingtu/i, /光感|结构|智能优化|light perception/i],
    ['lightroom', /\b(?:lightroom|lr|lrc)\b/i, /白色色阶|黑色色阶|去朦胧|纹理|dehaze|texture|vibrance|\b(?:whites|blacks)\b/i],
  ];
  return sources.find(([, explicit]) => explicit.test(text))?.[0] ??
    sources.find(([, , clues]) => clues.test(text))?.[0] ?? 'other';
}

function noteUrl(text: string): string | undefined {
  for (const match of text.matchAll(sourceLink)) {
    if (match.index > 0 && /[\w@./-]/.test(text[match.index - 1])) continue;
    const candidate = match[0].replace(/[,.)\]!?;]+$/, '');
    const url = /^https?:/i.test(candidate) ? candidate : 'https://' + candidate;
    if (URL.canParse(url)) return new URL(url).href;
  }
}

function cleanedLines(input: string): string[] {
  return input.normalize('NFKC').replace(/[−–—]/g, '-').replace(anyUrl, '').replace(sourceLink, '').split(/\r?\n/).map(line => line
    .replace(shareNoise, '')
    .replace(/^\s*(?:\d{1,3}\s+|\d{1,2}[.)、]\s*)(?=\S)/, '')
    .replace(/^\s*[·•*]+\s*/, '')
    .trim()).filter(Boolean);
}

function readNote(input: string): ExtractedMemo & { hasTitle: boolean } {
  const lines = cleanedLines(input);
  const tags = [...new Set(lines.flatMap(line => Array.from(line.matchAll(hashtag), match => match[1])))]
    .filter(tag => !ignoredTags.test(tag)).slice(0, 8);
  const content = lines.map(line => line.replace(hashtag, '').trim()).filter(Boolean);
  const sourceApp = detectSource(content.join('\n') + ' ' + tags.join(' '));
  const grouped = new Map<string, ColorParamGroup>();
  const seen = new Set<string>();
  let title = '';
  const notes: string[] = [];
  let foundParameters = false;

  function add(groupName: string, key: string, value: string) {
    if (seen.has(key)) return;
    const group = grouped.get(groupName) ?? { id: crypto.randomUUID(), groupName, params: [] };
    seen.add(key);
    group.params.push({ id: crypto.randomUUID(), key, value });
    grouped.set(groupName, group);
  }

  for (const line of content) {
    let extracted = false;
    const standaloneRange = /^DR(?:100|200|400)\b/i.exec(line)?.[0];
    if (standaloneRange) {
      add('胶片配方', '动态范围', standaloneRange);
      extracted = true;
    }
    const prefixes = [...line.matchAll(colorPrefix)];
    let remaining = '';
    let cursor = 0;
    for (const [index, prefix] of prefixes.entries()) {
      const start = prefix.index + prefix[0].length;
      const end = prefixes[index + 1]?.index ?? line.length;
      const matches = [...line.slice(start, end).matchAll(channelValues)];
      if (!matches.length || !/^[\s，,、/]*$/.test(line.slice(start, start + matches[0].index))) continue;
      const color = colors.find(([, names]) => new RegExp('^(?:' + names + ')$', 'i').test(prefix[1]))![0];
      let lastEnd = start;
      for (const match of matches) {
        const position = start + match.index;
        if (!/^[\s，,、/;；]*$/.test(line.slice(lastEnd, position))) break;
        const channel = channels.find(([, names]) => new RegExp('^(?:' + names + ')$', 'i').test(match[1]))![0];
        add(MIXER, color + '色' + channel, match[2]);
        lastEnd = position + match[0].length;
        extracted = true;
      }
      remaining += line.slice(cursor, prefix.index) + ' ';
      cursor = lastEnd;
    }
    remaining += line.slice(cursor);
    const candidates = [...remaining.matchAll(parameters)];
    for (const [index, match] of candidates.entries()) {
      const definition = keyPatterns.find(({ pattern }) => pattern.test(match[0]))!;
      const start = match.index + match[0].length;
      const segment = remaining.slice(start, candidates[index + 1]?.index ?? remaining.length);
      const clean = segment.replace(/^[ \t]*[:=]?[ \t]*/, '');
      const number = numberStart.exec(clean)?.[0];
      const named = definition.text && (/^[ \t]*[:=]/.test(segment) ||
        (definition.groupName === '胶片配方' && (/^\s/.test(segment) || /^(?:DR\d|[RB][+-]\d)/i.test(clean))));
      const namedValue = named ? clean.split(/[,，;；、。]|[ \t]{2,}/, 1)[0].trim() : '';
      const value = namedValue || number;
      if (!value || /^[+\-]+$/.test(value)) continue;
      let { key } = definition;
      if (sourceApp === 'fujifilm' && (key === '高光' || key === '阴影')) key += '色调';
      add(definition.groupName, key, value);
      extracted = true;
    }
    if (extracted) {
      foundParameters = true;
    } else if (!/^(?:参数|调色参数|参考参数|参数如下|调色软件|笔记参数|光效|颜色|曲线与细节|胶片配方|HSL|混色器)[:：\s]*$/i.test(line) &&
      !Object.values(SOURCE_APP_META).some(app => app.label.toLowerCase() === line.toLowerCase()) &&
      !/^(?:Adobe\s+)?(?:Lightroom|Camera Raw|Photoshop|LR|ACR|PS\s*\/\s*ACR|iPhone|苹果相册|富士)$/i.test(line)) {
      if (!title && !foundParameters) title = line.replace(/^(?:笔记标题|标题)\s*:\s*/, '').slice(0, 120);
      else notes.push(line);
    }
  }

  const note = notes.join('\n');
  const category = inferStyleCategory({ title, tags, note, sourceApp });
  return {
    title: title || (tags.length ? tags.slice(0, 2).join(' · ') : STYLE_CATEGORY_META[category].label + '配方'),
    sourceApp, category, sourceUrl: noteUrl(input), tags, groups: [...grouped.values()], note, coverImageIndex: 0,
    hasTitle: Boolean(title),
  };
}

export function parseNoteLocally(input: string): ExtractedMemo {
  const { hasTitle: _hasTitle, ...result } = readNote(input);
  return result;
}

interface SocialPreview { title: string; description: string; images: string[]; resolvedUrl?: string; fallbackOnly?: boolean }

async function requestPreview(endpoint: string, url: string, signal?: AbortSignal): Promise<SocialPreview | undefined> {
  try {
    const timeout = AbortSignal.timeout(25_000);
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) return;
    const data = await response.json() as Partial<SocialPreview> | null;
    if (!data || data.fallbackOnly) return;
    const title = typeof data.title === 'string' && !/^(?:小红书|抖音|RedNote)(?:$|\s*[-–—|·])/iu.test(data.title)
      ? data.title : '';
    const preview = {
      title,
      description: typeof data.description === 'string' ? data.description : '',
      images: Array.isArray(data.images) ? data.images.filter(image => typeof image === 'string' &&
        /^data:image\/(?:jpeg|png|webp|avif|gif);base64,/i.test(image)) : [],
      resolvedUrl: typeof data.resolvedUrl === 'string' ? noteUrl(data.resolvedUrl) : undefined,
    };
    if (preview.title || preview.description || preview.images.length) return preview;
  } catch (error) {
    if (signal?.aborted) throw error;
    // A missing proxy or unavailable share page still leaves the pasted content usable.
  }
}

async function fetchPreview(url: string, signal?: AbortSignal): Promise<SocialPreview | undefined> {
  const preview = await requestPreview(API_ORIGIN + '/api/parse-social-note', url, signal);
  if (preview || !import.meta.env.DEV) return preview;
  return requestPreview(assetUrl('api/parse-social-note'), url, signal);
}

export async function readLinkedNote(url: string, signal?: AbortSignal) {
  const preview = await fetchPreview(url, signal);
  if (!preview) throw new Error('没有读到笔记内容，可以粘贴原文或直接保存截图。');
  const text = [preview.title, preview.description].filter(Boolean).join('\n');
  return { ...parseNoteLocally(text), note: text, sourceUrl: preview.resolvedUrl ?? url, files: await previewFiles(preview) };
}

async function prepareImages(files: File[], maxEdge = 1280): Promise<StoredImage[]> {
  const results = await Promise.allSettled(files.slice(0, MAX_MEMO_IMAGES).map(file => compressImageFile(file, maxEdge, 0.85)));
  return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
}

async function previewFiles(preview?: SocialPreview): Promise<File[]> {
  if (!preview) return [];
  const results = await Promise.allSettled(preview.images.slice(0, MAX_MEMO_IMAGES).map(async (url, index) => {
    const blob = await (await fetch(url)).blob();
    return new File([blob], '笔记图片 ' + (index + 1), { type: blob.type });
  }));
  return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
}

function mergeGroups(primary: ColorParamGroup[], extra: ColorParamGroup[]): ColorParamGroup[] {
  const result = primary.map(group => ({ ...group, params: [...group.params] }));
  const seen = new Set(result.flatMap(group => group.params.map(param => param.key)));
  for (const group of extra) {
    const params = group.params.filter(param => {
      if (seen.has(param.key)) return false;
      seen.add(param.key);
      return true;
    });
    if (!params.length) continue;
    const target = result.find(item => item.groupName === group.groupName);
    if (target) target.params.push(...params);
    else result.push({ ...group, params });
  }
  return result;
}

export function createPaletteCover(category: ExtractedMemo['category']): StoredImage | undefined {
  const { label, palette, swatches } = STYLE_CATEGORY_META[category];
  const canvas = document.createElement('canvas');
  const width = canvas.width = 960;
  const height = canvas.height = 640;
  const context = canvas.getContext('2d');
  if (!context) return;
  const base = context.createLinearGradient(0, 0, width, height);
  palette.forEach((color, index) => base.addColorStop(index / 2, color));
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  const light = context.createRadialGradient(width * 0.36, height * 0.28, 0, width * 0.36, height * 0.28, 540);
  light.addColorStop(0, '#ffffffa8');
  light.addColorStop(1, '#ffffff00');
  context.fillStyle = light;
  context.fillRect(0, 0, width, height);
  for (let i = 0; i < 11_000; i++) {
    context.fillStyle = i % 2 ? '#ffffff1c' : '#34303910';
    context.fillRect(Math.random() * width, Math.random() * height, 1.5, 1.5);
  }
  context.fillStyle = 'rgba(255, 253, 249, 0.88)';
  context.fillRect(width / 2 - 170, height / 2 - 76, 340, 152);
  context.strokeStyle = 'rgba(20, 19, 17, 0.78)';
  context.lineWidth = 2;
  context.strokeRect(width / 2 - 170, height / 2 - 76, 340, 152);
  context.textAlign = 'center';
  context.fillStyle = '#5C5852';
  context.font = '600 15px "JetBrains Mono", monospace';
  context.fillText('ARCHIVE SWATCH CARD', width / 2, height / 2 - 36);
  context.fillStyle = '#141311';
  context.font = '700 40px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif';
  context.fillText(label, width / 2, height / 2 + 14);
  swatches.forEach((color, index) => {
    context.fillStyle = color;
    context.fillRect(width / 2 - 118 + index * 48, height / 2 + 38, 44, 12);
  });
  return { id: crypto.randomUUID(), dataUrl: canvas.toDataURL('image/jpeg', 0.88), name: label + ' · 调色封面', width, height, kind: 'palette' };
}

export async function parseSocialNote(
  text: string,
  files: File[],
  settings: AISettings,
  onStage: (stage: 0 | 1 | 2 | 3) => Promise<void> | void = () => {},
  signal?: AbortSignal,
): Promise<ExtractedMemo & { images: StoredImage[]; usedAI: boolean; aiWarning?: string }> {
  await onStage(0);
  const url = noteUrl(text);
  const { hasTitle, ...pasted } = readNote(text);
  const [preview, attached] = await Promise.all([url ? fetchPreview(url, signal) : undefined, prepareImages(files)]);
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  const fetched = await prepareImages((await previewFiles(preview)).slice(0, MAX_MEMO_IMAGES - attached.length));
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  const images = [...attached, ...fetched];
  const remoteTitle = preview?.title;
  const noteText = [...new Set([remoteTitle, preview?.description, text].filter(Boolean))].join('\n');
  const local = preview ? parseNoteLocally(noteText) : pasted;
  if (preview) {
    local.groups = mergeGroups(pasted.groups, local.groups);
    if (remoteTitle) local.title = remoteTitle;
    else if (hasTitle) local.title = pasted.title;
    if (pasted.sourceApp !== 'other') local.sourceApp = pasted.sourceApp;
    local.category = inferStyleCategory(local);
  }
  local.sourceUrl = preview?.resolvedUrl ?? url;
  if (fetched.length) local.coverImageIndex = attached.length;

  const localParamCount = local.groups.reduce((sum, group) => sum + group.params.length, 0);
  if (url && !preview && !attached.length && !localParamCount && !hasTitle && !local.note) {
    throw new Error('暂未读取到该分享链接的正文与图片，可以粘贴原文或添加截图。');
  }
  let usedAI = false;
  let aiWarning: string | undefined;

  // Call built-in / configured multimodal AI whenever images are present or text alone has few parameters
  const shouldUseAI = isVisionReady(settings) && (images.length > 0 || localParamCount < 2 || Boolean(url));
  if (shouldUseAI) {
    await onStage(1);
    try {
      const aiResult = await extractParamsFromSocialNote(noteText || text, images, settings, signal);
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      usedAI = true;
      const aiParamCount = aiResult.groups.reduce((sum, group) => sum + group.params.length, 0);
      if (aiParamCount > 0) {
        local.groups = mergeGroups(aiResult.groups, local.groups);
      }
      if (aiResult.title.trim()) local.title = aiResult.title.trim();
      if (aiResult.sourceApp !== 'other') local.sourceApp = aiResult.sourceApp;
      local.category = aiResult.category;
      if (aiResult.tags.length) local.tags = [...new Set([...aiResult.tags, ...local.tags])].slice(0, 4);
      if (aiResult.note.trim()) {
        local.note = aiResult.note.trim();
      } else if (preview?.description) {
        local.note = preview.description;
      }
      if (images.length) {
        local.coverImageIndex = Math.max(0, Math.min(images.length - 1, aiResult.coverImageIndex));
      }
    } catch (error) {
      if (signal?.aborted) throw error;
      aiWarning = error instanceof Error ? error.message : 'AI 识别暂不可用，已尝试按文字归档。';
    }
  }

  await onStage(2);
  if (files.length && !images.length && !text.trim()) throw new Error('无法读取所附截图，请重新选择图片。');
  if (!images.length && !text.trim() && !local.groups.length) throw new Error('先粘贴小红书/抖音链接、笔记文字或添加截图。');
  await onStage(3);
  if (!images.length) {
    const cover = createPaletteCover(local.category);
    if (cover) images.push(cover);
  }
  return { ...local, images, usedAI, aiWarning };
}
