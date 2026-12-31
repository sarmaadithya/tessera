// A whole figure as a file's contents, for tessera_export(file, figure = "Figure 1")
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LayoutSVG } from './components/LayoutView';
import { MM, type FigureLayout } from './model/layout';
import { encodeTIFF } from './model/tiff';
import { pngBlob, rasterize, toBase64 } from './export';
import type { Sheet } from './types';

export async function figureFile(layout: FigureLayout, sheets: Sheet[], fmt: string, dpi: number): Promise<{ base64?: string; svg?: string; widthPx?: number; heightPx?: number }> {
  const svg = renderToStaticMarkup(createElement(LayoutSVG, { layout, sheets, forExport: true })), w = layout.widthMm * MM, h = layout.heightMm * MM;
  if (fmt === 'pdf') return { svg, widthPx: w, heightPx: h };
  if (fmt === 'svg') return { base64: btoa(unescape(encodeURIComponent(`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`))) };
  const c = await rasterize(svg, w, h, dpi);
  if (fmt.startsWith('tif')) return { base64: toBase64(encodeTIFF(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height, dpi).buffer as ArrayBuffer) };
  return { base64: toBase64(await (await pngBlob(c, dpi)).arrayBuffer()) };
}
