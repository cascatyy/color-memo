import { inferStyleCategory, type ColorMemo, type ColorParamGroup, type SourceApp } from '../types/memo';

type SeedGroup = [name: string, ...items: [key: string, value: string, hint?: string][]];

function seed(
  index: number,
  photo: string,
  title: string,
  sourceApp: SourceApp,
  tags: string[],
  favorite: boolean,
  note: string,
  ...recipe: SeedGroup[]
): ColorMemo {
  const id = `seed-${photo}`;
  const coverImageId = `${id}-cover`;
  const date = new Date(Date.UTC(2025, 4, 20 - index, 8)).toISOString();
  const groups: ColorParamGroup[] = recipe.map(([groupName, ...items], groupIndex) => {
    const groupId = `${id}-group-${groupIndex}`;
    return {
      id: groupId,
      groupName,
      params: items.map(([key, value, hint], itemIndex) => ({ id: `${groupId}-${itemIndex}`, key, value, hint })),
    };
  });
  return {
    id, frameCode: `FRM ${String(index).padStart(2, '0')}A`, title, sourceApp, tags, coverImageId,
    images: [{ id: coverImageId, dataUrl: `/samples/${photo}.jpg`, name: `${photo}.jpg`, width: 1120, height: 751 }],
    groups, note, favorite, createdAt: date, updatedAt: date, category: inferStyleCategory({ title, tags, note, sourceApp }),
  };
}

export const SEED_MEMOS: ColorMemo[] = [
  seed(1, 'kamakura-daylight', '镰仓海风 · 清透日系冷白皮', 'iphone', ['日系', '海边', '清透'], true,
    '适合薄云、浅色海岸或背阴人像。拍摄时长按锁定曝光，先保住海面和云层的细节。后期先调鲜明度和高光，再看肤色微调色温。肤色偏青时，色温往回加 3–5 格。',
    ['光效', ['鲜明度', '+28', '打开中间调，保留海面的层次'], ['高光', '-32', '压住白浪和天空'], ['阴影', '+18'], ['曝光', '+8'], ['对比度', '-10'], ['黑点', '+6']],
    ['颜色', ['色温', '-12'], ['色调', '+4', '抵消冷色造成的偏绿'], ['自然饱和度', '+13'], ['饱和度', '-8']],
    ['曲线与细节', ['清晰度', '+9'], ['锐度', '+6']]),
  seed(2, 'golden-cafe', '落日琥珀 · Portra 400 咖啡馆暖光', 'lightroom', ['胶片感', '暖调', '咖啡馆'], true,
    '用靠窗的侧光拍木桌与杯沿，尽量避开顶灯混色。此配方按 RAW 起步，先压住窗边高光，再抬阴影。若木色太橙，优先降低橙色饱和度，保留室内暖意。',
    ['光效', ['曝光', '+0.35'], ['高光', '-38'], ['阴影', '+24'], ['黑色色阶', '+12']],
    ['颜色', ['色温', '6200 K', 'RAW 起点，随现场白平衡调整'], ['色调', '+8'], ['自然饱和度', '+14'], ['饱和度', '-6']],
    ['HSL / 混色器', ['橙色明度', '+14'], ['橙色饱和度', '-9'], ['黄色色相', '-16'], ['绿色饱和度', '-28']]),
  seed(3, 'misty-cedar', '京都雨林 · 森系哑光暗调绿', 'xingtu', ['森系', '雨天', '低饱和'], false,
    '适合雨后的杉林和石阶。把光感先降下来，再抬阴影保住树干纹理。调整绿色 HSL 时以湿润的叶片为参照。雾气本来就重时，可以少减一点结构。',
    ['光效', ['光感', '-18'], ['高光', '-26'], ['阴影', '+20'], ['对比度', '-12']],
    ['颜色', ['色温', '-8'], ['色调', '-5'], ['饱和度', '-16'], ['结构', '-10']],
    ['HSL / 混色器', ['绿色饱和度', '-24'], ['绿色明度', '-14'], ['黄色色相', '+18'], ['黄色饱和度', '-22']]),
  seed(4, 'tokyo-neon', '新宿雨夜 · 赛博蓝紫胶片配方', 'fujifilm', ['夜景', '霓虹', '蓝紫'], false,
    '建议雨后街拍，让招牌色落进路面的倒影。用点测光观察最亮的广告牌，必要时减一点曝光补偿。拍摄前确认机型支持蓝色彩效果，并使用机身允许 DR400 的 ISO。',
    ['胶片配方', ['胶片模拟', 'Classic Neg.'], ['动态范围', 'DR400'], ['白平衡', '3800 K'], ['白平衡偏移', 'R+2 B+4'], ['颗粒效果', '弱 / 小'], ['色彩效果', '强'], ['蓝色彩效果', '强']],
    ['光效', ['高光色调', '-1'], ['阴影色调', '+1'], ['曝光补偿', '-0.33']],
    ['颜色', ['色彩', '+2'], ['清晰度', '-2']]),
];
