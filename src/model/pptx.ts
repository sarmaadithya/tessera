// Figure → PowerPoint. Text, shapes, lines and arrows become native PowerPoint objects (editable);
// graphs, images, icons and brackets are placed as high-resolution pictures.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PptxGenJS from 'pptxgenjs';
import type { Sheet } from '../types';
import { MM, letterOf, type FigureLayout, type LayoutItem } from './layout';
import { LayoutSVG } from '../components/LayoutView';
import { graphSize } from '../graph/GraphSVG';
import { rasterize } from '../export';

const IN = (mm: number) => mm / 25.4;
const hex = (c?: string) => (c && c !== 'none' ? c.replace('#', '').slice(0, 6) : undefined);

function itemHeight(it: LayoutItem, sheets: Sheet[]) {
  if (it.type !== 'graph') return it.h;
  const s = sheets.find((x) => x.id === it.sheetId);
  if (!s) return it.h;
  const sz = graphSize(s);
  return (it.w * sz.height) / sz.width;
}

/** One item drawn on its own, as a PNG data URL. */
async function picture(layout: FigureLayout, it: LayoutItem, sheets: Sheet[], dpi = 300) {
  const h = itemHeight(it, sheets);
  const pad = it.type === 'bracket' ? (it.fontSize ?? 10) * 0.5 : 0;
  const bx = Math.min(it.x, it.x + it.w), by = Math.min(it.y, it.y + h) - pad;
  const bw = Math.max(Math.abs(it.w), 1), bh = Math.max(Math.abs(h), 1) + pad;
  const one: FigureLayout = { ...layout, widthMm: bw, heightMm: bh, background: 'transparent', items: [{ ...it, x: it.x - bx, y: it.y - by }], panelLetters: false };
  const svg = renderToStaticMarkup(createElement(LayoutSVG, { layout: one, sheets, forExport: true }));
  const canvas = await rasterize(svg, bw * MM, bh * MM, dpi, it.type !== 'graph');
  return { data: canvas.toDataURL('image/png'), x: bx, y: by, w: bw, h: bh };
}

export async function exportPPTX(layout: FigureLayout, sheets: Sheet[]): Promise<Uint8Array> {
  const pres = new PptxGenJS();
  pres.defineLayout({ name: 'FIGURE', width: IN(layout.widthMm), height: IN(layout.heightMm) });
  pres.layout = 'FIGURE';
  pres.title = layout.name;
  const slide = pres.addSlide();
  slide.background = { color: hex(layout.background) ?? 'FFFFFF' };
  for (const it of layout.items) {
    const lineW = (it.strokeWidth ?? 1);
    if (it.type === 'text') {
      const lines = (it.text ?? '').split('\n').length;
      slide.addText(it.text ?? '', { x: IN(it.x), y: IN(it.y), w: IN(Math.max(it.w, 10)), h: IN(((it.fontSize ?? 10) * 0.3528 * 1.3) * lines + 1), fontFace: 'Arial', fontSize: it.fontSize ?? 10, bold: !!it.bold, color: hex(it.color) ?? '111111', margin: 0, valign: 'top' });
    } else if (it.type === 'rect' || it.type === 'ellipse') {
      slide.addShape(it.type === 'rect' ? pres.ShapeType.rect : pres.ShapeType.ellipse, { x: IN(it.x), y: IN(it.y), w: IN(it.w), h: IN(it.h),
        fill: hex(it.fill) ? { color: hex(it.fill)! } : { type: 'none' } as never, line: { color: hex(it.stroke) ?? '111111', width: lineW } });
    } else if (it.type === 'line' || it.type === 'arrow') {
      slide.addShape(pres.ShapeType.line, { x: IN(Math.min(it.x, it.x + it.w)), y: IN(Math.min(it.y, it.y + it.h)), w: IN(Math.abs(it.w) || 0.01), h: IN(Math.abs(it.h) || 0.01),
        flipH: it.w < 0, flipV: it.h < 0, line: { color: hex(it.stroke) ?? '111111', width: lineW, endArrowType: it.type === 'arrow' ? 'triangle' : undefined } });
    } else {
      const p = await picture(layout, it, sheets);
      slide.addImage({ data: p.data, x: IN(p.x), y: IN(p.y), w: IN(p.w), h: IN(p.h) });
      const L = letterOf(layout, it);
      if (L) {
        slide.addText(L, { x: IN(it.x + 0.35 + (it.labelDx ?? 0)), y: IN(it.y + (it.labelDy ?? 0)), w: IN(10), h: IN(layout.letterSize * 0.3528 * 1.4), fontFace: 'Arial', bold: true, fontSize: layout.letterSize, color: '000000', margin: 0, valign: 'top' });
      }
    }
  }
  const out = await pres.write({ outputType: 'uint8array' });
  return out as Uint8Array;
}
