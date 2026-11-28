export type SourceApp = 'lightroom' | 'iphone' | 'xingtu' | 'fujifilm' | 'ps_acr' | 'other';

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
}

export interface ColorMemo {
  id: string;
  frameCode: string;
  title: string;
  sourceApp: SourceApp;
  tags: string[];
  coverImageId: string;
  images: StoredImage[];
  groups: ColorParamGroup[];
  note: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AIProviderType = 'openai_compatible' | 'gemini';

export interface AISettings {
  provider: AIProviderType;
  presetId: 'dashscope' | 'gemini' | 'openai' | 'siliconflow' | 'custom';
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
  tags: string[];
  coverImageIndex: number;
  groups: ColorParamGroup[];
  note: string;
}

export const MAX_MEMO_IMAGES = 9;

export function isSourceApp(value: unknown): value is SourceApp {
  return typeof value === 'string' && Object.hasOwn(SOURCE_APP_META, value);
}
