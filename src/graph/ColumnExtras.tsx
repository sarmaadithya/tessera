// Column-table graphs that are not one symbol/bar per group: frequency histogram, normal QQ plot and the
// Gardner-Altman estimation plot (two groups plus their difference with its 95% CI on a second axis).
import type { ColumnData, Selection, Sheet } from '../types';
import { darken, groupColor, isLight } from '../palettes';
import { clean, qt, summarize } from '../model/stats';
import { Frame, frameLayout, INK, Marker, numAxis, PX_PER_CM, yOpts, type EditTarget, type LegendItem } from './frame';

interface GProps { sheet: Sheet; selection?: Selection; onSelect?: (s: Selection) => void; onEdit?: (t: EditTarget) => void; forExport?: boolean; zoom?: number; onNoteMove?: (id: string, x: number, y: number) => void }

export const EXTRA_COLUMN_TYPES = ['histogram', 'qq', 'estimation'] as const;
export const isExtraColumn = (sheet: Sheet) => sheet.data.kind === 'column' && (EXTRA_COLUMN_TYPES as readonly string[]).includes(sheet.graph.type);

/** the colour of a data set's points: its own, else the graph's choice ("Auto" is the data set's colour here) */
const pointCol = (g: Sheet['graph'], name: string, color: string) => g.seriesStyle?.[name]?.pointColor ?? (g.pointColor === 'black' ? '#1a1a1a' : g.pointColor === 'white' ? '#ffffff' : g.pointColor === 'custom' ? g.pointCustom ?? color : color);

/** the plot area, to cut off what lies outside an axis range the user typed */
const Cut = ({ id, L }: { id: string; L: { plotW: number; plotH: number } }) => <defs><clipPath id={id}><rect x={-4} y={-4} width={L.plotW + 8} height={L.plotH + 8} /></clipPath></defs>;

function groups(sheet: Sheet) {
  const d = sheet.data as ColumnData; const g = sheet.graph;
  // the user's order, with columns added since then at the end
  const chosen = (g.seriesOrder ?? []).map((n) => d.groups.indexOf(n)).filter((i) => i >= 0);
  const order = [...chosen, ...d.groups.map((_, i) => i).filter((i) => !chosen.includes(i))];
  return order.filter((i) => !g.seriesStyle?.[d.groups[i]]?.hidden).map((i) => ({
    i, name: d.groups[i], color: groupColor(g.palette, g.colorOverrides, d.groups[i], i),
    values: clean(d.values[i] ?? []), // excluded values are already removed (withEffectiveData)
  })).filter((x) => x.values.length > 0);
}

/** a "nice" bin width: 1, 2 or 5 × 10^k, giving roughly √n (5–20) bins */
export function niceBin(lo: number, hi: number, n: number) {
  const k = Math.min(20, Math.max(5, Math.round(Math.sqrt(Math.max(1, n)))));
  const raw = (hi - lo) / k || 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((w) => w >= raw) ?? raw;
}

export function histogramBins(values: number[], width: number, start: number) {
  const counts = new Map<number, number>();
  for (const v of values) { const k = Math.floor((v - start) / width + 1e-9); counts.set(k, (counts.get(k) ?? 0) + 1); }
  return counts;
}

// ------------------------------------------------------------------ histogram
function histModel(sheet: Sheet) {
  const g = sheet.graph; const G = groups(sheet);
  const all = G.flatMap((x) => x.values);
  const lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
  const width = g.histBin && g.histBin > 0 ? g.histBin : niceBin(lo, hi, all.length / Math.max(1, G.length));
  const start = g.histStart ?? Math.floor(lo / width) * width;
  const kMax = Math.floor((hi - start) / width + 1e-9);
  const mode = g.histMode ?? 'count';
  const series = G.map((x) => {
    const c = histogramBins(x.values, width, start);
    let acc = 0;
    const bins = Array.from({ length: kMax + 1 }, (_, k) => {
      const n = c.get(k) ?? 0; acc += n;
      const v = mode === 'percent' ? (100 * n) / x.values.length : mode === 'cumulative' ? (100 * acc) / x.values.length : n;
      return { x0: start + k * width, x1: start + (k + 1) * width, v };
    });
    return { ...x, bins };
  });
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  const top = Math.max(1, ...series.flatMap((s) => s.bins.map((b) => b.v)));
  const xAxis = numAxis(start, start + (kMax + 1) * width, 0, plotW, { log: false, min: g.xMin ?? start, max: g.xMax ?? start + (kMax + 1) * width, tick: g.xTick ?? (kMax > 12 ? width * 2 : width), zero: false });
  const yAxis = numAxis(0, top, plotH, 0, yOpts(g, { log: false, min: g.yMin ?? 0 }));
  const legend: LegendItem[] = series.length > 1 ? series.map((s) => ({ index: s.i, name: s.name, color: s.color, kind: 'rect' })) : [];
  return { series, width, mode, xAxis, yAxis, legend, L: frameLayout(g, yAxis, xAxis, legend) };
}

export function HistogramGraph({ sheet, selection, onSelect, onEdit, forExport, zoom, onNoteMove }: GProps) {
  const g = sheet.graph; const M = histModel(sheet);
  const X = M.xAxis.scale, Y = M.yAxis.scale;
  const n = M.series.length; const interactive = !forExport && !!onSelect;
  return (
    <Frame spec={g} yAxis={M.yAxis} xAxis={M.xAxis} legend={M.legend} L={M.L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      <defs><clipPath id={`cut-${sheet.id}`}><rect x={0} y={0} width={M.L.plotW} height={M.L.plotH + 1} /></clipPath></defs>
      {M.series.map((s, si) => {
        const own = g.seriesStyle?.[s.name] ?? {};
        const stroke = own.borderColor ?? (g.borderColor === 'match' ? darken(s.color, 0.35) : INK);
        if (M.mode === 'cumulative') {
          const pts = s.bins.map((b) => `${X(b.x1)},${Y(b.v)}`);
          return <path key={si} clipPath={`url(#cut-${sheet.id})`} onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: s.i }); } : undefined} d={`M${X(s.bins[0]?.x0 ?? 0)},${Y(0)}L` + pts.join('L')} fill="none" stroke={s.color} strokeWidth={g.lineWidth * 1.4} />;
        }
        return (
          <g key={si} clipPath={`url(#cut-${sheet.id})`} onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: s.i }); } : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
            {s.bins.map((b, k) => {
              const x0 = X(b.x0), x1 = X(b.x1), w = (x1 - x0) / (n > 1 ? n : 1);
              const x = n > 1 ? x0 + si * w : x0;
              return b.v > 0 ? <rect key={k} x={x} y={Y(b.v)} width={Math.max(0, w)} height={Math.max(0, Y(0) - Y(b.v))} fill={g.fillMode === 'outline' ? '#fff' : s.color} fillOpacity={own.fillOpacity ?? g.fillOpacity} stroke={stroke} strokeWidth={g.lineWidth} /> : null;
            })}
          </g>
        );
      })}
    </Frame>
  );
}

// ------------------------------------------------------------------ QQ plot
/** Blom's plotting positions for QQ plots */
export function qnorm(p: number) {
  // Acklam's rational approximation (|error| < 1.2e-9)
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function qqModel(sheet: Sheet) {
  const g = sheet.graph; const G = groups(sheet);
  const series = G.map((x) => {
    const v = [...x.values].sort((a, b) => a - b); const n = v.length; const s = summarize(v);
    return { ...x, pts: v.map((y, k) => ({ pred: s.mean + s.sd * qnorm((k + 1 - 0.375) / (n + 0.25)), y })) };
  });
  const all = series.flatMap((s) => s.pts.flatMap((p) => [p.pred, p.y])).filter(Number.isFinite);
  const lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  const xAxis = numAxis(lo, hi, 0, plotW, { log: false, min: g.xMin ?? null, max: g.xMax ?? null, tick: g.xTick, zero: false });
  const yAxis = numAxis(lo, hi, plotH, 0, yOpts(g, { log: false, zero: false }));
  const legend: LegendItem[] = series.length > 1 ? series.map((s) => ({ index: s.i, name: s.name, color: s.color, kind: 'point' })) : [];
  return { series, lo, hi, xAxis, yAxis, legend, L: frameLayout(g, yAxis, xAxis, legend) };
}

export function QQGraph({ sheet, selection, onSelect, onEdit, forExport, zoom, onNoteMove }: GProps) {
  const g = sheet.graph; const M = qqModel(sheet);
  const X = M.xAxis.scale, Y = M.yAxis.scale;
  const [d0, d1] = [Math.max(M.xAxis.domain[0], M.yAxis.domain[0]), Math.min(M.xAxis.domain[1], M.yAxis.domain[1])];
  return (
    <Frame spec={g} yAxis={M.yAxis} xAxis={M.xAxis} legend={M.legend} L={M.L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      <Cut id={`cut-${sheet.id}`} L={M.L} />
      <line x1={X(d0)} y1={Y(d0)} x2={X(d1)} y2={Y(d1)} stroke="#9a9a9a" strokeWidth={g.lineWidth} strokeDasharray="4 3" />
      {M.series.map((s, si) => {
        const f = pointCol(g, s.name, s.color);
        return <g key={si} clipPath={`url(#cut-${sheet.id})`} onClick={!forExport && onSelect ? (e) => { e.stopPropagation(); onSelect({ kind: 'group', index: s.i }); } : undefined} style={!forExport && onSelect ? { cursor: 'pointer' } : undefined}>{s.pts.map((p, k) => <Marker key={k} x={X(p.pred)} y={Y(p.y)} size={g.seriesStyle?.[s.name]?.size ?? g.pointSize} shape={g.seriesStyle?.[s.name]?.shape ?? g.pointShape} fill={f} stroke={isLight(f) ? '#333' : darken(f, 0.35)} />)}</g>;
      })}
    </Frame>
  );
}

// ------------------------------------------------------------------ estimation plot
/** mean difference B − A with its 95% CI: paired when the analysis is paired, Welch when it is Welch's, else pooled */
export function meanDifference(a: number[], b: number[], how: 'pooled' | 'welch' | 'paired') {
  const tq = (df: number) => (df > 0 ? qt(0.975, df) : NaN);
  if (how === 'paired') {
    const n = Math.min(a.length, b.length); const d = Array.from({ length: n }, (_, i) => b[i] - a[i]); const s = summarize(d);
    const h = tq(n - 1) * s.sem; return { diff: s.mean, lo: s.mean - h, hi: s.mean + h };
  }
  const A = summarize(a), B = summarize(b); const diff = B.mean - A.mean;
  if (how === 'welch') {
    const va = A.sd ** 2 / A.n, vb = B.sd ** 2 / B.n; const se = Math.sqrt(va + vb);
    const df = (va + vb) ** 2 / (va ** 2 / (A.n - 1) + vb ** 2 / (B.n - 1)); const h = tq(df) * se; return { diff, lo: diff - h, hi: diff + h };
  }
  const sp = Math.sqrt(((A.n - 1) * A.sd ** 2 + (B.n - 1) * B.sd ** 2) / (A.n + B.n - 2)); const se = sp * Math.sqrt(1 / A.n + 1 / B.n);
  const h = tq(A.n + B.n - 2) * se; return { diff, lo: diff - h, hi: diff + h };
}

function estModel(sheet: Sheet) {
  const g = sheet.graph; const G = groups(sheet).slice(0, 2);
  const test = sheet.analysis?.test ?? '';
  const how: 'pooled' | 'welch' | 'paired' = test === 'paired_t' || test === 'wilcoxon' ? 'paired' : test === 'welch_t' ? 'welch' : 'pooled';
  // pairs are rows of the table with a value in both groups; the means and the difference use only those
  const d = sheet.data as ColumnData;
  const pairs = how === 'paired' && G.length === 2 ? (d.values[G[0].i] ?? []).map((a, r) => [a, d.values[G[1].i]?.[r]] as const).filter((p): p is readonly [number, number] => p.every((v) => typeof v === 'number' && Number.isFinite(v))) : [];
  if (how === 'paired' && G.length === 2) { G[0] = { ...G[0], values: pairs.map((p) => p[0]) }; G[1] = { ...G[1], values: pairs.map((p) => p[1]) }; }
  const md = G.length === 2 && G.every((x) => x.values.length > 1) ? meanDifference(G[0].values, G[1].values, how) : null;
  const all = G.flatMap((x) => x.values);
  const mA = G[0] ? summarize(G[0].values).mean : 0;
  const ext = md ? [mA + md.lo, mA + md.hi, mA] : [];
  const vals = [...all, ...ext];
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  const yAxis = numAxis(vals.length ? Math.min(...vals) : 0, vals.length ? Math.max(...vals) : 1, plotH, 0, yOpts(g, { log: false, zero: false }));
  const band = (plotW - g.fontSize * 4.5) / 3;
  const xAxis = { kind: 'cat' as const, labels: [...G.map((x, k) => ({ text: x.name, x: (k + 0.5) * band, edit: `group:${x.i}` as const })), ...(md ? [{ text: `${G[1].name} − ${G[0].name}`, x: 2.5 * band }] : [])] };
  return { G, pairs, md, mA, band, how, xAxis, yAxis, legend: [] as LegendItem[], L: frameLayout(g, yAxis, xAxis, []) };
}

export function EstimationGraph({ sheet, selection, onSelect, onEdit, forExport, zoom, onNoteMove }: GProps) {
  const g = sheet.graph; const M = estModel(sheet);
  const Y = M.yAxis.scale; const lw = g.lineWidth;
  const fs = g.fontSize;
  // points spread sideways only where they would overlap (a simple beeswarm)
  const swarmX = (vals: number[], r: number) => {
    const placed: { x: number; y: number }[] = [];
    return vals.map((v) => { const y = Y(v); let best = 0; for (let k = 0; k < 60; k++) { const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * r * 0.9; if (placed.every((p) => (p.x - off) ** 2 + (p.y - y) ** 2 >= (r * 1.9) ** 2)) { best = off; break; } } placed.push({ x: best, y }); return Math.max(-M.band * 0.3, Math.min(M.band * 0.3, best)); });
  };
  const right = M.md ? (() => {
    // the difference axis: 0 at group A's mean, same units as the left axis
    const z = Y(M.mA); const x = M.band * 2.5 + M.band * 0.38;
    const span = M.yAxis.domain[1] - M.yAxis.domain[0];
    const step = (M.yAxis.ticks[1] ?? 1) - (M.yAxis.ticks[0] ?? 0) || span / 5;
    const ks: number[] = []; const k0 = Math.ceil((M.yAxis.domain[0] - M.mA) / step - 1e-9);
    for (let k = k0; M.mA + k * step <= M.yAxis.domain[1] + 1e-9; k++) ks.push(k * step);
    const dp = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
    const lab = (v: number) => (Math.abs(v) < step * 1e-6 ? 0 : v).toFixed(dp);
    return (
      <g>
        <line x1={x} x2={x} y1={Y(M.yAxis.domain[1])} y2={Y(M.yAxis.domain[0])} stroke={INK} strokeWidth={lw} />
        {ks.map((v) => <g key={v}><line x1={x} x2={x + 5} y1={Y(M.mA + v)} y2={Y(M.mA + v)} stroke={INK} strokeWidth={lw} /><text x={x + 8} y={Y(M.mA + v)} dy="0.34em" fontSize={fs * 0.9} fill={INK}>{lab(v)}</text></g>)}
        <line x1={M.band * 0.2} x2={x} y1={z} y2={z} stroke="#9a9a9a" strokeWidth={lw * 0.8} strokeDasharray="4 3" />
        <line x1={M.band * 1.5} x2={x} y1={Y(M.mA + M.md.diff)} y2={Y(M.mA + M.md.diff)} stroke="#9a9a9a" strokeWidth={lw * 0.8} strokeDasharray="4 3" />
        <line x1={M.band * 2.5} x2={M.band * 2.5} y1={Y(M.mA + M.md.lo)} y2={Y(M.mA + M.md.hi)} stroke={INK} strokeWidth={lw * 1.6} />
        <Marker x={M.band * 2.5} y={Y(M.mA + M.md.diff)} size={g.pointSize * 1.4} shape="circle" fill={INK} stroke={INK} />
      </g>
    );
  })() : null;
  return (
    <Frame spec={g} yAxis={M.yAxis} xAxis={M.xAxis} legend={M.legend} L={M.L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      <Cut id={`cut-${sheet.id}`} L={M.L} />
      {M.how === 'paired' && <g clipPath={`url(#cut-${sheet.id})`}>{M.pairs.map(([a, b], k) => <line key={`p${k}`} x1={M.band * 0.5} x2={M.band * 1.5} y1={Y(a)} y2={Y(b)} stroke="#c8c8c8" strokeWidth={lw * 0.8} />)}</g>}
      {M.G.map((s, gi) => {
        const f = pointCol(g, s.name, s.color); const cx = (gi + 0.5) * M.band; const sm = summarize(s.values);
        const sz = g.seriesStyle?.[s.name]?.size ?? g.pointSize;
        const xs = M.how === 'paired' ? s.values.map(() => 0) : swarmX(s.values, sz / 2);
        return (
          <g key={gi} clipPath={`url(#cut-${sheet.id})`} onClick={!forExport && onSelect ? (e) => { e.stopPropagation(); onSelect({ kind: 'group', index: s.i }); } : undefined} style={!forExport && onSelect ? { cursor: 'pointer' } : undefined}>
            {s.values.map((v, k) => <Marker key={k} x={cx + xs[k]} y={Y(v)} size={g.seriesStyle?.[s.name]?.size ?? g.pointSize} shape={g.seriesStyle?.[s.name]?.shape ?? g.pointShape} fill={f} stroke={isLight(f) ? '#333' : darken(f, 0.35)} />)}
            <line x1={cx - M.band * 0.28} x2={cx + M.band * 0.28} y1={Y(sm.mean)} y2={Y(sm.mean)} stroke={INK} strokeWidth={lw * 1.6} />
          </g>
        );
      })}
      {right}
      {M.md && (() => { const x = M.band * 2.88 + fs * 3.4, y = (Y(M.yAxis.domain[0]) + Y(M.yAxis.domain[1])) / 2; return <text x={x} y={y} textAnchor="middle" fontSize={fs * 0.9} fontWeight={600} fill={INK} transform={`rotate(90 ${x} ${y})`}>Mean difference</text>; })()}
    </Frame>
  );
}

export function extraModelL(sheet: Sheet) {
  return sheet.graph.type === 'histogram' ? histModel(sheet).L : sheet.graph.type === 'qq' ? qqModel(sheet).L : estModel(sheet).L;
}
export function ExtraColumnGraph(p: GProps) {
  return p.sheet.graph.type === 'histogram' ? <HistogramGraph {...p} /> : p.sheet.graph.type === 'qq' ? <QQGraph {...p} /> : <EstimationGraph {...p} />;
}
