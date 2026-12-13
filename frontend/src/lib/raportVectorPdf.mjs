import { RAPORT_PAPER } from './raportPrint.js';

const fontCache = new Map();
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

// Raster assets need only enough pixels for their actual physical footprint.
// Text and table lines are independent PDF primitives and are not resampled.
export function raportImageRasterSize(sourceWidth, sourceHeight, widthMM, heightMM) {
  if (![sourceWidth, sourceHeight, widthMM, heightMM].every(value => Number.isFinite(value) && value > 0)) throw new Error('Ukuran gambar Raport tidak valid.');
  const pixelsPerMM = 300 / 25.4;
  const ratio = Math.min(1, 1600 / Math.max(sourceWidth, sourceHeight), widthMM * pixelsPerMM / sourceWidth, heightMM * pixelsPerMM / sourceHeight);
  return {width:Math.max(1, Math.round(sourceWidth * ratio)), height:Math.max(1, Math.round(sourceHeight * ratio))};
}

// Collapsed row borders stop at cells spanning across that row boundary.
export function raportRowBorderSegments(rect, side, spans = []) {
  const position = side === 'Top' ? rect.top : rect.bottom;
  let intervals = [[rect.left, rect.right]];
  for (const cell of spans) {
    if (cell.top >= position - 0.25 || cell.bottom <= position + 0.25) continue;
    intervals = intervals.flatMap(([left, right]) => {
      if (cell.right <= left || cell.left >= right) return [[left, right]];
      return [[left, Math.min(right, cell.left)], [Math.max(left, cell.right), right]].filter(([a, b]) => b - a > 0.25);
    });
  }
  return intervals.map(([left, right]) => [left, position, right, position]);
}

function cssColor(value) {
  const match = String(value).match(/rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/);
  if (!match) return null;
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (!alpha) return null;
  return match.slice(1, 4).map(channel => Math.round(Number(channel) * alpha + 255 * (1 - alpha)));
}

async function fontData(file) {
  if (!fontCache.has(file)) {
    const pending = fetch(`/raport-fonts/${file}.ttf`).then(async response => {
      if (!response.ok) throw new Error('Fon PDF Raport tidak tersedia. Periksa instalasi aplikasi.');
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(binary);
    });
    fontCache.set(file, pending);
    pending.catch(() => { if (fontCache.get(file) === pending) fontCache.delete(file); });
  }
  return fontCache.get(file);
}

function wordFragments(node, match) {
  const range = document.createRange();
  range.setStart(node, match.index);
  range.setEnd(node, match.index + match[0].length);
  if (range.getClientRects().length <= 1) return [{ text: match[0], rect: range.getBoundingClientRect() }];
  const parts = graphemes ? [...graphemes.segment(match[0])].map(item => ({ text: item.segment, index: item.index })) : (() => {
    let index = 0;
    return Array.from(match[0]).map(text => { const result = { text, index }; index += text.length; return result; });
  })();
  const fragments = [];
  for (const part of parts) {
    const subrange = document.createRange();
    subrange.setStart(node, match.index + part.index);
    subrange.setEnd(node, match.index + part.index + part.text.length);
    const box = subrange.getBoundingClientRect(), last = fragments[fragments.length - 1];
    if (last && Math.abs(last.rect.top - box.top) < 1) {
      last.text += part.text;
      const left = Math.min(last.rect.left, box.left), right = Math.max(last.rect.right, box.right);
      last.rect = { left, right, top: last.rect.top, width: right - left, height: Math.max(last.rect.height, box.height) };
    } else fragments.push({ text: part.text, rect: box });
  }
  return fragments;
}

function imageCrop(image, style) {
  const match = String(style.objectViewBox || '').match(/^inset\(([^)]+)\)$/);
  const parts = match ? match[1].trim().split(/\s+/) : ['0'];
  const expanded = parts.length === 1 ? [parts[0], parts[0], parts[0], parts[0]] : parts.length === 2 ? [parts[0], parts[1], parts[0], parts[1]] : parts.length === 3 ? [parts[0], parts[1], parts[2], parts[1]] : parts;
  const edges = expanded.map((part, i) => part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part) / (i % 2 ? image.naturalWidth : image.naturalHeight));
  if (edges.length !== 4 || edges.some(edge => !Number.isFinite(edge) || edge < 0 || edge >= 1)) throw new Error('Potongan gambar Raport tidak valid.');
  const [top, right, bottom, left] = edges;
  const result = { x: left * image.naturalWidth, y: top * image.naturalHeight, width: image.naturalWidth * (1 - left - right), height: image.naturalHeight * (1 - top - bottom) };
  if (result.width <= 0 || result.height <= 0) throw new Error('Potongan gambar Raport kosong.');
  return result;
}

// Draw only logo/signature as images. Text and borders are written as PDF
// primitives so the text can be selected, searched, and extracted.
export function createRaportVectorRenderer(pdf) {
  const registered = new Set();
  return async function drawRaport(sheet) {
    const root = sheet.getBoundingClientRect();
    if (!root.width || !root.height) throw new Error('Ukuran Raport tidak tersedia.');
    const { width: paperWidth, height: paperHeight, marginX, marginY } = RAPORT_PAPER;
    const scale = Math.min((paperWidth - 2 * marginX) / root.width, (paperHeight - 2 * marginY) / root.height);
    const left = (paperWidth - root.width * scale) / 2;
    const x = value => left + (value - root.left) * scale;
    const y = value => marginY + (value - root.top) * scale;
    const boxes = [sheet, ...sheet.querySelectorAll('*')].map(element => ({element,style:getComputedStyle(element),rect:element.getBoundingClientRect()}))
      .filter(({style,rect}) => rect.width && rect.height && style.visibility !== 'hidden');
    // Paint all backgrounds first: a later TR background must not erase the
    // lower half of a border belonging to an earlier rowspan cell.
    for (const {style,rect} of boxes) {
      const background = cssColor(style.backgroundColor);
      if (background) { pdf.setFillColor(...background); pdf.rect(x(rect.left), y(rect.top), rect.width * scale, rect.height * scale, 'F'); }
    }
    const rowSpans = new WeakMap();
    for (const {element,style,rect} of boxes) {
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        const width = parseFloat(style[`border${side}Width`]), shade = cssColor(style[`border${side}Color`]);
        if (!width || !shade || style[`border${side}Style`] === 'none') continue;
        pdf.setDrawColor(...shade);
        pdf.setLineWidth(Math.max(0.06, width * scale));
        const points = side === 'Top' ? [rect.left, rect.top, rect.right, rect.top] : side === 'Bottom' ? [rect.left, rect.bottom, rect.right, rect.bottom] : side === 'Left' ? [rect.left, rect.top, rect.left, rect.bottom] : [rect.right, rect.top, rect.right, rect.bottom];
        let segments = [points];
        if (element.tagName === 'TR' && (side === 'Top' || side === 'Bottom')) {
          const table = element.closest('table');
          if (table && getComputedStyle(table).borderCollapse === 'collapse') {
            if (!rowSpans.has(table)) rowSpans.set(table, [...table.querySelectorAll('th[rowspan], td[rowspan]')]
              .filter(cell => cell.closest('table') === table && cell.rowSpan !== 1).map(cell => cell.getBoundingClientRect()));
            segments = raportRowBorderSegments(rect, side, rowSpans.get(table));
          }
        }
        for (const line of segments) pdf.line(x(line[0]), y(line[1]), x(line[2]), y(line[3]));
      }
    }
    // Draw images before text so signatures cannot conceal the printed name.
    for (const image of sheet.querySelectorAll('img')) {
      const style = getComputedStyle(image), rect = image.getBoundingClientRect();
      if (!rect.width || !rect.height || !image.naturalWidth || !image.naturalHeight) throw new Error('Gambar Raport tidak dapat digambar.');
      const crop = imageCrop(image, style);
      const contain = style.objectFit === 'contain' || style.objectFit === 'scale-down';
      const ratio = contain ? Math.min(rect.width / crop.width, rect.height / crop.height) : null;
      const width = ratio ? crop.width * ratio : rect.width, height = ratio ? crop.height * ratio : rect.height;
      const pixels = raportImageRasterSize(crop.width, crop.height, width * scale, height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = pixels.width;
      canvas.height = pixels.height;
      try {
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Gambar Raport tidak dapat diproses.');
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
        const position = style.objectPosition.split(/\s+/), fraction = (value, fallback) => value?.endsWith('%') ? parseFloat(value) / 100 : fallback;
        const imageX = rect.left + (rect.width - width) * fraction(position[0], 0.5), imageY = rect.top + (rect.height - height) * fraction(position[1], 0.5);
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x(imageX), y(imageY), width * scale, height * scale, undefined, 'SLOW');
      } finally { canvas.width = 0; canvas.height = 0; }
    }
    const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    let textCount = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode, element = node.parentElement;
      if (!element || !node.data.trim()) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const shade = cssColor(style.color) || [0, 0, 0];
      pdf.setTextColor(...shade);
      const preferred = style.fontFamily.toLowerCase().includes('mono') ? 'mono' : style.fontFamily.toLowerCase().includes('sans') ? 'sans' : 'serif';
      const bold = Number(style.fontWeight) >= 600, italic = style.fontStyle === 'italic';
      pdf.setFontSize(parseFloat(style.fontSize) * scale * 72 / 25.4);
      for (const match of node.data.matchAll(/\S+/gu)) {
        for (const fragment of wordFragments(node, match)) {
          if (!fragment.rect.width || !fragment.rect.height) continue;
          let word = fragment.text;
          if (style.textTransform === 'uppercase') word = word.toUpperCase();
          else if (style.textTransform === 'lowercase') word = word.toLowerCase();
          else if (style.textTransform === 'capitalize') word = word[0].toUpperCase() + word.slice(1);
          const family = /\p{Script=Arabic}/u.test(word) ? 'arabic' : preferred;
          const variant = family === 'mono' || family === 'arabic' ? bold ? 'Bold' : 'Regular' : bold && italic ? 'BoldItalic' : bold ? 'Bold' : italic ? 'Italic' : 'Regular';
          const fontStyle = variant === 'BoldItalic' ? 'bolditalic' : variant === 'Bold' ? 'bold' : variant === 'Italic' ? 'italic' : 'normal';
          const file = `${family}-${variant}`;
          if (!registered.has(file)) {
            pdf.addFileToVFS(`${file}.ttf`, await fontData(file));
            pdf.addFont(`${file}.ttf`, family, fontStyle);
            registered.add(file);
          }
          pdf.setFont(family, fontStyle);
          const metadata = pdf.internal.getFont().metadata;
          for (const char of word) if (!metadata.characterToGlyph(char.codePointAt(0))) throw new Error(`Karakter ${char} tidak didukung fon PDF Raport. Periksa isian sebelum mengunduh.`);
          const width = pdf.getTextWidth(word);
          const horizontalScale = width > 0 ? fragment.rect.width * scale / width : 1;
          if (family === 'arabic') {
            // Preserve logical Unicode for extraction after jsPDF shapes Arabic.
            const logical = '\u202A' + word + '\u202C';
            const utf16 = Array.from({ length: logical.length }, (_, i) => logical.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase();
            pdf.internal.write(`/Span <</ActualText <FEFF${utf16}>>> BDC`);
          }
          pdf.text(word, x(fragment.rect.left), y(fragment.rect.top), { baseline: 'top', horizontalScale });
          if (family === 'arabic') pdf.internal.write('EMC');
          if (style.textDecorationLine.includes('underline')) {
            pdf.setDrawColor(...shade);
            pdf.setLineWidth(0.12);
            const underlineY = y(fragment.rect.top + fragment.rect.height) - 0.12;
            pdf.line(x(fragment.rect.left), underlineY, x(fragment.rect.left + fragment.rect.width), underlineY);
          }
          textCount++;
        }
      }
    }
    if (!textCount) throw new Error('Teks Raport tidak tersedia untuk PDF.');
  };
}
