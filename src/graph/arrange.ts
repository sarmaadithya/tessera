// Lay a figure's graphs out in a grid with their axes lined up: every panel gets the same scale, and each one is shifted
// so that the plot areas (not the outer edges, which depend on label widths) form straight rows and columns.
import type { Sheet } from '../types';
import { MM, type FigureLayout, type LayoutItem } from '../model/layout';
import { graphSize, plotOrigin } from './GraphSVG';

export function linedUp(layout: FigureLayout, sheets: Sheet[], cols: number): { items: LayoutItem[]; bottom: number } {
  const graphs = layout.items.filter((i) => i.type === 'graph');
  const margin = 6, gap = 5, c = Math.max(1, Math.min(cols, graphs.length));
  const info = graphs.map((g) => { const s = sheets.find((x) => x.id === g.sheetId); const sz = s ? graphSize(s) : { width: 300, height: 220 }; const o = s ? plotOrigin(s) : { left: 0, top: 0 }; return { g, ...sz, ...o }; });
  const colsInfo = Array.from({ length: c }, (_, k) => info.filter((_, i) => i % c === k));
  const left = colsInfo.map((ci) => Math.max(...ci.map((x) => x.left)));
  const right = colsInfo.map((ci) => Math.max(...ci.map((x) => x.width - x.left)));
  const cellW = (layout.widthMm - 2 * margin - gap * (c - 1)) / c;
  const sc = Math.min(...colsInfo.map((_, k) => (cellW * MM) / (left[k] + right[k]))); // px on page per graph px
  const rows = Math.ceil(info.length / c);
  const rowsInfo = Array.from({ length: rows }, (_, r) => info.slice(r * c, r * c + c));
  const top = rowsInfo.map((ri) => Math.max(...ri.map((x) => x.top)));
  const bottom = rowsInfo.map((ri) => Math.max(...ri.map((x) => x.height - x.top)));
  const placed = new Map<string, LayoutItem>();
  let y0 = margin;
  rowsInfo.forEach((ri, r) => {
    ri.forEach((x, k) => {
      const colX = margin + k * (cellW + gap);
      placed.set(x.g.id, { ...x.g, w: (x.width * sc) / MM, x: colX + ((left[k] - x.left) * sc) / MM, y: y0 + ((top[r] - x.top) * sc) / MM });
    });
    y0 += ((top[r] + bottom[r]) * sc) / MM + gap;
  });
  return { items: layout.items.map((i) => placed.get(i.id) ?? i), bottom: y0 - gap + margin };
}
