// Heat map of a grouped table: one cell per row × column, coloured by the mean.
import type { GroupedData, Selection, Sheet } from '../types';
import { summarize, clean } from '../model/stats';
import { EditText, INK, Notes, roomFor, Shift, PX_PER_CM, type EditTarget } from './frame';

const RAMPS: Record<string, string[]> = {
  viridis: ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'],
  magma: ['#000004', '#3b0f70', '#8c2981', '#de4968', '#fe9f6d', '#fcfdbf'],
  blues: ['#f7fbff', '#c6dbef', '#6baed6', '#2171b5', '#08306b'],
  rdbu: ['#2166ac', '#67a9cf', '#d1e5f0', '#f7f7f7', '#fddbc7', '#ef8a62', '#b2182b']
};

function hexToRgb(h: string) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function ramp(name: string, t: number): string {
  const r = RAMPS[name] ?? RAMPS.viridis;
  const x = Math.max(0, Math.min(1, t)) * (r.length - 1);
  const i = Math.min(r.length - 2, Math.floor(x)), f = x - i;
  const a = hexToRgb(r[i]), b = hexToRgb(r[i + 1]);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
}
const textW = (s: string, fs: number) => s.length * fs * 0.56;
const lum = (c: string) => { const m = c.match(/\d+/g)!.map(Number); return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]; };

interface P { sheet: Sheet; selection?: Selection; onSelect?: (s: Selection) => void; onEdit?: (t: EditTarget) => void; forExport?: boolean; zoom?: number; onNoteMove?: (id: string, x: number, y: number) => void }

export function heatmapLayout(sheet: Sheet) {
  const g = sheet.graph; const d = sheet.data as GroupedData;
  const fs = g.fontSize;
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  const left = 8 + Math.max(fs, ...d.rows.map((r) => textW(r, fs))) + (g.xTitle ? fs * 1.6 : 0);
  const top = (g.title ? fs * 2 : 0) + 6;
  const colLab = Math.max(...d.cols.map((c) => textW(c, fs)));
  const angled = colLab > plotW / Math.max(1, d.cols.length) * 0.95;
  const bottom = 8 + (angled ? colLab * 0.72 + fs : fs * 1.4);
  const right = 18 + 14 + 8 + fs * 3.2 + (g.yTitle ? fs * 1.6 : 0);
  const base = { width: Math.ceil(left + plotW + right), height: Math.ceil(top + plotH + bottom) };
  return { fs, plotW, plotH, left, top, bottom, right, angled, base, ...roomFor(g, base.width, base.height) };
}

export function HeatmapGraph({ sheet, selection, onSelect, onEdit, forExport, zoom = 1, onNoteMove }: P) {
  const g = sheet.graph; const d = sheet.data as GroupedData;
  const L = heatmapLayout(sheet);
  const { fs, plotW, plotH } = L;
  const vals = d.rows.map((_, r) => d.cols.map((_, c) => { const v = d.summary ? d.values[r]?.[c]?.[0] ?? null : summarize(clean(d.values[r]?.[c] ?? [])).mean; return typeof v === 'number' && Number.isFinite(v) ? v : null; }));
  const flat = vals.flat().filter((v): v is number => v !== null);
  let lo = g.yMin ?? Math.min(...flat, 0), hi = g.yMax ?? Math.max(...flat, 1);
  if (g.heatPalette === 'rdbu' && g.yMin === null && g.yMax === null) { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = -m; hi = m; }
  if (hi === lo) hi = lo + 1;
  const pal = g.heatPalette ?? 'viridis';
  const cw = plotW / Math.max(1, d.cols.length), ch = plotH / Math.max(1, d.rows.length);
  const interactive = !forExport && !!onSelect;
  const onText = interactive ? onEdit : undefined;
  const steps = 5;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={L.size.width * zoom} height={L.size.height * zoom} viewBox={`0 0 ${L.size.width} ${L.size.height}`} fontFamily={g.fontFamily} fontSize={fs}
      onClick={interactive ? () => onSelect?.(null) : undefined} style={{ background: '#fff', display: 'block' }}>
      <rect width={L.size.width} height={L.size.height} fill="#fff" />
      <Shift pad={L.pad}>
      {g.title && <EditText fs={fs} k="title" value={g.title} onEdit={onText} onPick={() => onSelect?.({ kind: 'title' })} x={L.left + plotW / 2} y={fs * 1.3} textAnchor="middle" fontSize={fs * 1.3} fontWeight={g.boldTitles ? 700 : 400} />}
      <g transform={`translate(${L.left},${L.top})`}>
        {vals.map((row, r) => row.map((v, c) => {
          const col = v === null ? '#eeeeee' : ramp(pal, (v - lo) / (hi - lo));
          return (
            <g key={`${r}-${c}`} onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: c }); } : undefined}>
              <rect x={c * cw} y={r * ch} width={cw} height={ch} fill={col} stroke="#fff" strokeWidth={1} />
              {g.valueLabels !== 'none' && v !== null && <text x={c * cw + cw / 2} y={r * ch + ch / 2} dy="0.34em" textAnchor="middle" fontSize={fs * 0.75} fill={lum(col) > 140 ? INK : '#fff'}>{Number(v.toPrecision(3))}</text>}
            </g>
          );
        }))}
        {d.rows.map((r, i) => <EditText key={r + i} fs={fs} k={`row:${i}`} value={r} onEdit={onText} onPick={() => onSelect?.(null)} x={-6} y={i * ch + ch / 2} dy="0.34em" textAnchor="end" fill={INK} />)}
        {d.cols.map((c, i) => L.angled
          ? <EditText key={c + i} fs={fs} k={`group:${i}`} value={c} onEdit={onText} onPick={() => onSelect?.(null)} transform={`translate(${i * cw + cw / 2},${plotH + 6}) rotate(-45)`} textAnchor="end" dy="0.6em" fill={INK} />
          : <EditText key={c + i} fs={fs} k={`group:${i}`} value={c} onEdit={onText} onPick={() => onSelect?.(null)} x={i * cw + cw / 2} y={plotH + 6} dy="0.9em" textAnchor="middle" fill={INK} />)}
        {g.xTitle && <EditText fs={fs} k="xTitle" value={g.xTitle} onEdit={onText} onPick={() => onSelect?.(null)} transform={`translate(${-(L.left - fs * 0.9)},${plotH / 2}) rotate(-90)`} textAnchor="middle" fill={INK} />}
        <defs><linearGradient id={`hm-${sheet.id}`} x1="0" y1="1" x2="0" y2="0">{Array.from({ length: 11 }, (_, k) => <stop key={k} offset={k / 10} stopColor={ramp(pal, k / 10)} />)}</linearGradient></defs>
        <g transform={`translate(${plotW + 18},0)`}>
          <rect width={14} height={plotH} fill={`url(#hm-${sheet.id})`} stroke={INK} strokeWidth={0.5} />
          {Array.from({ length: steps }, (_, k) => { const t = k / (steps - 1); const v = lo + t * (hi - lo); return <g key={k}><line x1={14} x2={18} y1={plotH * (1 - t)} y2={plotH * (1 - t)} stroke={INK} /><text x={21} y={plotH * (1 - t)} dy="0.34em" fontSize={fs * 0.8} fill={INK}>{Number(v.toPrecision(3))}</text></g>; })}
          {g.yTitle && <EditText fs={fs} k="yTitle" value={g.yTitle} onEdit={onText} onPick={() => onSelect?.(null)} transform={`translate(${21 + fs * 3.4},${plotH / 2}) rotate(90)`} textAnchor="middle" fill={INK} />}
        </g>
      </g>
      <Notes spec={g} W={L.base.width} H={L.base.height} interactive={interactive} selection={selection} onSelect={onSelect} onEdit={onEdit} onNoteMove={onNoteMove} />
      </Shift>
    </svg>
  );
}
