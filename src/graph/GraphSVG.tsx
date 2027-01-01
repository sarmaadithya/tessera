// Column, grouped and nested graphs (categorical X axis), plus the dispatcher for all graph types.
import { pairKey } from '../model/brackets';
import { groupedAsColumns } from '../model/extract';
import { useState, type ReactNode } from 'react';
import type { ColumnData, Comparison, FillPattern, GraphSpec, GroupedData, NestedData, PointShape, Selection, Sheet } from '../types';
import { darken, groupColor, isLight, lighten, paletteColors } from '../palettes';
import { comparisonP, starCount } from '../model/starScale';
import { clean, formatP, kde, stars, summarize, summaryFromMean, type Summary } from '../model/stats';
import { withEffectiveData } from '../model/extract';
import { allSlots, MAIN } from '../model/slots';
import { Frame, frameLayout, hframeLayout, INK, numAxis, PX_PER_CM, withBreak, Point, yOpts, type EditTarget, type LegendItem } from './frame';
import { follow } from '../drag';
import { HeatmapGraph, heatmapLayout } from './Heatmap';
import { ContingencyGraph, MultivarGraph, otherGraphSize, otherPlotOrigin, PieGraph, SurvivalGraph, XYGraph, contingencyWidth } from './OtherGraphs';
import { ExtraColumnGraph, extraModelL, isExtraColumn } from './ColumnExtras';

export { PX_PER_CM };
export type { EditTarget };

interface Props {
  sheet: Sheet;
  selection?: Selection;
  onSelect?: (s: Selection) => void;
  onEdit?: (t: EditTarget) => void;
  forExport?: boolean;
  zoom?: number;
  /** move a text note (fractions of the graph size) */
  onNoteMove?: (id: string, x: number, y: number) => void;
}

interface Item {
  name: string; color: string; cx: number; width: number; values: number[]; s: Summary;
  groupIndex: number; colIndex: number; rowIndex: number; shape: PointShape; size: number; pointCol?: string;
  units?: number[]; unitMeans?: { mean: number; unit: number }[]; rowIds?: number[];
  /** stacked bars: sum of the bars below this one */
  stackBase?: number;
}
interface Bracket { x1: number; x2: number; base: number; label: string; y?: number; key: string; pair: string }
interface ColMark { x: number; /** the middle of its column and half the column's width */ cx: number; half: number; y: number; label: string; key: string }

/** Centre and error-bar extent for the chosen error type. */
export function centreAndError(s: Summary, kind: string): { c: number; e: [number, number] | null } {
  switch (kind) {
    case 'sd': return { c: s.mean, e: Number.isFinite(s.sd) ? [s.mean - s.sd, s.mean + s.sd] : null };
    case 'sem': return { c: s.mean, e: Number.isFinite(s.sem) ? [s.mean - s.sem, s.mean + s.sem] : null };
    case 'ci95': return { c: s.mean, e: Number.isFinite(s.ci) ? [s.mean - s.ci, s.mean + s.ci] : null };
    case 'range': return { c: s.mean, e: s.n ? [s.min, s.max] : null };
    case 'iqr': return { c: s.median, e: s.n ? [s.q1, s.q3] : null };
    default: return { c: s.mean, e: null };
  }
}

/** hatching and dots for bars that must read in black and white */
export function FillPatternDef({ id, kind, ink, bg }: { id: string; kind: FillPattern; ink: string; bg: string }) {
  const sw = 1.1;
  const lines: Record<string, ReactNode> = {
    diagonal: <path d="M-1,1 l2,-2 M0,6 l6,-6 M5,7 l2,-2" stroke={ink} strokeWidth={sw} />,
    'diagonal-back': <path d="M-1,5 l2,2 M0,0 l6,6 M5,-1 l2,2" stroke={ink} strokeWidth={sw} />,
    cross: <path d="M-1,1 l2,-2 M0,6 l6,-6 M5,7 l2,-2 M-1,5 l2,2 M0,0 l6,6 M5,-1 l2,2" stroke={ink} strokeWidth={sw * 0.9} />,
    horizontal: <path d="M0,3 h6" stroke={ink} strokeWidth={sw} />,
    vertical: <path d="M3,0 v6" stroke={ink} strokeWidth={sw} />,
    dots: <circle cx={3} cy={3} r={1.1} fill={ink} />
  };
  return <pattern id={id} patternUnits="userSpaceOnUse" width={6} height={6}><rect width={6} height={6} fill={bg} />{lines[kind]}</pattern>;
}

function pointFill(spec: GraphSpec, color: string) {
  switch (spec.pointColor) {
    case 'custom': return spec.pointCustom ?? '#1a1a1a';
    case 'black': return '#1a1a1a';
    case 'white': return '#ffffff';
    case 'match': return color;
    default: return isLight(color) ? '#333333' : darken(color, 0.4);
  }
}

/** Grouped dot plots colour each data set (black points would make the data sets indistinguishable). */
function groupedDotFill(spec: GraphSpec, color: string) {
  return spec.pointColor === 'white' ? '#ffffff' : spec.pointColor === 'darker' ? darken(color, 0.25) : spec.pointColor === 'custom' ? spec.pointCustom ?? color : color;
}

/** Narrow, evenly spread scatter (deterministic, so the graph does not change between renders). */
function columnScatter(n: number, half: number): number[] {
  return Array.from({ length: n }, (_, i) => ((((i * 0.6180339887) % 1) * 2 - 1) * half));
}

/** Tidy scatter: points whose Y values would overlap share a row, and each row is centred on the column
 *  (1 point in the middle, 2 either side of it, 3 left-middle-right …), so the cloud stays symmetric and tidy.
 *  Rows that would be wider than the column are squeezed to fit. */
function swarm(ys: number[], d: number, maxHalf: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const xs = new Array(ys.length).fill(0);
  const gap = d * 1.15; // centre-to-centre distance within a row
  let k = 0;
  while (k < order.length) {
    // a row: every point within one symbol height of the row's first point
    const row = [order[k]];
    while (k + row.length < order.length && order[k + row.length].y - order[k].y < d * 0.95) row.push(order[k + row.length]);
    const n = row.length;
    const step = n > 1 ? Math.min(gap, (2 * maxHalf) / (n - 1)) : 0;
    // fill outwards from the middle so neighbouring Y values sit next to each other symmetrically
    row.forEach((p, j) => { xs[p.i] = (j - (n - 1) / 2) * step; });
    k += n;
  }
  return xs;
}

/** Label for a P value: stars (or another symbol such as #), the P value, or both. */
export function markLabel(p: number | null | undefined, symbol: string, spec: GraphSpec) {
  const st0 = stars(p ?? null);
  const st = st0 === 'ns' ? 'ns' : symbol && symbol !== '*' && symbol !== 'p' ? st0.replace(/\*/g, symbol) : st0;
  const ptxt = p !== null && p !== undefined && p < 0.0001 ? 'p<0.0001' : `p=${formatP(p)}`;
  if (spec.sigStyle === 'p' || symbol === 'p') return ptxt;
  if (spec.sigStyle === 'both') return st === 'ns' ? `ns (${ptxt})` : `${st} ${ptxt}`;
  return st;
}
const isSymbolic = (t: string) => /^[^\sA-Za-z0-9=<>.]+$/.test(t);

const showsPairedMean = (g: GraphSpec) => !!g.pairedMean && g.pairedMean !== 'none';
/** sideways position of each value of a before-after column (0 = on the column) */
function pairedDx(it: { values: number[]; size: number; width: number }, spec: GraphSpec, Y: (v: number) => number): number[] {
  const idx = it.values.map((v, k) => (!spec.yLog || v > 0 ? k : -1)).filter((k) => k >= 0);
  const out = it.values.map(() => 0);
  if (spec.pairedNudge) swarm(idx.map((k) => Y(it.values[k])), it.size, it.width * 0.3).forEach((x, j) => { out[idx[j]] = x; });
  return out;
}

/** Data sets in display order, hidden ones removed. Returns original indices. */
export function visibleOrder(names: string[], spec: GraphSpec): number[] {
  const order = spec.seriesOrder ? [...spec.seriesOrder.filter((n) => names.includes(n)), ...names.filter((n) => !spec.seriesOrder!.includes(n))] : names;
  return order.map((n) => names.indexOf(n)).filter((i) => i >= 0 && !spec.seriesStyle?.[names[i]]?.hidden);
}

function columnModel(sheet: Sheet) {
  const spec = sheet.graph;
  const d = sheet.data;
  // horizontal graphs are drawn as vertical ones and turned: the category axis then runs down the height
  const hz = !!spec.horizontal || spec.type === 'raster';
  const plotW = (hz ? spec.heightCm : spec.widthCm) * PX_PER_CM, plotH = (hz ? spec.widthCm : spec.heightCm) * PX_PER_CM;
  const style = (name: string) => spec.seriesStyle?.[name] ?? {};
  const stack = d.kind === 'grouped' && spec.type === 'bar' && spec.stack && spec.stack !== 'none' ? spec.stack : null;
  const items: Item[] = [];
  let labels: { text: string; x: number; edit?: EditTarget['key'] }[] = [];
  let legend: LegendItem[] = [];
  if (d.kind === 'column' || d.kind === 'nested') {
    const names = d.groups;
    const vis = visibleOrder(names, spec);
    // optional wider gaps between pairs of columns (each gap is 0.6 of a column slot)
    const gapSet = new Set((spec.gapsAfter ?? []).filter((g) => g >= 0 && g < vis.length - 1));
    const band = plotW / Math.max(1, vis.length + gapSet.size * 0.6);
    const slot = (pos: number) => pos + 0.5 + 0.6 * [...gapSet].filter((g) => g < pos).length;
    vis.forEach((gi, pos) => {
      const name = names[gi];
      let values: number[], units: number[] | undefined, unitMeans: Item['unitMeans'], rowIds: number[] | undefined;
      if (d.kind === 'column') {
        const raw = (d as ColumnData).values[gi] ?? [];
        values = []; rowIds = [];
        raw.forEach((v, r) => { if (typeof v === 'number' && Number.isFinite(v)) { values.push(v); rowIds!.push(r); } });
      } else {
        const nd = d as NestedData;
        values = []; units = []; unitMeans = [];
        (nd.values[gi] ?? []).forEach((col, ui) => {
          const v = clean(col);
          v.forEach((x) => { values.push(x); units!.push(ui); });
          if (v.length) unitMeans!.push({ mean: v.reduce((a, b) => a + b, 0) / v.length, unit: ui });
        });
      }
      const st = style(name);
      const pre = d.kind === 'column' ? (d as ColumnData).summary : undefined;
      if (pre) { values = []; rowIds = []; }
      const s0 = pre ? summaryFromMean(((d as ColumnData).values[gi]?.[0] ?? null) as number | null, (pre.err[gi] ?? null) as number | null, pre.error, (pre.n[gi] ?? null) as number | null) : summarize(values);
      items.push({ name, color: groupColor(spec.palette, spec.colorOverrides, name, gi), cx: slot(pos) * band, width: band * spec.barWidth, values, s: s0,
        groupIndex: gi, colIndex: gi, rowIndex: 0, shape: st.shape ?? spec.pointShape, size: st.size ?? spec.pointSize, pointCol: st.pointColor, units, unitMeans, rowIds });
      labels.push({ text: name, x: slot(pos) * band, edit: `group:${gi}` });
    });
  } else {
    const gd = d as GroupedData;
    const vis = visibleOrder(gd.cols, spec);
    const R = gd.rows.length, C = vis.length;
    const outer = plotW / Math.max(1, R);
    const inner = (outer * 0.82) / Math.max(1, C);
    gd.rows.forEach((rname, r) => {
      let below = 0;
      const sums = vis.map((c) => { const pre = gd.summary; return pre ? (gd.values[r]?.[c]?.[0] ?? 0) : summarize(clean(gd.values[r]?.[c] ?? [])).mean; });
      const total = sums.reduce((a, b) => a + (Number.isFinite(b) ? (b as number) : 0), 0);
      vis.forEach((c, pos) => {
        const cname = gd.cols[c];
        const pre = gd.summary;
        const values = pre ? [] : clean(gd.values[r]?.[c] ?? []);
        const st = style(cname);
        let s = pre ? summaryFromMean(gd.values[r]?.[c]?.[0] ?? null, pre.err[r]?.[c] ?? null, pre.error, pre.n?.[r]?.[c] ?? null) : summarize(values);
        if (stack === 'percent' && total) { const k = 100 / total; s = { ...s, mean: s.mean * k, sd: s.sd * k, sem: s.sem * k, ci: s.ci * k, median: s.median * k }; }
        // "points & connecting lines": every data set of a row sits at the row's position, as grouped line graphs usually are
        const aligned = spec.type === 'lines';
        const it: Item = { name: cname, color: groupColor(spec.palette, spec.colorOverrides, cname, c), cx: stack || aligned ? (r + 0.5) * outer : r * outer + outer * 0.09 + (pos + 0.5) * inner,
          width: stack ? outer * Math.min(0.9, spec.barWidth) : aligned ? outer * 0.3 : Math.min(inner * 0.95, inner * (spec.barWidth + 0.25)), values: stack ? [] : values, s, groupIndex: c, colIndex: c, rowIndex: r,
          shape: st.shape ?? spec.pointShape, size: st.size ?? spec.pointSize, pointCol: st.pointColor };
        if (stack) { it.stackBase = below; below += Number.isFinite(s.mean) ? s.mean : 0; }
        items.push(it);
      });
      labels.push({ text: rname, x: (r + 0.5) * outer, edit: `row:${r}` });
    });
    legend = vis.map((c) => { const col = groupColor(spec.palette, spec.colorOverrides, gd.cols[c], c); return { index: c, name: gd.cols[c], color: col, kind: spec.type === 'bar' ? 'rect' : 'point', noLine: true, fill: style(gd.cols[c]).pointColor ?? groupedDotFill(spec, col), shape: style(gd.cols[c]).shape ?? spec.pointShape }; });
  }

  // ---- data range, worked out in "T space" (log10 when the Y axis is logarithmic)
  const T = (v: number) => (spec.yLog ? Math.log10(v) : v);
  const iT = (v: number) => (spec.yLog ? Math.pow(10, v) : v);
  const ok = (v: number) => Number.isFinite(v) && (!spec.yLog || v > 0);
  const type = spec.type;
  const tops: number[] = [];
  let lo = Infinity, hi = -Infinity;
  for (const it of items) {
    const { c, e } = centreAndError(it.s, spec.errorBar);
    const vals = [...it.values];
    if (it.stackBase !== undefined) { vals.push(it.stackBase, it.stackBase + c); }
    else if (type === 'bar' || type === 'meanerr' || type === 'lines') vals.push(c);
    if (e && it.stackBase === undefined && ((type === 'paired' && showsPairedMean(spec)) || type === 'bar' || type === 'dot' || type === 'meanerr' || type === 'lines')) vals.push(spec.errorDirection === 'up' ? c : e[0], e[1]);
    let top = -Infinity;
    for (const v of vals) if (ok(v)) { const t = T(v); lo = Math.min(lo, t); hi = Math.max(hi, t); top = Math.max(top, t); }
    tops.push(top);
  }
  if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
  if (!spec.yLog && (lo >= 0 || type === 'bar')) lo = Math.min(0, lo);
  if (hi === lo) hi = lo + 1;
  const range0 = hi - lo, lo0 = lo;

  // ---- significance. Every analysis of the table can be marked, each with its own symbol:
  // comparisons between columns become brackets, comparisons with a hypothetical value (one-sample tests)
  // become symbols above the columns, and the main analysis can instead be shown as compact letters.
  const brackets: Bracket[] = [];
  const marks: ColMark[] = [];
  // in horizontal graphs a label sits beside its bracket, so stacked brackets need room for the label's width
  const hzLabel = hz ? ((spec.sigStyle === 'both' ? 5.6 : spec.sigStyle === 'p' ? 3.8 : 2.4) * spec.fontSize * (spec.bracket?.font ?? 1) + 10) / plotH * range0 * 1.15 : 0;
  let letters: Record<string, string> | null = null;
  const step = range0 * 0.085 * (spec.bracket?.gap ?? 1);
  const stackStep = Math.max(step, hzLabel * (spec.bracket?.gap ?? 1));
  const layers = stack || spec.type === 'raster' ? [] : allSlots(sheet).filter((l) => l.mark.show && l.result && !l.resultError);
  const mainLayer = layers.find((l) => l.id === MAIN);
  if (mainLayer && spec.sigMode === 'letters' && Array.isArray(mainLayer.result.cld)) {
    letters = Object.fromEntries(mainLayer.result.cld.map((c: { name: string; letters: string }) => [c.name, c.letters]));
    hi += range0 * 0.12;
  }
  // symbols above single columns (one-sample tests), stacked when several analyses mark the same column
  const raised = [...tops];
  for (const l of layers) {
    const res = l.result;
    if (res.special !== 'one_sample') continue;
    const cells = !!res.cells; // grouped table: one test per row group x data set (ri, ci)
    const gc = d.kind === 'grouped' && !cells ? groupedAsColumns(d) : null;
    if (d.kind === 'grouped' && !gc && !cells) continue;
    for (const [ri, row] of ([].concat(res.rows ?? []) as { name: string; p?: number; ri?: number; ci?: number }[]).entries()) {
      if (row.p === undefined || row.p === null) continue;
      if (!spec.showNs && !(starCount(row.p) > 0)) continue;
      items.forEach((it, i) => {
        // grouped tables with one row or one data set: the k-th tested group is the k-th data set or row
        const match = cells ? it.rowIndex === row.ri && it.colIndex === row.ci : gc ? (gc.along === 'cols' ? it.rowIndex === 0 && it.colIndex === ri : it.colIndex === 0 && it.rowIndex === ri) : it.name === row.name;
        if (!match || !Number.isFinite(raised[i])) return;
        const key = `${l.id}:m:${it.name}`;
        const y = raised[i] + step * 0.75 * (spec.bracket?.markGap ?? 1) + (spec.sigShift?.[key] ?? 0) * range0;
        const half = it.width / 2; marks.push({ x: it.cx + Math.max(-1, Math.min(1, spec.sigSide?.[key] ?? 0)) * half, cx: it.cx, half, y, label: markLabel(row.p ?? null, l.mark.symbol, spec), key });
        raised[i] = y + step * 0.45;
        hi = Math.max(hi, raised[i]);
      });
    }
  }
  const list: Bracket[] = [];
  for (const l of layers) {
    const res = l.result;
    if (!Array.isArray(res.comparisons) || (l.id === MAIN && letters)) continue;
    const findItem = (c: Comparison, which: 'a' | 'b') => {
      const idx = which === 'a' ? c.ai : c.bi;
      if (d.kind !== 'grouped') return items.find((it) => it.groupIndex === idx);
      if (res.kind === 'column') { const gc = groupedAsColumns(d); if (!gc) return undefined; return gc.along === 'cols' ? items.find((it) => it.rowIndex === 0 && it.colIndex === idx) : items.find((it) => it.colIndex === 0 && it.rowIndex === idx); }
      if (res.family === 'within_cols') return items.find((it) => it.colIndex === c.wi && it.rowIndex === idx);
      return items.find((it) => it.rowIndex === c.wi && it.colIndex === idx);
    };
    for (const c of res.comparisons as Comparison[]) {
      const p = comparisonP(c);
      if (!c.label && !spec.showNs && !(p !== null && starCount(p) > 0)) continue;
      const A = findItem(c, 'a'), B = findItem(c, 'b');
      if (!A || !B || A === B || spec.sigHide?.includes(pairKey(A, B))) continue;
      const x1 = Math.min(A.cx, B.cx), x2 = Math.max(A.cx, B.cx);
      let base = -Infinity;
      items.forEach((it, i) => { if (it.cx >= x1 - 1 && it.cx <= x2 + 1) base = Math.max(base, raised[i]); });
      list.push({ x1, x2, base: base + step * 1.05 * (spec.bracket?.offset ?? 1), label: c.label ?? markLabel(p, l.mark.symbol, spec), pair: pairKey(A, B), key: `${l.id}:${A.rowIndex ?? ''}.${A.name}~${B.rowIndex ?? ''}.${B.name}` });
    }
  }
  list.sort((a, b) => (a.x2 - a.x1) - (b.x2 - b.x1));
  for (const b of list) {
    let y = b.base;
    let moved = true;
    while (moved) { moved = false; for (const q of brackets) if (q.x1 < b.x2 - 1 && q.x2 > b.x1 + 1 && Math.abs(q.y! - y) < stackStep * 0.99) { y = q.y! + stackStep; moved = true; } }
    // a bracket the user dragged keeps its own height; the others still stack around it
    b.y = y + (spec.sigShift?.[b.key] ?? 0) * range0;
    if (Number.isFinite(y)) brackets.push(b); // no place for it: its groups have nothing that can be drawn (0 or less on a log axis)
    hi = Math.max(hi, b.y + Math.max(step * 0.55, hzLabel * 0.8));
  }
  if (spec.valueLabels !== 'none') hi += range0 * 0.08;
  if (stack === 'percent') { lo = 0; hi = Math.max(hi, 100); }

  const yAxis = withBreak(numAxis(iT(lo), iT(hi), plotH, 0, stack === 'percent' ? { ...yOpts(spec), max: spec.yMax ?? 100, tick: spec.yTick ?? 25 } : yOpts(spec)), spec, plotH);
  const xAxis = { kind: 'cat' as const, labels };
  if (stack) legend = legend.map((l) => ({ ...l, kind: 'rect' }));
  const L = hz ? hframeLayout(spec, yAxis, xAxis, legend, plotW, plotH) : frameLayout(spec, yAxis, xAxis, legend);
  // how high the range of the data is as it is drawn: a dragged bracket is saved as a part of it, and stays where it was let go
  const dragH = Math.abs(yAxis.scale(iT(lo0)) - yAxis.scale(iT(lo0 + range0)));
  return { spec, items, brackets, marks, letters, yAxis, xAxis, legend, L, iT, T, tops, hz, stack, dragH: dragH > 1 && Number.isFinite(dragH) ? dragH : L.plotH };
}

function ColumnGraph({ sheet, selection, onSelect, onEdit, forExport, zoom = 1, onNoteMove }: Props) {
  const M = columnModel(sheet);
  const { spec, items, yAxis, L, hz } = M;
  const plotH = L.plotH;
  // a log axis has no place for zero or less: such ends (e.g. mean − SD) go to the bottom of the axis
  const Y = (v: number) => (spec.yLog && !(v > 0) ? plotH : yAxis.scale(v));
  // horizontal graphs are drawn upright and turned; text and symbols are turned back so they read normally
  const up = (x: number, y: number) => (hz ? `rotate(-90 ${x} ${y})` : undefined);
  const bs = spec.bracket ?? {};
  // drag a bracket or symbol up or down; it is saved as a shift in sigShift (fraction of the plot height). A symbol above one column also goes
  // sideways, as far as the edges of its column (sigSide); near the middle it snaps back to it
  const [sigDrag, setSigDrag] = useState<{ key: string; dy: number; dx: number } | null>(null);
  const sigDragStart = (key: string, mark?: ColMark) => (e: React.PointerEvent) => {
    if (!interactive || !onNoteMove || e.button !== 0) return;
    e.stopPropagation();
    const svg = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!;
    const m = svg.getScreenCTM()!.inverse();
    const p0 = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    let dy = 0, dx = 0;
    const move = (ev: PointerEvent) => {
      const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); dy = hz ? -(p.x - p0.x) : p.y - p0.y;
      if (mark) { const to = Math.max(-mark.half, Math.min(mark.half, mark.x - mark.cx + (hz ? p.y - p0.y : p.x - p0.x))); dx = (Math.abs(to) < 2.5 && !ev.altKey ? 0 : to) - (mark.x - mark.cx); }
      setSigDrag({ key, dy, dx });
    };
    follow(move, (cancelled) => {
      setSigDrag(null);
      // a pull to one side only does not also shift it up by a pixel or two
      if (Math.abs(dx) > 6 && Math.abs(dy) < 3) dy = 0;
      if (!cancelled && (Math.abs(dy) > 1 || Math.abs(dx) > 0.5)) onNoteMove(`__sig:${key}`, Math.round(((spec.sigShift?.[key] ?? 0) - dy / M.dragH) * 1000) / 1000, mark && mark.half ? Math.round((mark.x + dx - mark.cx) / mark.half * 1000) / 1000 : 0);
    });
  };
  const lw = spec.lineWidth;
  const interactive = !forExport && !!onSelect;
  const [d0, d1] = yAxis.domain;
  const baseVal = spec.yLog || spec.barBase === 'axis' ? d0 : Math.max(d0, Math.min(0, d1));
  const baseY = Y(baseVal);
  // when the axis goes below zero, bars start at 0: a line at Y = 0 shows where they begin
  const showZero = !spec.yLog && d0 < 0 && d1 > 0 && (spec.zeroLine ?? (spec.type === 'bar' && spec.barBase !== 'axis'));
  const isSel = (gi: number) => !forExport && selection?.kind === 'group' && selection.index === gi;
  const unitColors = paletteColors(spec.palette === 'greys' ? 'okabe_ito' : spec.palette);

  const els: ReactNode[] = [];
  if (showZero) els.push(<line key="zero" x1={0} x2={L.plotW} y1={Y(0)} y2={Y(0)} stroke={INK} strokeWidth={lw} strokeDasharray={spec.zeroLineStyle === 'dotted' ? `${lw * 1.2} ${lw * 2.4}` : undefined} />);
  const patternDefs = new Map<string, ReactNode>();
  // an axis range chosen by the user can be smaller than the data: what lies outside is cut off at the axis
  const cut = spec.yMin !== null || spec.yMax !== null || spec.yLog;
  const clipId = `cut-${sheet.id}`, over = cut ? (spec.type === 'bar' || spec.type === 'box' || spec.type === 'violin') && !spec.showPoints ? lw / 2 : 4 : 0;
  const clipTo = cut ? `url(#${clipId})` : undefined;
  items.forEach((it, i) => {
    const { s, cx, width: w } = it;
    const parts: ReactNode[] = [], labels: ReactNode[] = [];
    const own = spec.seriesStyle?.[it.name] ?? {};
    // a bar formatted on its own (right-click → Format this bar) overrides its data set
    const bo = spec.barOverrides?.[`${it.groupIndex}:${it.rowIndex}`] ?? {};
    const color = bo.fill ?? it.color;
    const outline = bo.outline ?? spec.fillMode === 'outline';
    let fill = outline ? '#ffffff' : color;
    if (bo.pattern && bo.pattern !== 'none') {
      const pid = `pat-${bo.pattern}-${color.replace('#', '')}-${(bo.border ?? '').replace('#', '')}`;
      if (!patternDefs.has(pid)) patternDefs.set(pid, <FillPatternDef key={pid} id={pid} kind={bo.pattern} ink={outline ? color : bo.border ?? darken(color, 0.45)} bg={outline ? '#ffffff' : color} />);
      fill = `url(#${pid})`;
    }
    const fillOpacity = bo.fillOpacity ?? own.fillOpacity ?? spec.fillOpacity;
    const stroke = bo.border ?? own.borderColor ?? (spec.borderColor === 'match' || outline ? (isLight(color) ? '#333' : darken(color, outline ? 0 : 0.35)) : INK);
    const errInk = bo.errorColor ?? own.errorColor ?? INK;
    if (bo.pointColor || bo.pointShape || bo.pointSize) it = { ...it, pointCol: bo.pointColor ?? it.pointCol, shape: bo.pointShape ?? it.shape, size: bo.pointSize ?? it.size };
    const { c: centre, e } = centreAndError(s, spec.errorBar);
    const errBar = (capW: number, col = errInk, key = 'err') => {
      if (!e) return null;
      const lowV = spec.errorDirection === 'up' ? centre : e[0];
      return (
        <g key={key} stroke={col} strokeWidth={lw} fill="none">
          <line x1={cx} x2={cx} y1={Y(lowV)} y2={Y(e[1])} />
          <line x1={cx - capW / 2} x2={cx + capW / 2} y1={Y(e[1])} y2={Y(e[1])} />
          {spec.errorDirection === 'both' && <line x1={cx - capW / 2} x2={cx + capW / 2} y1={Y(e[0])} y2={Y(e[0])} />}
        </g>
      );
    };
    const usable = it.values.filter((v) => !spec.yLog || v > 0);
    if (s.n > 0) {
      if (spec.type === 'bar' && it.stackBase !== undefined) {
        const y0 = Y(it.stackBase), yt = Y(it.stackBase + (Number.isFinite(centre) ? centre : 0));
        parts.push(<rect key="bar" x={cx - w / 2} y={Math.min(yt, y0)} width={w} height={Math.abs(y0 - yt)} fill={fill} fillOpacity={fillOpacity} stroke={stroke} strokeWidth={lw} />);
      } else if (spec.type === 'bar') {
        const yt = Y(centre);
        parts.push(<rect key="bar" x={cx - w / 2} y={Math.min(yt, baseY)} width={w} height={Math.abs(baseY - yt)} fill={fill} fillOpacity={fillOpacity} stroke={stroke} strokeWidth={lw} />);
        parts.push(errBar(w * 0.4));
      } else if (spec.type === 'raster') {
        parts.push(<g key="raster" stroke={color === '#ffffff' ? INK : color} strokeWidth={Math.max(lw, 1.2)}>{usable.map((v, k) => <line key={k} x1={cx - w / 2} x2={cx + w / 2} y1={Y(v)} y2={Y(v)} />)}</g>);
      } else if (spec.type === 'box') {
        const sorted = [...usable].sort((a, b) => a - b);
        let wlo = s.min, whi = s.max;
        const outliers: number[] = [];
        if (spec.whiskers === 'tukey') {
          const iqr = s.q3 - s.q1;
          wlo = sorted.find((v) => v >= s.q1 - 1.5 * iqr) ?? s.min;
          whi = [...sorted].reverse().find((v) => v <= s.q3 + 1.5 * iqr) ?? s.max;
          outliers.push(...sorted.filter((v) => v < wlo || v > whi));
        }
        parts.push(
          <g key="box" stroke={stroke} strokeWidth={lw}>
            <line x1={cx} x2={cx} y1={Y(whi)} y2={Y(s.q3)} />
            <line x1={cx} x2={cx} y1={Y(s.q1)} y2={Y(wlo)} />
            <line x1={cx - w * 0.2} x2={cx + w * 0.2} y1={Y(whi)} y2={Y(whi)} />
            <line x1={cx - w * 0.2} x2={cx + w * 0.2} y1={Y(wlo)} y2={Y(wlo)} />
            <rect x={cx - w / 2} y={Y(s.q3)} width={w} height={Math.max(0.5, Y(s.q1) - Y(s.q3))} fill={fill} fillOpacity={fillOpacity} />
            <line x1={cx - w / 2} x2={cx + w / 2} y1={Y(s.median)} y2={Y(s.median)} strokeWidth={lw * 1.6} />
          </g>
        );
        if (!spec.showPoints) outliers.forEach((v, k) => parts.push(<Point turn={up(cx, Y(v))} key={`o${k}`} x={cx} y={Y(v)} size={it.size * 0.8} shape={it.shape} fill={it.pointCol ?? pointFill(spec, color)} stroke={INK} />));
      } else if (spec.type === 'violin') {
        const dens = kde(usable);
        if (dens.length) {
          const maxD = Math.max(...dens.map((p) => p.d));
          const half = (p: { d: number }) => (p.d / maxD) * (w / 2);
          const path = 'M' + dens.map((p) => `${cx + half(p)},${Y(p.y)}`).join('L') + 'L' + [...dens].reverse().map((p) => `${cx - half(p)},${Y(p.y)}`).join('L') + 'Z';
          parts.push(<path key="vio" d={path} fill={fill} fillOpacity={fillOpacity} stroke={stroke} strokeWidth={lw} />);
          const widthAt = (v: number) => { let best = dens[0]; for (const p of dens) if (Math.abs(p.y - v) < Math.abs(best.y - v)) best = p; return half(best); };
          parts.push(<line key="med" x1={cx - widthAt(s.median)} x2={cx + widthAt(s.median)} y1={Y(s.median)} y2={Y(s.median)} stroke={INK} strokeWidth={lw * 1.4} strokeDasharray="5 3" />);
          for (const qv of [s.q1, s.q3]) parts.push(<line key={`q${qv}`} x1={cx - widthAt(qv)} x2={cx + widthAt(qv)} y1={Y(qv)} y2={Y(qv)} stroke={INK} strokeWidth={lw * 0.8} strokeDasharray="2 2.5" />);
        }
      }
      const drawPoints = it.stackBase === undefined && spec.type !== 'raster' && spec.type !== 'lines' && (spec.type === 'dot' || spec.type === 'paired' || (spec.showPoints && spec.type !== 'meanerr') || sheet.data.kind === 'nested');
      if (drawPoints) {
        const ys = usable.map((v) => Y(v));
        const maxHalf = spec.type === 'bar' ? w * 0.4 : w * 0.48;
        const xs = spec.type === 'paired' ? pairedDx(it, spec, Y).filter((_, k) => !spec.yLog || it.values[k] > 0) : spec.pointSpread === 'column' ? columnScatter(ys.length, Math.min(maxHalf, w * 0.28)) : swarm(ys, it.size, maxHalf);
        const pc = pointFill(spec, color);
        const dotStyle = spec.type === 'dot' || spec.type === 'paired' || sheet.data.kind === 'nested';
        const rows = sheet.data.kind === 'column' && usable.length === it.values.length ? it.rowIds : undefined;
        parts.push(<g key="pts">{ys.map((py, k) => {
          const unitCol = it.units ? unitColors[it.units[k] % unitColors.length] : null;
          const ov = rows ? spec.pointOverrides?.[`${it.groupIndex}:${rows[k]}`] : undefined;
          const f = ov?.color ?? unitCol ?? it.pointCol ?? (sheet.data.kind === 'grouped' && spec.type === 'dot' ? groupedDotFill(spec, color) : dotStyle ? (spec.pointColor === 'darker' ? color : pc) : pc);
          const st = own.pointBorder ?? (isLight(f) ? '#333' : darken(f, 0.35));
          const px = cx + xs[k];
          const lab = spec.pointLabels === 'row' && rows ? String(rows[k] + 1) : spec.pointLabels === 'custom' ? ov?.label : ov?.label;
          return (
            <g key={k} data-point={rows ? `${it.groupIndex}:${rows[k]}` : undefined} onClick={interactive && rows ? (ev) => {
              // first click picks the data set; a second click on a point of that data set picks the single point
              ev.stopPropagation();
              const inSet = (selection?.kind === 'group' && selection.index === it.groupIndex) || (selection?.kind === 'point' && selection.group === it.groupIndex);
              onSelect?.(inSet || ev.altKey ? { kind: 'point', group: it.groupIndex, row: rows[k] } : { kind: 'group', index: it.groupIndex });
            } : undefined}>
              <Point turn={up(px, py)} x={px} y={py} size={ov?.size ?? it.size} shape={ov?.shape ?? it.shape} fill={f} stroke={st} />
              {lab && <text x={px + it.size * 0.8} y={py} dy="0.34em" fontSize={spec.fontSize * 0.7} fill={INK} transform={up(px, py)}>{lab}</text>}
              {!forExport && rows && selection?.kind === 'point' && selection.group === it.groupIndex && selection.row === rows[k] && <circle cx={px} cy={py} r={it.size * 0.9} fill="none" stroke="#2f7cf6" strokeDasharray="3 2" />}
            </g>
          );
        })}</g>);
      }
      // before-after graphs: the group's mean and error, on the outer side of the first column and to the right of the others
      if (spec.type === 'paired' && showsPairedMean(spec) && Number.isFinite(centre) && (!spec.yLog || centre > 0)) {
        const col = isLight(color) ? INK : color, far = Math.max(it.size * 2, ...pairedDx(it, spec, Y).map((x) => Math.abs(x) + it.size * 1.6));
        const mx = spec.pairedMean === 'on' ? cx : cx + (i === 0 ? -1 : 1) * far;
        const mf = it.pointCol ?? col, r = it.size * 0.85, half = e ? Math.min(Math.abs(Y(centre) - Y(e[1])), Math.abs(Y(centre) - Y(e[0]))) : 0;
        // a short error bar would disappear behind the big symbol: then the symbol is pale and the error bar lies on top of it, a little wider
        const short = !!e && half < r + 2.5, ec = bo.errorColor ?? own.errorColor ?? (spec.pairedMean === 'on' ? INK : short ? darken(col, 0.4) : col), cap = short ? r * 2 + 5 : it.size * 1.1;
        const err = e && <g key="e" stroke={ec} strokeWidth={lw * 1.15} fill="none">
          <line x1={mx} x2={mx} y1={Y(spec.errorDirection === 'up' ? centre : e[0])} y2={Y(e[1])} />
          <line x1={mx - cap / 2} x2={mx + cap / 2} y1={Y(e[1])} y2={Y(e[1])} />
          {spec.errorDirection === 'both' && <line x1={mx - cap / 2} x2={mx + cap / 2} y1={Y(e[0])} y2={Y(e[0])} />}
        </g>;
        parts.push(
          <g key="pmean">
            {!short && err}
            <Point turn={up(mx, Y(centre))} x={mx} y={Y(centre)} size={it.size * 1.7} shape={it.shape} fill={short ? lighten(mf, 0.55) : mf} stroke={spec.pairedMean === 'on' ? INK : own.pointBorder ?? darken(col, 0.35)} />
            {short && err}
          </g>
        );
      }
      if (it.unitMeans) {
        it.unitMeans.forEach((u, k) => parts.push(<Point turn={up(cx + (k - (it.unitMeans!.length - 1) / 2) * Math.min(10, w / (it.unitMeans!.length + 1)), Y(u.mean))} key={`um${k}`} x={cx + (k - (it.unitMeans!.length - 1) / 2) * Math.min(10, w / (it.unitMeans!.length + 1))} y={Y(u.mean)} size={it.size * 1.7} shape="diamond" fill={unitColors[u.unit % unitColors.length]} stroke={INK} />));
      }
      if ((spec.type === 'dot' || spec.type === 'meanerr' || spec.type === 'lines' || (sheet.data.kind === 'nested' && !['bar', 'box', 'violin'].includes(spec.type))) && Number.isFinite(centre)) {
        parts.push(errBar(spec.type === 'lines' ? it.size * 1.5 : w * 0.36, errInk, 'err2'));
        if (spec.type === 'meanerr' || spec.type === 'lines') { const f = it.pointCol ?? color; parts.push(<Point turn={up(cx, Y(centre))} key="mean" x={cx} y={Y(centre)} size={it.size * (spec.type === 'lines' ? 1 : 1.3)} shape={it.shape} fill={f} stroke={own.pointBorder ?? darken(f, 0.4)} />); }
        else { const mw = w * MEAN_LINE; parts.push(<line key="mean" x1={cx - mw / 2} x2={cx + mw / 2} y1={Y(centre)} y2={Y(centre)} stroke={INK} strokeWidth={lw * 1.6} />); }
      }
      if (spec.valueLabels !== 'none') {
        const top = Math.max(0, Number.isFinite(M.tops[i]) ? Y(M.iT(M.tops[i])) : Y(centre));
        const txt = spec.valueLabels === 'n' ? `n=${s.n}` : spec.valueLabels === 'median' ? fmtShort(s.median) : fmtShort(s.mean);
        labels.push(<text key="vl" x={cx} y={top - 6} textAnchor={hz ? 'start' : 'middle'} dominantBaseline={hz ? 'middle' : undefined} fontSize={spec.fontSize * 0.8} fill={INK} transform={up(cx, top - 6)}>{txt}</text>);
      }
      if (M.letters && M.letters[it.name]) {
        const top = Math.max(0, Number.isFinite(M.tops[i]) ? Y(M.iT(M.tops[i])) : Y(centre));
        const ly = top - (spec.valueLabels !== 'none' ? 20 : 7);
        labels.push(<text key="cld" x={cx} y={ly} textAnchor={hz ? 'start' : 'middle'} dominantBaseline={hz ? 'middle' : undefined} fontSize={spec.fontSize * 1.05} fontWeight={700} fill={INK} transform={up(cx, ly)}>{M.letters[it.name]}</text>);
      }
    }
    const gi = it.groupIndex, ri = it.rowIndex;
    const barSel = !forExport && selection?.kind === 'bar' && selection.group === gi && selection.row === ri;
    els.push(
      <g key={i} data-bar={`${gi}:${ri}`} onClick={interactive ? (ev) => {
        // the first click picks the whole data set, a second click on one of its bars picks that bar
        ev.stopPropagation();
        const inSet = (selection?.kind === 'group' && selection.index === gi) || (selection?.kind === 'bar' && selection.group === gi && selection.row !== ri);
        onSelect?.(inSet || ev.altKey ? { kind: 'bar', group: gi, row: ri } : { kind: 'group', index: gi });
      } : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
        {interactive && <rect x={cx - w / 2 - 4} y={0} width={w + 8} height={plotH} fill="transparent" />}
        {cut ? <g clipPath={clipTo}>{parts}</g> : parts}
        {labels}
        {(isSel(gi) || (selection?.kind === 'point' && selection.group === gi)) && <rect x={cx - w / 2 - 5} y={-4} width={w + 10} height={plotH + 8} fill="none" stroke="#2f7cf6" strokeWidth={1.2} strokeDasharray="4 3" rx={3} />}
        {barSel && <rect x={cx - w / 2 - 5} y={-4} width={w + 10} height={plotH + 8} fill="rgba(47,124,246,0.06)" stroke="#2f7cf6" strokeWidth={2} rx={3} />}
      </g>
    );
  });

  // before-after lines: join each row's values across columns
  const pairLines: ReactNode[] = [];
  if (spec.type === 'paired' && sheet.data.kind === 'column') {
    const maxRow = Math.max(0, ...items.map((it) => Math.max(-1, ...(it.rowIds ?? []))));
    const nudge = items.map((it) => pairedDx(it, spec, Y));
    for (let r = 0; r <= maxRow; r++) {
      const pts = items.map((it, j) => { const k = it.rowIds?.indexOf(r) ?? -1; return k >= 0 && (!spec.yLog || it.values[k] > 0) ? `${it.cx + nudge[j][k]},${Y(it.values[k])}` : null; });
      const segs: string[][] = [[]];
      pts.forEach((p) => { if (p) segs[segs.length - 1].push(p); else segs.push([]); });
      segs.filter((sg) => sg.length > 1).forEach((sg, k) => pairLines.push(<path key={`${r}-${k}`} d={'M' + sg.join('L')} fill="none" stroke="#9a9a9a" strokeWidth={lw * 0.8} />));
    }
  }

  // lines joining the means: across columns, or across rows for each data set of a grouped table
  const meanLines: ReactNode[] = [];
  if (spec.connectMeans && !M.stack) {
    const byGroup = new Map<number, Item[]>();
    items.forEach((it) => { const k = sheet.data.kind === 'grouped' ? it.colIndex : -1; byGroup.set(k, [...(byGroup.get(k) ?? []), it]); });
    byGroup.forEach((its, k) => {
      const pts = its.filter((it) => it.s.n > 0).map((it) => { const c = centreAndError(it.s, spec.errorBar).c; return Number.isFinite(c) && (!spec.yLog || c > 0) ? `${it.cx},${Y(c)}` : null; }).filter(Boolean);
      const own = spec.seriesStyle?.[its[0].name]?.lineColor;
      if (pts.length > 1) meanLines.push(<path key={`ml${k}`} d={'M' + pts.join('L')} fill="none" stroke={own ?? (k >= 0 ? (isLight(its[0].color) ? '#555555' : its[0].color) : INK)} strokeWidth={lw * 1.2} />);
    });
  }
  const brk = yAxis.brk;

  return (
    <Frame spec={spec} yAxis={yAxis} xAxis={M.xAxis} legend={M.legend} L={L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      {(patternDefs.size > 0 || cut) && <defs>{cut && <clipPath id={clipId}><rect x={-2000} y={-over} width={L.plotW + 4000} height={plotH + 2 * over} /></clipPath>}{[...patternDefs.values()]}</defs>}
      {cut && pairLines.length > 0 ? <g clipPath={clipTo}>{pairLines}</g> : pairLines}
      {spec.type === 'lines' && (cut ? <g clipPath={clipTo}>{meanLines}</g> : meanLines)}
      {els}
      {spec.type !== 'lines' && (cut && meanLines.length > 0 ? <g clipPath={clipTo}>{meanLines}</g> : meanLines)}
      {brk && (
        <g>
          <rect x={-L.off - 3} y={brk.p0} width={L.plotW + L.off + 6} height={brk.p1 - brk.p0} fill="#ffffff" />
          <path d={`M0,${brk.p0}H${L.plotW}M0,${brk.p1}H${L.plotW}`} stroke="#ffffff" strokeWidth={1} />
        </g>
      )}
      <g onClick={interactive ? (ev) => { ev.stopPropagation(); onSelect?.({ kind: 'sig' }); } : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
        {M.brackets.map((b, i) => {
          const by = Y(M.iT(b.y!)) + (sigDrag?.key === b.key ? sigDrag.dy : 0);
          const tip = bs.tip ?? Math.max(4, spec.fontSize * 0.4);
          const isStars = isSymbolic(b.label);
          const fsz = (isStars ? spec.fontSize * 1.15 : spec.fontSize * 0.85) * (bs.font ?? 1);
          const inset = Math.min(bs.inset ?? 0, Math.max(0, (b.x2 - b.x1) / 2 - 1));
          const x1 = b.x1 + inset, x2 = b.x2 - inset;
          const tx = (b.x1 + b.x2) / 2, ty = by - (bs.labelGap ?? (isStars ? 1 : 4));
          return (
            <g key={i} data-sig={b.pair} stroke={INK} strokeWidth={lw * 0.9 * (bs.width ?? 1)} fill="none" onPointerDown={sigDragStart(b.key)} style={interactive && onNoteMove ? { cursor: 'ns-resize' } : undefined}>
              {interactive && onNoteMove && <path d={`M${x1},${by}H${x2}`} stroke="transparent" strokeWidth={10} />}
              {x2 - x1 > 2 && <path d={`M${x1},${by + tip}V${by}H${x2}V${by + tip}`} />}
              <text x={tx} y={hz ? by - (bs.labelGap ?? 4) : ty} textAnchor={hz ? 'start' : 'middle'} dominantBaseline={hz ? 'middle' : undefined} stroke="none" fill={INK} fontSize={fsz} fontWeight={isStars ? 700 : 400} transform={up(tx, by - 4)}>{b.label}</text>
            </g>
          );
        })}
        {M.marks.map((m, i) => {
          const sym = isSymbolic(m.label);
          const my = Y(M.iT(m.y)) + (sigDrag?.key === m.key ? sigDrag.dy : 0), mx = m.x + (sigDrag?.key === m.key ? sigDrag.dx : 0);
          return <text key={`m${i}`} data-mark={m.key} onPointerDown={sigDragStart(m.key, m)} style={interactive && onNoteMove ? { cursor: 'move' } : undefined} x={mx} y={my} textAnchor={hz ? 'start' : 'middle'} dominantBaseline="middle" fill={INK} fontSize={(sym ? spec.fontSize * 1.1 : spec.fontSize * 0.85) * (bs.font ?? 1)} fontWeight={sym ? 700 : 400} transform={up(mx, my)}>{m.label}</text>;
        })}
      </g>
    </Frame>
  );
}

const fmtShort = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(3))) : '');

export function plotOrigin(raw: Sheet): { left: number; top: number } {
  const sheet = withEffectiveData(raw);
  if (sheet.graph.rPlot?.on && sheet.graph.rPlot.image) return { left: 0, top: 0 };
  if (isExtraColumn(sheet)) { const L = extraModelL(sheet); return { left: L.left, top: L.top }; }
  if (sheet.data.kind === 'grouped' && sheet.graph.type === 'heatmap') { const L = heatmapLayout(sheet); return { left: L.left + L.pad.l, top: L.top + L.pad.t }; }
  if (sheet.data.kind === 'column' || sheet.data.kind === 'grouped' || sheet.data.kind === 'nested') { const L = columnModel(sheet).L; return { left: L.left + L.pad.l, top: L.top + L.pad.t }; }
  return otherPlotOrigin(sheet);
}

/** an R-drawn graph keeps the size it was drawn at (inches × 96 px) */
export function rPlotSize(sheet: Sheet) { const rp = sheet.graph.rPlot!; return { width: rp.width * 96, height: rp.height * 96 }; }

export function graphSize(raw: Sheet) {
  const sheet = withEffectiveData(raw);
  if (sheet.graph.rPlot?.on && sheet.graph.rPlot.image) return rPlotSize(sheet);
  if (isExtraColumn(sheet)) return extraModelL(sheet).size;
  if (sheet.data.kind === 'grouped' && sheet.graph.type === 'heatmap') return heatmapLayout(sheet).size;
  if (sheet.data.kind === 'column' || sheet.data.kind === 'grouped' || sheet.data.kind === 'nested') return columnModel(sheet).L.size;
  return otherGraphSize(sheet);
}

/** Draws whichever graph suits the table type. Excluded values are left out. */
export default function GraphSVG(props: Props) {
  const sheet = withEffectiveData(props.sheet);
  const p = { ...props, sheet };
  const rp = sheet.graph.rPlot;
  if (rp?.on && rp.image) {
    // code mode: the user's R code draws this graph; Tessera shows (and exports) the picture it made
    const { width, height } = rPlotSize(sheet);
    return <svg xmlns="http://www.w3.org/2000/svg" width={width * (props.zoom ?? 1)} height={height * (props.zoom ?? 1)} viewBox={`0 0 ${width} ${height}`}><image href={`data:image/png;base64,${rp.image}`} x={0} y={0} width={width} height={height} /></svg>;
  }
  if (isExtraColumn(sheet)) return <ExtraColumnGraph {...p} />;
  switch (sheet.data.kind) {
    case 'xy': return <XYGraph {...p} />;
    case 'survival': return <SurvivalGraph {...p} />;
    case 'contingency': return <ContingencyGraph {...p} />;
    case 'parts': return <PieGraph {...p} />;
    case 'multivar': return <MultivarGraph {...p} />;
    case 'grouped': if (sheet.graph.type === 'heatmap') return <HeatmapGraph {...p} />; return <ColumnGraph {...p} />;
    default: return <ColumnGraph {...p} />;
  }
}

// ------------------------------------------------------------------------------------------------ geometry for R
/** the line at the mean of a dot plot takes this share of its column */
const MEAN_LINE = 0.7;
/** Dot plots draw no column: what is seen of its width is the line at the mean or median. */
export const hasMeanLine = (sheet: Sheet) => sheet.data.kind !== 'contingency' && !['bar', 'box', 'violin', 'raster', 'meanerr', 'lines', 'paired'].includes(sheet.graph.type);

/** How wide the columns of a graph are drawn, in pixels of the graph, for a given setting of the column width. */
export function columnWidthPx(sheet: Sheet, barWidth: number): number {
  const s = { ...sheet, graph: { ...sheet.graph, barWidth } };
  if (s.data.kind === 'contingency') return contingencyWidth(s);
  return (columnModel(s).items[0]?.width ?? 0) * (hasMeanLine(s) ? MEAN_LINE : 1);
}
/** The setting that draws columns of this width (the nearest one the graph has room for). */
export function columnWidthFrom(sheet: Sheet, px: number): number {
  let lo = 0.02, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (columnWidthPx(sheet, m) < px) lo = m; else hi = m; }
  return +((lo + hi) / 2).toFixed(5);
}

/** The brackets, symbols and letters on a column or grouped graph, with heights in data units and the columns they
 *  belong to (position among the data sets shown, and row), for the short ggplot2 code (src/model/rsimple.ts). */
export function columnMarks(raw: Sheet) {
  const sheet = withEffectiveData(raw), M = columnModel(sheet);
  const order = [...new Set(M.items.map((i) => i.colIndex))];
  const at = (x: number) => { const it = M.items.reduce((a, b) => (Math.abs(b.cx - x) < Math.abs(a.cx - x) ? b : a)); return { pos: order.indexOf(it.colIndex), row: it.rowIndex }; };
  const texts = M.marks.map((m) => ({ at: at(m.x), y: M.iT(m.y), label: m.label }));
  if (M.letters) M.items.forEach((it, i) => { const t = M.letters![it.name]; if (t && Number.isFinite(M.tops[i])) texts.push({ at: at(it.cx), y: M.iT(M.tops[i]), label: t }); });
  return { brackets: M.brackets.map((b) => ({ a: at(b.x1), b: at(b.x2), y: M.iT(b.y!), label: b.label })), texts };
}

/** Everything Tessera draws for a column or grouped graph, in page units (1/96 inch), so R can draw the very same
 *  picture (src/model/rexact.ts). Bar heights and error bars are left to R, which computes them from the data
 *  with the same formulas; the rest (layout, axis, point positions, colours, brackets, legend) comes from here. */
export interface ColumnGeometry {
  supported: boolean; why?: string;
  W: number; H: number; /** room added around the picture for a legend or text that was moved out of it */ padL: number; padT: number; padB: number; left: number; top: number; plotW: number; plotH: number; off: number; tickLen: number; fs: number; lw: number;
  font: string; boldTitles: boolean; axisStyle: 'offset' | 'standard'; axisColor: string;
  domain: [number, number]; log: boolean; ticks: { v: number; label: string }[]; minor: number[];
  xLabels: { x: number; lines: string[] }[]; xAngle: number; xLabelY: number;
  /** extra rows of labels under the axis (e.g. Drug − − + +) */
  xRows: { label: string; y: number; cells: string[] }[];
  title: string; xTitle: string; yTitle: string; titleStyles: GraphSpec['titleStyles'];
  type: string; errorBar: string; errorDirection: 'both' | 'up'; whiskers: string; baseVal: number; zero: { on: boolean; dotted: boolean };
  grid: string; frame: boolean;
  items: { key: string; set: string; row: string; x: number; w: number; fill: string; fillOn: boolean; pattern?: FillPattern; patternInk: string; alpha: number; border: string; err: string;
    pFill: string; pStroke: string; pShape: PointShape; pSize: number; drawPoints: boolean; dx: (number | null)[]; pOver?: (null | { color?: string; shape?: PointShape; size?: number; label?: string })[] }[];
  brackets: { x1: number; x2: number; y: number; label: string; tip: number; size: number; bold: boolean; lw: number; gap: number }[];
  marks: { x: number; y: number; label: string; size: number; bold: boolean }[];
  letters: { x: number; y: number; text: string }[];
  valueLabels: string;
  legend: { x: number; y: number; name: string; kind: 'rect' | 'line' | 'point'; color: string; alpha: number; border: string; shape?: PointShape; fill?: string }[];
  legendBox: { x: number; y: number; w: number; h: number } | null;
  notes: { x: number; y: number; text: string; size: number; bold: boolean; italic: boolean; color: string; anchor: string }[];
}

export function columnGeometry(raw: Sheet): ColumnGeometry {
  const sheet = withEffectiveData(raw);
  const d = sheet.data;
  const spec = sheet.graph;
  const base = { supported: false } as ColumnGeometry;
  if (d.kind !== 'column' && d.kind !== 'grouped') return { ...base, why: 'only Groups and Two factors tables' };
  if (d.kind === 'column' && d.summary) return { ...base, why: 'tables entered as mean and error' };
  if (d.kind === 'grouped' && d.summary) return { ...base, why: 'tables entered as mean and error' };
  if (!['bar', 'dot', 'meanerr', 'box'].includes(spec.type)) return { ...base, why: `${spec.type} graphs` };
  if (spec.horizontal) return { ...base, why: 'horizontal graphs' };
  if (spec.yBreak) return { ...base, why: 'graphs with a broken axis' };
  if (spec.connectMeans) return { ...base, why: 'graphs with connected means' };
  if (isExtraColumn(sheet)) return { ...base, why: 'this kind of graph' };
  const M = columnModel(sheet);
  if (M.stack) return { ...base, why: 'stacked bars' };
  const { items, yAxis, L } = M;
  const lw = spec.lineWidth;
  const Y = yAxis.scale;
  const [d0, d1] = yAxis.domain;
  const baseVal = spec.yLog || spec.barBase === 'axis' ? d0 : Math.max(d0, Math.min(0, d1));
  const showZero = !spec.yLog && d0 < 0 && d1 > 0 && (spec.zeroLine ?? (spec.type === 'bar' && spec.barBase !== 'axis'));
  const rowName = (it: Item) => (d.kind === 'grouped' ? d.rows[it.rowIndex] : '');
  const geomItems = items.map((it0) => {
    let it = it0;
    const own = spec.seriesStyle?.[it.name] ?? {};
    const bo = spec.barOverrides?.[`${it.groupIndex}:${it.rowIndex}`] ?? {};
    const color = bo.fill ?? it.color;
    const outline = bo.outline ?? spec.fillMode === 'outline';
    if (bo.pointColor || bo.pointShape || bo.pointSize) it = { ...it, pointCol: bo.pointColor ?? it.pointCol, shape: bo.pointShape ?? it.shape, size: bo.pointSize ?? it.size };
    const border = bo.border ?? own.borderColor ?? (spec.borderColor === 'match' || outline ? (isLight(color) ? '#333' : darken(color, outline ? 0 : 0.35)) : INK);
    const usable = it.values.filter((v) => !spec.yLog || v > 0);
    const drawPoints = spec.type === 'dot' || (spec.showPoints && spec.type !== 'meanerr');
    const ys = usable.map((v) => Y(v));
    const maxHalf = spec.type === 'bar' ? it.width * 0.4 : it.width * 0.48;
    const xs = spec.pointSpread === 'column' ? columnScatter(ys.length, Math.min(maxHalf, it.width * 0.28)) : swarm(ys, it.size, maxHalf);
    let k = 0;
    const dx = it.values.map((v) => (!spec.yLog || v > 0 ? xs[k++] : null));
    const pc = pointFill(spec, color);
    const dotStyle = spec.type === 'dot';
    const f = it.pointCol ?? (d.kind === 'grouped' && spec.type === 'dot' ? groupedDotFill(spec, color) : dotStyle ? (spec.pointColor === 'darker' ? color : pc) : pc);
    const rows = d.kind === 'column' && usable.length === it.values.length ? it.rowIds : undefined;
    const pOver = rows ? rows.map((r) => { const o = spec.pointOverrides?.[`${it.groupIndex}:${r}`] ?? null; return spec.pointLabels === 'row' ? { ...o, label: String(r + 1) } : o; }) : undefined;
    return {
      key: d.kind === 'grouped' ? `${it.name}\u0001${rowName(it)}` : it.name, set: it.name, row: rowName(it), x: it.cx, w: it.width,
      fill: outline ? '#ffffff' : color, fillOn: !outline, pattern: bo.pattern && bo.pattern !== 'none' ? bo.pattern : undefined, patternInk: outline ? color : bo.border ?? darken(color, 0.45),
      alpha: bo.fillOpacity ?? own.fillOpacity ?? spec.fillOpacity, border, err: bo.errorColor ?? own.errorColor ?? INK,
      pFill: f, pStroke: own.pointBorder ?? (isLight(f) ? '#333333' : darken(f, 0.35)), pShape: it.shape, pSize: it.size, drawPoints, dx,
      pOver: pOver && pOver.some(Boolean) ? pOver : undefined
    };
  });
  const bs = spec.bracket ?? {};
  const isSym = (t: string) => /^[^\sA-Za-z0-9=<>.]+$/.test(t);
  const brackets = M.brackets.map((b) => { const sym = isSym(b.label); const inset = Math.min(bs.inset ?? 0, Math.max(0, (b.x2 - b.x1) / 2 - 1));
    return { x1: b.x1 + inset, x2: b.x2 - inset, y: Y(M.iT(b.y!)), label: b.label, tip: bs.tip ?? Math.max(4, spec.fontSize * 0.4), size: (sym ? spec.fontSize * 1.15 : spec.fontSize * 0.85) * (bs.font ?? 1), bold: sym, lw: lw * 0.9 * (bs.width ?? 1), gap: bs.labelGap ?? (sym ? 1 : 4) }; });
  const marks = M.marks.map((m) => { const sym = isSym(m.label); return { x: m.x, y: Y(M.iT(m.y)), label: m.label, size: (sym ? spec.fontSize * 1.1 : spec.fontSize * 0.85) * (bs.font ?? 1), bold: sym }; });
  const letters = M.letters ? items.map((it, i) => { const t = M.letters![it.name]; if (!t) return null; const { c } = centreAndError(it.s, spec.errorBar); const top = Number.isFinite(M.tops[i]) ? Y(M.iT(M.tops[i])) : Y(c); return { x: it.cx, y: top - (spec.valueLabels !== 'none' ? 20 : 7), text: t }; }).filter((x): x is { x: number; y: number; text: string } => !!x) : [];
  // legend, as Frame draws it
  const fs = L.fs;
  const legend: ColumnGeometry['legend'] = [];
  let legendBox: ColumnGeometry['legendBox'] = null;
  if (spec.showLegend && M.legend.length) {
    const pos = spec.legendPos;
    const bx = pos ? pos.x * L.plotW : L.plotW + L.right - L.legendW + 8;
    const by = pos ? pos.y * L.plotH : 4;
    const tw = (s: string) => s.length * fs * 0.56;
    const w = 34 + Math.max(...M.legend.map((l) => tw(l.name))), h = M.legend.length * fs * 1.6;
    const moved = M.legend.some((l) => spec.legendItems?.[l.name]);
    if (spec.legendBox && !moved) legendBox = { x: L.left + L.pad.l + bx - 6, y: L.top + L.pad.t + by - fs * 0.9, w: w + 6, h: h + fs * 0.3 };
    M.legend.forEach((l, i) => {
      const o = spec.legendItems?.[l.name]; const ox = o ? o.x * L.plotW : 0, oy = o ? o.y * L.plotH : 0;
      legend.push({ x: L.left + L.pad.l + bx + ox, y: L.top + L.pad.t + by + oy + i * fs * 1.6, name: l.name, kind: l.kind, color: l.color, alpha: spec.seriesStyle?.[l.name]?.fillOpacity ?? spec.fillOpacity,
        border: spec.seriesStyle?.[l.name]?.borderColor ?? (spec.borderColor === 'match' ? darken(l.color, 0.35) : INK), shape: l.shape, fill: l.fill });
    });
  }
  const xLabelY = L.plotH + L.off + L.tickLen + 4;
  return {
    supported: true, W: L.size.width, H: L.size.height, left: L.left + L.pad.l, top: L.top + L.pad.t, padL: L.pad.l, padT: L.pad.t, padB: L.pad.b, plotW: L.plotW, plotH: L.plotH, off: L.off, tickLen: L.tickLen, fs, lw,
    font: spec.fontFamily, boldTitles: spec.boldTitles, axisStyle: spec.axisStyle, axisColor: spec.axisColor || INK,
    domain: [d0, d1], log: yAxis.log, ticks: yAxis.ticks.map((t) => ({ v: t, label: yAxis.fmt(t) })), minor: yAxis.log || spec.yMinor ? yAxis.minor : [],
    xLabels: M.xAxis.labels.map((l, i) => ({ x: l.x, lines: L.xLines[i] ?? [l.text] })), xAngle: L.xAngle, xLabelY,
    xRows: (spec.xRows ?? []).map((row, k) => ({ label: row.label, y: xLabelY + L.xLabH + k * fs * 1.35, cells: M.xAxis.labels.map((l) => row.values[l.text] ?? '') })),
    title: spec.title, xTitle: spec.xTitle, yTitle: spec.yTitle, titleStyles: spec.titleStyles,
    type: spec.type, errorBar: spec.errorBar, errorDirection: spec.errorDirection, whiskers: spec.whiskers, baseVal, zero: { on: showZero, dotted: spec.zeroLineStyle === 'dotted' },
    grid: spec.grid, frame: spec.frame, items: geomItems, brackets, marks, letters, valueLabels: spec.valueLabels, legend, legendBox,
    notes: (spec.notes ?? []).map((n) => ({ x: n.x * L.base.width + L.pad.l, y: n.y * L.base.height + L.pad.t, text: n.text, size: spec.fontSize * (n.size ?? 1), bold: !!n.bold, italic: !!n.italic, color: n.color ?? INK, anchor: n.anchor ?? 'middle' }))
  };
}
