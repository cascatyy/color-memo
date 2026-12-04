import { API_ORIGIN } from '../config/api';

export type SourceApp = 'lightroom' | 'iphone' | 'xingtu' | 'fujifilm' | 'ps_acr' | 'other';

export type StyleCategory = 'portrait' | 'film' | 'airy' | 'sunset' | 'nature' | 'night' | 'lifestyle';

export const STYLE_CATEGORY_META = {
  portrait: {
    label: '清透人像', palette: ['#f6e9e4', '#d6b7b0', '#ede1dd'],
    swatches: ['#F6E9E4', '#E7C7B7', '#C9958D', '#A37378', '#5C4E55'] as const,
    keywords: ['冷白皮', '人像', '肤色', '自拍', '写真', '清透', '通透', 'portrait', 'selfie'],
  },
  film: {
    label: '胶片复古', palette: ['#e8dbc0', '#a7a28b', '#d4b5a0'],
    swatches: ['#E8DBC0', '#BB916B', '#A85543', '#797B59', '#403B2F'] as const,
    keywords: ['胶片', '富士', '复古', 'portra', 'classic neg', 'classic chrome', '颗粒', '港风', 'film', 'fujifilm'],
  },
  airy: {
    label: '日系晴空', palette: ['#e9f0f1', '#a8c6d8', '#dee7e5'],
    swatches: ['#F0E9D7', '#CFDEDA', '#A4C9DE', '#6B9EBE', '#415C63'] as const,
    keywords: ['日系', '海边', '镰仓', '蓝天', '晴天', '晴空', '夏日', '清新', 'airy', 'daylight'],
  },
  sunset: {
    label: '落日暖金', palette: ['#f1dbbf', '#d6a28a', '#edccb0'],
    swatches: ['#F1DBBF', '#DFAD69', '#C8794D', '#98543D', '#4D3935'] as const,
    keywords: ['落日', '夕阳', '暖调', '琥珀', '逆光', '秋日', '黄昏', '橘子海', 'sunset', 'golden hour'],
  },
  nature: {
    label: '森系自然', palette: ['#e5e9dc', '#9eac94', '#d0d8c4'],
    swatches: ['#E5E9DC', '#B6C1A2', '#87966F', '#536B57', '#263A34'] as const,
    keywords: ['森系', '雨天', '绿植', '阴天', '山野', '草地', '哑光绿', '雨林', 'nature', 'forest'],
  },
  night: {
    label: '暗调夜景', palette: ['#d7dbea', '#8f96b5', '#b8acc7'],
    swatches: ['#212634', '#354863', '#6B7F97', '#AE6073', '#E9B398'] as const,
    keywords: ['夜景', '霓虹', '赛博', '蓝紫', '暗调', '街拍夜', '雨夜', '夜色', 'night'],
  },
  lifestyle: {
    label: '静物日常', palette: ['#eeeae2', '#c0b8aa', '#ded5cc'],
    swatches: ['#EEEAE2', '#D1C5AE', '#AB947D', '#7E7062', '#46403A'] as const,
    keywords: ['咖啡馆', '美食', '探店', '室内', '静物', '日常', 'lifestyle', 'still life', 'cafe'],
  },
} satisfies Record<StyleCategory, {
  label: string;
  palette: [string, string, string];
  swatches: readonly [string, string, string, string, string];
  keywords: string[];
}>;

export function isStyleCategory(value: unknown): value is StyleCategory {
  return typeof value === 'string' && Object.hasOwn(STYLE_CATEGORY_META, value);
}

export function inferStyleCategory({ title = '', tags = [], note = '', sourceApp }: {
  title?: string; tags?: string[]; note?: string; sourceApp?: SourceApp;
}): StyleCategory {
  const headline = title.toLowerCase();
  const topics = tags.join(' ').toLowerCase();
  const body = note.toLowerCase();
  let result: StyleCategory = sourceApp === 'fujifilm' ? 'film' : 'lifestyle';
  let best = 0;
  for (const category of Object.keys(STYLE_CATEGORY_META).filter(isStyleCategory)) {
    const { label, keywords } = STYLE_CATEGORY_META[category];
    const score = (headline.includes(label) ? 18 : 0) + keywords.reduce((sum, keyword) => sum +
      (headline.includes(keyword) ? 4 : 0) + (topics.includes(keyword) ? 2 : 0) + (body.includes(keyword) ? 1 : 0) +
      (keyword === '冷白皮' && headline.includes(keyword) ? 5 : 0), 0);
    if (score > best) { best = score; result = category; }
  }
  return result;
}

export interface ColorParamItem {
  id: string;
  key: string;
  value: string;
  hint?: string;
}

export interface ColorParamGroup {
  id: string;
  groupName: string;
  params: ColorParamItem[];
}

export interface StoredImage {
  id: string;
  dataUrl: string;
  name: string;
  width?: number;
  height?: number;
  kind?: 'palette';
}

export interface ColorMemo {
  id: string;
  frameCode: string;
  title: string;
  sourceApp: SourceApp;
  category: StyleCategory;
  sourceUrl?: string;
  rollId?: string;
  tags: string[];
  coverImageId: string;
  images: StoredImage[];
  groups: ColorParamGroup[];
  note: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FilmRoll {
  id: string;
  name: string;
  stockCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradingProof {
  memoId: string;
  original: StoredImage;
  graded: StoredImage;
  intensity: number;
  split: number;
  updatedAt: string;
}

export type AIProviderType = 'openai_compatible' | 'gemini';

export interface AISettings {
  provider: AIProviderType;
  presetId: 'qianwen_builtin' | 'dashscope' | 'gemini' | 'openai' | 'siliconflow' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
}

type ParamTemplate = readonly [groupName: string, ...keys: string[]];

const lightroomTemplates: readonly ParamTemplate[] = [
  ['光效', '曝光', '对比度', '高光', '阴影', '白色色阶', '黑色色阶'],
  ['颜色', '色温', '色调', '自然饱和度', '饱和度'],
  ['HSL / 混色器', '橙色饱和度', '橙色明度', '黄色色相', '绿色饱和度', '蓝色明度'],
  ['曲线与细节', '纹理', '清晰度', '去朦胧', '颗粒'],
];

export const SOURCE_APP_META: Record<SourceApp, {
  label: string;
  shortCode: string;
  accent: string;
  templates: readonly ParamTemplate[];
}> = {
  iphone: {
    label: 'iPhone 相册', shortCode: 'iOS', accent: '#b5afff',
    templates: [
      ['光效', '曝光', '鲜明度', '高光', '阴影', '对比度', '亮度', '黑点'],
      ['颜色', '饱和度', '自然饱和度', '色温', '色调'],
      ['曲线与细节', '锐度', '清晰度', '降噪', '晕影'],
    ],
  },
  lightroom: { label: 'Lightroom', shortCode: 'Lr', accent: '#82afff', templates: lightroomTemplates },
  xingtu: {
    label: '醒图', shortCode: 'XT', accent: '#9adeb4',
    templates: [
      ['光效', '光感', '亮度', '对比度', '高光', '阴影'],
      ['颜色', '饱和度', '色温', '色调'],
      ['HSL / 混色器', '黄色色相', '绿色饱和度', '绿色明度'],
      ['曲线与细节', '结构', '锐化', '颗粒', '滤镜'],
    ],
  },
  fujifilm: {
    label: '富士胶片', shortCode: 'Fuji', accent: '#f4a6b7',
    templates: [
      ['胶片配方', '胶片模拟', '动态范围', '白平衡', '白平衡偏移', '颗粒效果', '色彩效果', '蓝色彩效果'],
      ['光效', '高光色调', '阴影色调', '曝光补偿'],
      ['颜色', '色彩', '锐度', '高 ISO 降噪', '清晰度'],
    ],
  },
  ps_acr: { label: 'PS / ACR', shortCode: 'ACR', accent: '#8cd8ee', templates: lightroomTemplates },
  other: {
    label: '通用', shortCode: 'GEN', accent: '#c0c5d2',
    templates: [['光效', '曝光', '高光', '阴影', '对比度'], ['颜色', '色温', '色调', '饱和度']],
  },
};

export const AI_PROVIDER_PRESETS: Record<AISettings['presetId'], Omit<AISettings, 'presetId' | 'apiKey'> & {
  label: string;
}> = {
  qianwen_builtin: {
    label: '千问 3.8 Flash（内置）', provider: 'openai_compatible',
    baseUrl: API_ORIGIN + '/api/vision', model: 'qwen3.8-flash',
  },
  dashscope: {
    label: '通义千问', provider: 'openai_compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-vl-max',
  },
  gemini: {
    label: 'Gemini', provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash',
  },
  siliconflow: {
    label: '硅基流动', provider: 'openai_compatible',
    baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-VL-72B-Instruct',
  },
  openai: {
    label: 'OpenAI', provider: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini',
  },
  custom: { label: '自定义', provider: 'openai_compatible', baseUrl: '', model: '' },
};

export interface ExtractedMemo {
  title: string;
  sourceApp: SourceApp;
  category: StyleCategory;
  sourceUrl?: string;
  tags: string[];
  coverImageIndex: number;
  groups: ColorParamGroup[];
  note: string;
}

export interface MemoDraft {
  id: 'active-new-draft';
  title: string;
  sourceApp: SourceApp;
  category: StyleCategory | 'auto';
  sourceUrl: string;
  tags: string[];
  note: string;
  coverId: string;
  images: StoredImage[];
  groups: ColorParamGroup[];
  updatedAt: string;
}

export const MAX_MEMO_IMAGES = 9;

export function isSourceApp(value: unknown): value is SourceApp {
  return typeof value === 'string' && Object.hasOwn(SOURCE_APP_META, value);
}
