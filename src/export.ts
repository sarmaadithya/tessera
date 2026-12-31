import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import GraphSVG, { graphSize } from './graph/GraphSVG';
import type { Project, Sheet } from './types';
import { desktop } from './engine';
import { defaultGraph } from './model/defaults';
import { encodeTIFF } from './model/tiff';

const safeName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim() || 'graph';

export function svgMarkup(sheet: Sheet): string {
  const body = renderToStaticMarkup(createElement(GraphSVG, { sheet, forExport: true }));
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;
}

function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const toBase64 = (buf: ArrayBuffer) => {
  let s = '';
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

/** The resolution (dots per inch) written into a PNG file, so other programs place the picture at its printed size. */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  const chunk = new Uint8Array(21), v = new DataView(chunk.buffer); // length, "pHYs", x and y per metre, unit, CRC
  const perMetre = Math.round(dpi / 0.0254);
  v.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); v.setUint32(8, perMetre); v.setUint32(12, perMetre); chunk[16] = 1;
  let crc = 0xffffffff;
  for (let i = 4; i < 17; i++) { crc ^= chunk[i]; for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
  v.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  const out = new Uint8Array(png.length + 21); // straight after the header chunk, which always ends at byte 33
  out.set(png.subarray(0, 33)); out.set(chunk, 33); out.set(png.subarray(33), 54);
  return out;
}

export async function pngBlob(canvas: HTMLCanvasElement, dpi: number): Promise<Blob> {
  const b: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!b) throw new Error(`The picture would be ${canvas.width} × ${canvas.height} pixels, which is too large. Make it smaller, or save it as PDF.`);
  return new Blob([withDpi(new Uint8Array(await b.arrayBuffer()), dpi) as unknown as BlobPart], { type: 'image/png' });
}

export async function exportSVG(sheet: Sheet) {
  const svg = svgMarkup(sheet);
  const name = `${safeName(sheet.name)}.svg`;
  const d = desktop();
  if (d) return d.saveFile({ defaultName: name, content: svg, filters: [{ name: 'SVG', extensions: ['svg'] }] });
  download(name, new Blob([svg], { type: 'image/svg+xml' }));
  return name;
}

export async function exportPNG(sheet: Sheet, dpi = 300) {
  const svg = svgMarkup(sheet);
  const { width, height } = graphSize(sheet);
  const scale = dpi / 96;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not render the graph')); img.src = url; });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  const blob = await pngBlob(canvas, dpi);
  const name = `${safeName(sheet.name)}.png`;
  const d = desktop();
  if (d) return d.saveFile({ defaultName: name, content: toBase64(await blob.arrayBuffer()), encoding: 'base64', filters: [{ name: 'PNG image', extensions: ['png'] }] });
  download(name, blob);
  return name;
}

export async function exportPDF(sheet: Sheet) {
  const svg = svgMarkup(sheet).replace(/^<\?xml[^>]*>\n/, '');
  const { width, height } = graphSize(sheet);
  const d = desktop();
  if (d) return d.exportPdf({ svg, widthPx: width, heightPx: height, defaultName: `${safeName(sheet.name)}.pdf` });
  // Browser fallback: open a print dialog with the graph at its exact size.
  const w = window.open('', '_blank');
  if (!w) return null;
  w.document.write(`<!doctype html><title>${sheet.name}</title><style>@page{size:${width}px ${height}px;margin:0}body{margin:0}</style>${svg}`);
  w.document.close();
  w.focus();
  w.print();
  return null;
}

// ---- R code saved with exports

/** "Also save the R code" (remembered on this computer; on unless switched off) */
export const exportRCode = () => { try { return localStorage.getItem('tessera.exportR') !== '0'; } catch { return true; } };
export const setExportRCode = (on: boolean) => { try { localStorage.setItem('tessera.exportR', on ? '1' : '0'); } catch { /* ignore */ } };

/** Write R scripts next to an exported file (in the desktop app), or download them (in a browser).
 *  savedPath is what the export returned: the file's path in the desktop app. */
export async function saveScriptsBeside(savedPath: unknown, files: { name: string; content: string }[], folder?: string): Promise<string | null> {
  if (!files.length) return null;
  const d = desktop();
  if (d?.writeBeside && typeof savedPath === 'string' && /[\\/]/.test(savedPath)) {
    const r = await d.writeBeside({ basePath: savedPath, folder, files });
    return r.error ? null : folder ?? files[0].name;
  }
  if (!d) { files.forEach((f, i) => setTimeout(() => download(folder ? `${folder} - ${f.name}` : f.name, new Blob([f.content], { type: 'text/plain' })), i * 250)); return folder ?? files[0].name; }
  return null;
}

// ---- project files

/** What went wrong with a file, in words. */
export function fileProblem(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/ENOSPC|EDQUOT/.test(m)) return 'the disk is full. Make room, or save to another place with Save As';
  if (/EACCES|EPERM|EROFS/.test(m)) return 'Tessera is not allowed to write there. Choose another folder with Save As';
  if (/EBUSY|ETXTBSY/.test(m)) return 'another program is using the file. Close it there and try again';
  if (/ENOENT/.test(m)) return 'the folder no longer exists. Choose another one with Save As';
  if (/EIO|ENXIO|ETIMEDOUT|EHOSTDOWN|ENOTCONN/.test(m)) return 'the disk or server does not answer. Your work is still open: save it to another place with Save As';
  return m.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 1);
}

export function parseProject(text: string): Project {
  let p;
  try { p = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('This file is damaged or incomplete, so Tessera cannot read it. If it is in a synced folder, look there for an earlier version.'); }
  if (p?.format !== 'tessera' || !Array.isArray(p.sheets) || !p.sheets.length) throw new Error('This is not a Tessera project file');
  if (p.sheets.some((x: Partial<Sheet> | null) => !x?.data?.kind || !x.graph)) throw new Error('This file is damaged: an experiment in it has no data. If it is in a synced folder, look there for an earlier version.');
  // fill in settings added in newer versions
  for (const s of p.sheets) {
    s.graph = { ...defaultGraph(s.data.kind), ...s.graph }; s.excluded = s.excluded ?? [];
    // older versions switched "Connect means" on for bar graphs by default; untick it unless the user chose it
    for (const g of [s.graph, ...(Array.isArray(s.views) ? s.views.map((v: { graph: unknown }) => v.graph) : [])] as any[]) if (g && g.type === 'bar' && g.connectMeans && !g.connectMeansChosen) g.connectMeans = false;
  }
  return p as Project;
}

/** `onChanged` is asked when the file was changed by another program or computer since it was opened. */
export async function saveProject(p: Project, name: string, path?: string | null, onChanged?: () => Promise<'over' | 'copy' | null>) {
  const content = serializeProject(p);
  const d = desktop();
  if (path && d?.projectSave) {
    let r = await d.projectSave({ path, content });
    if (r && typeof r === 'object') {
      const what = onChanged ? await onChanged() : 'over';
      if (!what) return null;
      if (what === 'copy') { const [, base, end] = /^(.*?)(\.tessera)?$/i.exec(name)!; return d.saveFile({ defaultName: `${base} (my copy)${end ?? '.tessera'}`, content, filters: [{ name: 'Tessera project', extensions: ['tessera'] }] }); }
      r = await d.projectSave({ path, content, force: true });
    }
    if (typeof r === 'string') return r;
  }
  if (d) return d.saveFile({ defaultName: name, content, filters: [{ name: 'Tessera project', extensions: ['tessera'] }] });
  download(name, new Blob([content], { type: 'application/json' }));
  return name;
}

/** Open a Tessera project (.tessera, or the same JSON saved as .json). */
export function openBytes(name: string, bytes: Uint8Array): { project: Project; name: string } {
  if (!/\.(tessera|json)$/i.test(name)) throw new Error(`Tessera opens .tessera projects, and tables from Excel or CSV files. “${name}” is neither.`);
  return { project: parseProject(new TextDecoder().decode(bytes)), name };
}

export async function openProject(): Promise<{ project: Project; name: string; path?: string } | null> {
  const filters = [{ name: 'Tessera project', extensions: ['tessera', 'json'] }];
  const d = desktop();
  if (d?.readFile) {
    const f = await d.readFile({ filters });
    if (!f) return null;
    return { ...openBytes(f.name, Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))), path: f.path };
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.tessera,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try { resolve(openBytes(file.name, new Uint8Array(await file.arrayBuffer()))); } catch (e) { reject(e); }
    };
    input.click();
  });
}

/** Export any SVG markup (used for figure layouts) as PDF, SVG or PNG. */
export async function exportMarkup(svgBody: string, widthPx: number, heightPx: number, name: string, fmt: 'pdf' | 'svg' | 'png', dpi = 300) {
  const base = safeName(name);
  const d = desktop();
  if (fmt === 'pdf') {
    if (d) return d.exportPdf({ svg: svgBody, widthPx, heightPx, defaultName: `${base}.pdf` });
    const w = window.open('', '_blank'); if (!w) return null;
    w.document.write(`<!doctype html><title>${base}</title><style>@page{size:${widthPx}px ${heightPx}px;margin:0}body{margin:0}</style>${svgBody}`); w.document.close(); w.print();
    return null;
  }
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${svgBody}`;
  if (fmt === 'svg') {
    if (d) return d.saveFile({ defaultName: `${base}.svg`, content: svg, filters: [{ name: 'SVG', extensions: ['svg'] }] });
    download(`${base}.svg`, new Blob([svg], { type: 'image/svg+xml' })); return base;
  }
  const scale = dpi / 96;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not render the figure')); img.src = url; });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthPx * scale); canvas.height = Math.round(heightPx * scale);
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url);
  const blob = await pngBlob(canvas, dpi);
  if (d) return d.saveFile({ defaultName: `${base}.png`, content: toBase64(await blob.arrayBuffer()), encoding: 'base64', filters: [{ name: 'PNG image', extensions: ['png'] }] });
  download(`${base}.png`, blob); return base;
}


/** Render SVG markup onto a white canvas at the given resolution. */
export async function rasterize(svgBody: string, widthPx: number, heightPx: number, dpi: number, transparent = false): Promise<HTMLCanvasElement> {
  const svg = svgBody.startsWith('<?xml') ? svgBody : `<?xml version="1.0" encoding="UTF-8"?>\n${svgBody}`;
  const scale = dpi / 96;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not render the graph')); img.src = url; });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthPx * scale); canvas.height = Math.round(heightPx * scale);
  const ctx = canvas.getContext('2d')!; if (!transparent) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url);
  return canvas;
}

export async function exportTIFF(svgBody: string, widthPx: number, heightPx: number, name: string, dpi = 300) {
  const c = await rasterize(svgBody, widthPx, heightPx, dpi);
  const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const tif = encodeTIFF(data, c.width, c.height, dpi);
  const fname = `${safeName(name)}.tif`;
  const d = desktop();
  if (d) return d.saveFile({ defaultName: fname, content: toBase64(tif.buffer as ArrayBuffer), encoding: 'base64', filters: [{ name: 'TIFF image', extensions: ['tif', 'tiff'] }] });
  download(fname, new Blob([tif.buffer as ArrayBuffer], { type: 'image/tiff' })); return fname;
}

export async function exportSheetTIFF(sheet: Sheet, dpi = 300) {
  const { width, height } = graphSize(sheet);
  return exportTIFF(svgMarkup(sheet), width, height, sheet.name, dpi);
}

/** Copy a graph to the clipboard as a high-resolution picture (paste into PowerPoint, Keynote, Word…). */
export async function copyGraph(sheet: Sheet) {
  const { width, height } = graphSize(sheet);
  const c = await rasterize(svgMarkup(sheet), width, height, 300);
  const blob = await pngBlob(c, 300);
  const d = desktop();
  if (d?.copyImage) { await d.copyImage(toBase64(await blob.arrayBuffer())); return true; }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

/** Save any binary file (e.g. a source-data spreadsheet). */
export async function saveBinary(name: string, bytes: Uint8Array, filter: { name: string; extensions: string[] }) {
  const d = desktop();
  if (d) return d.saveFile({ defaultName: name, content: toBase64(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer), encoding: 'base64', filters: [filter] });
  download(name, new Blob([bytes.buffer as ArrayBuffer])); return name;
}

/** The graph as a file's contents, for the console and agents: PNG or TIFF bytes, SVG text, or SVG to print as PDF. */
export async function graphFile(sheet: Sheet, fmt: string, dpi = 300): Promise<{ base64?: string; svg?: string; widthPx?: number; heightPx?: number }> {
  const { width, height } = graphSize(sheet);
  if (fmt === 'pdf') return { svg: svgMarkup(sheet).replace(/^<\?xml[^>]*>\n/, ''), widthPx: width, heightPx: height };
  if (fmt === 'svg') return { base64: btoa(unescape(encodeURIComponent(svgMarkup(sheet)))) };
  const c = await rasterize(svgMarkup(sheet), width, height, dpi);
  if (fmt === 'tif' || fmt === 'tiff') {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    return { base64: toBase64(encodeTIFF(data, c.width, c.height, dpi).buffer as ArrayBuffer) };
  }
  const blob = await pngBlob(c, dpi);
  return { base64: toBase64(await blob.arrayBuffer()) };
}
