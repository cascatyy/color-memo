import { SOURCE_APP_META, STYLE_CATEGORY_META, type ColorMemo, type GradingProof } from '../types/memo';
import { analyzeParamValue, downloadBlob, encodeCanvas, loadImage, resolveImageUrl } from '../utils/webPlatform';

type PosterOptions = { theme: 'dark' | 'light'; palette: readonly string[]; proof?: GradingProof };
const mono = '"JetBrains Mono", Consolas, "Microsoft YaHei", monospace';
const editorial = '"Instrument Serif", "Noto Serif SC", "Songti SC", SimSun, Georgia, serif';
const sans = '"Noto Sans SC", "Microsoft YaHei", sans-serif';

export async function exportRecipePosterPng(memo: ColorMemo, { theme, palette, proof }: PosterOptions): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1440;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('当前浏览器无法生成印相卡。');
  const dark = theme === 'dark';
  const paper = dark ? '#0F0E0D' : '#F3EFE6';
  const ink = dark ? '#F3EFE6' : '#191614';
  const muted = dark ? '#C6BBAE' : '#5D5146';
  const vermilion = dark ? '#FF8068' : '#9F3020';
  const panel = dark ? '#24201C' : '#E8DFD0';
  const left = 52;
  const width = 976;
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const text = (value: string, x: number, y: number, font: string, color: string, maxWidth = width) => {
    ctx.font = font;
    ctx.fillStyle = color;
    let label = value.replace(/\s+/g, ' ').trim();
    if (ctx.measureText(label).width > maxWidth) {
      const glyphs = Array.from(label);
      let lo = 0, hi = glyphs.length;
      while (lo < hi) {
        const middle = Math.ceil((lo + hi) / 2);
        if (ctx.measureText(glyphs.slice(0, middle).join('') + '…').width <= maxWidth) lo = middle;
        else hi = middle - 1;
      }
      label = glyphs.slice(0, lo).join('') + '…';
    }
    ctx.fillText(label, x, y);
  };

  fill(paper, 0, 0, 1080, 1440);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(24, 24, 1032, 1392);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 36, 1008, 1368);
  fill('#161310', left, 52, width, 101);
  for (let x = left + 19; x <= left + width - 38; x += 52) {
    fill('#E8DFD0', x, 62, 28, 10);
    fill('#E8DFD0', x, 132, 28, 10);
  }
  text('COLORMEMO // ARCHIVE EDITION', left + 22, 110, '700 24px ' + mono, '#F3EFE6', 600);
  const frame = memo.frameCode || '35MM';
  ctx.textAlign = 'right';
  text(frame, left + width - 22, 110, '700 29px ' + mono, '#FFC579', 230);
  ctx.textAlign = 'left';
  const category = STYLE_CATEGORY_META[memo.category];
  text(SOURCE_APP_META[memo.sourceApp].label + '  /  ' + category.label, left, 184, '700 22px ' + sans, vermilion);

  const photoY = 198;
  const photoHeight = 536;
  const cover = memo.images.find(image => image.id === memo.coverImageId) ?? memo.images[0];
  const photos = [proof?.graded, cover].filter(image => image !== undefined);
  fill(panel, left, photoY, width, photoHeight);
  let drawn = false;
  for (const photo of photos) {
    try {
      const image = await loadImage(resolveImageUrl(photo.dataUrl), 'anonymous');
      const scale = Math.max(width / image.naturalWidth, photoHeight / image.naturalHeight);
      const cropWidth = width / scale;
      const cropHeight = photoHeight / scale;
      ctx.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2,
        cropWidth, cropHeight, left, photoY, width, photoHeight);
      drawn = true;
      break;
    } catch {
      // Try the recipe cover if a saved proof could not be decoded.
    }
  }
  if (!drawn) {
    ctx.textAlign = 'center';
    text('⊕', 540, 462, '62px ' + mono, vermilion);
    text('暂无封面', 540, 508, '24px ' + sans, muted);
    ctx.textAlign = 'left';
  }
  ctx.strokeRect(left, photoY, width, photoHeight);
  const swatchWidth = width / 5;
  for (let index = 0; index < 5; index++) {
    const x = left + swatchWidth * index;
    const color = /^#[a-f\d]{6}$/i.test(palette[index]) ? palette[index].toUpperCase() : category.swatches[index];
    fill(color, x, 748, swatchWidth, 37);
    text(color, x + 7, 810, '700 20px ' + mono, ink, swatchWidth - 12);
  }
  ctx.strokeRect(left, 748, width, 37);
  text(memo.title, left, 880, '700 55px ' + editorial, ink);
  text(memo.tags.map(tag => '#' + tag).join('   '), left, 914, '700 22px ' + sans, vermilion);
  fill(ink, left, 930, width, 3);

  const params = memo.groups.flatMap(group => group.params.map(param => ({ ...param, group: group.groupName })));
  const shown = params.slice(0, 16);
  const rows = Math.max(1, Math.ceil(shown.length / 2));
  const colWidth = 476;
  for (const [index, param] of shown.entries()) {
    const x = left + (index >= rows ? 500 : 0);
    const y = 945 + (index % rows) * 42;
    const { polarity } = analyzeParamValue(param.value);
    const badge = polarity === 'positive' ? '#F3CC8A' : polarity === 'negative' ? '#ABD8E8' : dark ? '#D2CAC1' : '#DDD3C5';
    fill(panel, x, y, colWidth, 38);
    fill(badge, x + colWidth - 129, y + 4, 124, 30);
    text(param.group, x + 8, y + 25, '700 16px ' + sans, muted, 105);
    text(param.key, x + 122, y + 26, '700 21px ' + sans, ink, 214);
    text(param.value, x + colWidth - 121, y + 26, '700 19px ' + mono, '#191614', 109);
  }
  if (!shown.length) text('暂无参数', left, 974, '22px ' + sans, muted);
  if (params.length > shown.length) text('+' + (params.length - shown.length) + ' more', left, 1303, '700 19px ' + mono, vermilion);
  if (memo.note) text('笔记  /  ' + memo.note, left, 1338, '21px ' + editorial, ink);
  fill(ink, left, 1358, width, 2);
  text('COLORMEMO    /    35MM CONTACT PRINT', left, 1386, '700 17px ' + mono, muted);
  ctx.textAlign = 'right';
  text(frame, left + width, 1386, '700 17px ' + mono, vermilion, 220);

  downloadBlob(await encodeCanvas(canvas, 'image/png'), 'colormemo-' + (memo.frameCode || 'recipe').replace(/[<>:"/\\|?*]/g, '-') + '.png');
}
