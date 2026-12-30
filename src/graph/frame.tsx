// Shared axes, titles and legend for XY, survival and contingency graphs.
import { memo, useState, type ReactNode, type SVGProps } from 'react';
import { follow } from '../drag';
import { scaleLinear, scaleLog } from 'd3-scale';
import type { GraphSpec, PointShape, Selection } from '../types';
import { darken, isLight as isLightHex } from '../palettes';

export const PX_PER_CM = 37.795;

/** SVG text attributes for a title with its own style (titleStyles), falling back to the graph's */
export function titleAttrs(spec: GraphSpec, which: 'x' | 'y' | 'title', base: number, weight: number) {
  const t = spec.titleStyles?.[which];
  if (!t) return { fontWeight: weight, fontSize: which === 'title' ? base * 1.3 : undefined };
  return { fontFamily: t.family ? `${t.family}, ${spec.fontFamily}` : undefined, fontWeight: t.bold === undefined ? weight : t.bold ? 700 : 400, fontStyle: t.italic ? 'italic' : undefined, fontSize: (which === 'title' ? base * 1.3 : base) * (t.scale ?? 1) };
}

/** Where the typing field goes for a text on the graph: over the text itself, also when it is turned on its side. */
export function editAt(el: Element, key: EditTarget['key'], value: string): EditTarget {
  const r = el.getBoundingClientRect(), w = Math.max(140, r.width + 40);
  return { key, value, w, x: Math.max(18, Math.min(r.left, window.innerWidth - w - 8)), y: r.height > r.width * 1.5 ? r.top + r.height / 2 - 12 : Math.min(r.top, window.innerHeight - 44) };
}
let downAt = { x: 0, y: 0 };
type TextProps = SVGProps<SVGTextElement>;
/** A text of the graph that opens for typing with one click. The place to click is a little larger than the text, and lights up. */
export function EditText({ k, fs: base, value, lines, onEdit, onPick, children, ...t }: { k: EditTarget['key']; /** size of the text around it, used when the text has none of its own */ fs: number; value: string; lines?: string[]; onEdit?: (t: EditTarget) => void; onPick?: () => void } & Omit<TextProps, 'onClick'>) {
  const text = <text {...t}>{children ?? value}</text>;
  if (!onEdit) return text;
  const fs = Number(t.fontSize ?? base), all = lines ?? [value], w = Math.max(fs, ...all.map((l) => textW(l, fs))) * (Number(t.fontWeight) >= 600 ? 1.08 : 1) + 10, h = fs * 1.2 * all.length + 3;
  const x = Number(t.x ?? 0) - (t.textAnchor === 'end' ? w - 5 : t.textAnchor === 'middle' ? w / 2 : 5), y = Number(t.y ?? 0) + (parseFloat(String(t.dy ?? 0)) || 0) * fs - fs * 0.92; // ends where the letters begin, so the tick above a name stays the axis's
  return (
    <g className="g-text" data-edit={k} onPointerDown={(e) => { downAt = { x: e.clientX, y: e.clientY }; }}
      onClick={(e) => { e.stopPropagation(); if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return; onPick?.(); onEdit(editAt(e.currentTarget.querySelector('text')!, k, value)); }}>
      <rect className="g-hit" transform={t.transform} x={x} y={y} width={w} height={h} rx={3} fill="transparent" />{text}
    </g>
  );
}

export const INK = '#111111';
const textW = (s: string, fs: number) => s.length * fs * 0.56;

export interface EditTarget { key: 'title' | 'xTitle' | 'yTitle' | 'y2Title' | `group:${number}` | `row:${number}` | `note:${string}`; x: number; y: number; w: number; value: string }

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
export const pow10Label = (e: number) => '10' + String(e).split('').map((c) => SUP[c] ?? c).join('');

export interface NumAxis {
  kind: 'num';
  log: boolean;
  scale: (v: number) => number;
  ticks: number[];
  minor: number[];
  fmt: (v: number) => string;
  domain: [number, number];
  /** axis break: the pixel band (in range units) that is cut out */
  brk?: { p0: number; p1: number };
}
export interface CatAxis { kind: 'cat'; labels: { text: string; x: number; edit?: EditTarget['key'] }[] }
export type XAxis = NumAxis | CatAxis;

/** Builds a numeric axis (linear or log10) over [lo, hi] mapped to [r0, r1]. */
export interface AxisOpts { log?: boolean; min?: number | null; max?: number | null; tick?: number | null; zero?: boolean; prefix?: string; suffix?: string; decimals?: number | null; minor?: boolean }

/** Y-axis options taken from a graph's settings. */
export const yOpts = (g: GraphSpec, extra: Partial<AxisOpts> = {}): AxisOpts => ({ log: g.yLog, min: g.yMin, max: g.yMax, tick: g.yTick, zero: true, prefix: g.yPrefix, suffix: g.ySuffix, decimals: g.yDecimals, minor: g.yMinor, ...extra });

export function numAxis(lo: number, hi: number, r0: number, r1: number, opts: AxisOpts): NumAxis {
  const a = numAxisRaw(lo, hi, r0, r1, opts);
  const base = a.fmt;
  const fmt = (v: number) => `${opts.prefix ?? ''}${opts.decimals !== null && opts.decimals !== undefined && !a.log ? v.toFixed(opts.decimals) : base(v)}${opts.suffix ?? ''}`;
  let minor = a.minor;
  if (!a.log && opts.minor && a.ticks.length > 1) {
    const step = a.ticks[1] - a.ticks[0];
    minor = [];
    for (let t = a.ticks[0] - step; t <= a.domain[1]; t += step) for (let k = 1; k < 5; k++) { const v = t + (step * k) / 5; if (v > a.domain[0] && v < a.domain[1]) minor.push(v); }
  }
  return { ...a, fmt, minor };
}

function numAxisRaw(lo: number, hi: number, r0: number, r1: number, opts: AxisOpts): NumAxis {
  if (opts.log) {
    const lo2 = Math.max(lo, 1e-300);
    let d0 = opts.min && opts.min > 0 ? opts.min : Math.pow(10, Math.floor(Math.log10(lo2)));
    let d1 = opts.max && opts.max > 0 ? opts.max : Math.pow(10, Math.ceil(Math.log10(Math.max(hi, lo2 * 10))));
    if (d1 <= d0) d1 = d0 * 10;
    const s = scaleLog().domain([d0, d1]).range([r0, r1]);
    const ticks: number[] = []; const minor: number[] = [];
    for (let e = Math.ceil(Math.log10(d0) - 1e-9); e <= Math.floor(Math.log10(d1) + 1e-9); e++) {
      ticks.push(Math.pow(10, e));
      for (let m = 2; m <= 9; m++) { const v = m * Math.pow(10, e); if (v > d0 && v < d1) minor.push(v); }
    }
    d0 = s.domain()[0]; d1 = s.domain()[1];
    if (ticks.length < 2) {
      // less than two powers of ten on the axis: 1, 2, 5 steps with plain numbers
      const small: number[] = [];
      for (let e = Math.floor(Math.log10(d0)); e <= Math.ceil(Math.log10(d1)); e++) for (const m of [1, 2, 5]) { const v = Number((m * Math.pow(10, e)).toPrecision(6)); if (v >= d0 * (1 - 1e-9) && v <= d1 * (1 + 1e-9)) small.push(v); }
      const at = small.length > 1 ? small : [d0, d1];
      return { kind: 'num', log: true, scale: (v) => s(v), ticks: at, minor: minor.filter((v) => !at.some((t) => Math.abs(t - v) < v * 1e-6)), fmt: (v) => String(Number(v.toPrecision(3))), domain: [d0, d1] };
    }
    return { kind: 'num', log: true, scale: (v) => s(v), ticks, minor, fmt: (v) => pow10Label(Math.round(Math.log10(v))), domain: [d0, d1] };
  }
  let a = lo, b = hi;
  if (opts.zero && a >= 0) a = 0;
  if (a === b) { a -= 1; b += 1; }
  // typed the wrong way round: swap; a single limit beyond the data: leave room on its other side
  let mn = opts.min ?? null, mx = opts.max ?? null;
  const room = b - a || 1;
  if (mn !== null && mx !== null) { if (mn > mx) [mn, mx] = [mx, mn]; if (mn === mx) mx = mn + room; }
  else if (mn !== null && mn >= b) mx = mn + room;
  else if (mx !== null && mx <= a) mn = mx - room;
  const s = scaleLinear().domain([mn ?? a, mx ?? b]).range([r0, r1]);
  if (mn === null || mx === null) {
    s.nice(6);
    const [n0, n1] = s.domain();
    s.domain([mn ?? n0, mx ?? n1]);
  }
  const [d0, d1] = s.domain() as [number, number];
  let ticks: number[];
  let fmt: (v: number) => string;
  if (opts.tick && opts.tick > 0 && (d1 - d0) / opts.tick < 200) {
    ticks = [];
    // counted in whole steps, so −0.6 + 3 × 0.2 is exactly 0 and not −5.6e-17
    const k0 = Math.ceil(d0 / opts.tick - 1e-9), step = opts.tick;
    for (let k = k0; k * step <= d1 + 1e-9 * Math.max(1, Math.abs(d1)); k++) { const t = k * step; ticks.push(Math.abs(t) < step * 1e-9 ? 0 : Number(t.toPrecision(12))); }
    // every label gets the decimals of the step (0.0, 0.2, 0.4), as graphs usually show them
    const dec = (x: number) => { const t = String(Number(x.toPrecision(10))); const i = t.indexOf('.'); return t.includes('e') ? -1 : i < 0 ? 0 : t.length - i - 1; };
    const dp = dec(step);
    fmt = (v) => (dp >= 0 && dp <= 6 ? (Math.abs(v) < step * 1e-9 ? 0 : v).toFixed(dp) : String(Number(v.toPrecision(10))));
  } else { ticks = s.ticks(6); fmt = s.tickFormat(6); }
  return { kind: 'num', log: false, scale: (v) => s(v), ticks, minor: [], fmt, domain: [d0, d1] };
}

/** Split a label into at most two lines at a space, as evenly as possible. */
function wrap2(t: string, fs: number, max: number): string[] {
  const words = t.split(/\s+/);
  if (words.length < 2) return [t];
  let best: string[] = [t], bestW = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const w = Math.max(textW(a, fs), textW(b, fs));
    if (w < bestW) { bestW = w; best = [a, b]; }
  }
  return bestW <= max || bestW < textW(t, fs) ? best : [t];
}

export interface LegendItem { /** which data set of the table (not the place in the legend: sets can be reordered or hidden) */ index?: number; name: string; color: string; kind: 'rect' | 'line' | 'point'; shape?: PointShape; noLine?: boolean; fill?: string; stroke?: string }

/** Cuts the values between spec.yBreak.from and .to out of a vertical value axis. */
export function withBreak(a: NumAxis, spec: GraphSpec, plotH: number): NumAxis {
  const b = spec.yBreak;
  if (!b || a.log || !(b.to > b.from)) return a;
  const [d0, d1] = a.domain;
  if (!(b.from > d0 && b.to < d1)) return a;
  const gap = Math.max(10, spec.fontSize * (spec.horizontal ? 2.2 : 1.15)); // room for the numbers on both sides
  const lowLen = b.from - d0, upLen = d1 - b.to;
  const usable = plotH - gap;
  const lowPx = Math.max(12, Math.min(usable - 12, usable * 0.35 + usable * 0.3 * (lowLen / (lowLen + upLen))));
  const scale = (v: number) => {
    if (v <= b.from) return plotH - ((v - d0) / lowLen) * lowPx;
    if (v >= b.to) return plotH - lowPx - gap - ((v - b.to) / upLen) * (usable - lowPx);
    return plotH - lowPx - ((v - b.from) / (b.to - b.from)) * gap;
  };
  const lo = numAxisRaw(d0, b.from, plotH, plotH - lowPx, { zero: false, min: d0, max: b.from });
  const up = numAxisRaw(b.to, d1, plotH - lowPx - gap, 0, { zero: false, min: b.to, max: d1 });
  const fmt = (v: number) => `${spec.yPrefix ?? ''}${spec.yDecimals !== null && spec.yDecimals !== undefined ? v.toFixed(spec.yDecimals) : String(Number(v.toPrecision(6)))}${spec.ySuffix ?? ''}`;
  // on a sideways graph the numbers stand next to each other: leave out every second one where they would touch
  const thin = (t: number[]): number[] => (spec.horizontal && t.length > 2 && Math.abs(scale(t[1]) - scale(t[0])) < Math.max(...t.map((v) => textW(fmt(v), spec.fontSize))) + 5 ? thin(t.filter((_, i) => i % 2 === 0)) : t);
  const ticks = [...thin(lo.ticks.filter((t) => t >= d0 && t <= b.from)), ...thin(up.ticks.filter((t) => t >= b.to && t <= d1))];
  return { ...a, scale, ticks, fmt, minor: [], brk: { p0: plotH - lowPx - gap, p1: plotH - lowPx } };
}

/** Room kept right of the plot for the legend: its width when it sits there, or only what sticks out when it was dragged. */
function legendSpace(spec: GraphSpec, legend: LegendItem[], fs: number, plotW: number) {
  if (!spec.showLegend || !legend.length) return 0;
  const w = 34 + Math.max(...legend.map((l) => textW(l.name, fs))) + 12;
  if (!spec.legendPos) return w;
  return Math.max(0, spec.legendPos.x * plotW + w - plotW);
}

/** How far a legend or a text that was moved sticks out of the picture. The picture grows by that much on each side, so
 *  nothing is cut off on screen or in an export; everything else keeps its place around the plot. */
export interface Pad { l: number; t: number; r: number; b: number }
function withRoom<T extends { left: number; top: number; right: number; legendW: number; fs: number; size: { width: number; height: number } }>(spec: GraphSpec, legend: LegendItem[], L: T, w: number, h: number, names: { text: string; x: number }[] = []): T & { base: { width: number; height: number }; pad: Pad } {
  const { width: W, height: H } = L.size, fs = L.fs, boxes: Box[] = [];
  if (spec.showLegend && legend.length) {
    const pos = spec.legendPos, bx = L.left + (pos ? pos.x * w : w + L.right - L.legendW + 8), by = L.top + (pos ? pos.y * h : 4);
    legend.forEach((l, i) => {
      const o = spec.legendItems?.[l.name], x = bx + (o ? o.x * w : 0), y = by + (o ? o.y * h : 0) + i * fs * 1.6;
      boxes.push([x - (spec.legendBox ? 7 : 1), y - fs * (spec.legendBox ? 0.95 : 0.7), x + fs * 2.1 + textW(l.name, fs), y + fs * 0.8]);
    });
  }
  // titles and slanted names that are longer than the graph (the width of a text is an estimate, so a little over is let go)
  const long = (t: string, which: 'x' | 'y' | 'title') => Math.max(0, textW(t, titleAttrs(spec, which, fs, 700).fontSize ?? fs) * 0.93 / 2), hz = (L as { hz?: boolean }).hz, ang = (L as { xAngle?: number }).xAngle ?? 0;
  const across = (c: number, half: number, y: number) => { if (half * 2 > W * 0.6) boxes.push([c - half, y, c + half, y]); }, upright = (c: number, half: number, x: number) => { if (half * 2 > H * 0.6) boxes.push([x, c - half, x, c + half]); };
  if (spec.title) across(L.left + w / 2, long(spec.title, 'title'), fs);
  if (spec.xTitle) (hz ? upright(L.top + h / 2, long(spec.xTitle, 'x'), fs) : across(L.left + w / 2, long(spec.xTitle, 'x'), H - fs));
  if (spec.yTitle) (hz ? across(L.left + w / 2, long(spec.yTitle, 'y'), H - fs) : upright(L.top + h / 2, long(spec.yTitle, 'y'), fs));
  if (!hz && ang > 0 && ang < 90) for (const n of names) { const l = L.left + n.x - textW(n.text, fs) * 0.93 * Math.cos((ang * Math.PI) / 180); if (l < 0) boxes.push([l, fs, L.left, fs]); }
  return { ...L, base: L.size, ...roomFor(spec, W, H, boxes) };
}
type Box = [x0: number, y0: number, x1: number, y1: number];
/** The room that the texts placed on a picture of W by H (and other boxes) need outside it, and the size with that room. */
export function roomFor(spec: GraphSpec, W: number, H: number, boxes: Box[] = []): { pad: Pad; size: { width: number; height: number } } {
  const all = [...boxes];
  for (const n of spec.notes ?? []) {
    const s = spec.fontSize * (n.size ?? 1), tw = textW(n.text.replace(/[\\^_]/g, ''), s) * (n.bold ? 1.06 : 1), x = n.x * W - (n.anchor === 'end' ? tw : n.anchor === 'start' ? 0 : tw / 2);
    all.push([x, n.y * H - s * 0.8, x + tw, n.y * H + s * 0.28]);
  }
  // less than a pixel is only the rounding of the size or an estimated width of text
  const out = (v: number) => (v > 1 ? Math.ceil(v + 4) : 0);
  const pad = { l: 0, t: 0, r: 0, b: 0 };
  for (const [x0, y0, x1, y1] of all) { pad.l = Math.max(pad.l, out(-x0)); pad.t = Math.max(pad.t, out(-y0)); pad.r = Math.max(pad.r, out(x1 - W)); pad.b = Math.max(pad.b, out(y1 - H)); }
  return { pad, size: { width: W + pad.l + pad.r, height: H + pad.t + pad.b } };
}
/** Moves the drawing by the room added at the left and the top. */
export function Shift({ pad, children }: { pad: Pad; children: ReactNode }) {
  return pad.l || pad.t ? <g transform={`translate(${pad.l},${pad.t})`}>{children}</g> : <>{children}</>;
}

/** Width taken by a second (right-hand) Y axis. */
function y2Width(spec: GraphSpec, y2: NumAxis | undefined, fs: number, off: number) {
  if (!y2) return 0;
  return off + 6 + 5 + Math.max(fs, ...y2.ticks.map((t) => textW(y2.fmt(t), fs))) + (spec.y2Title ? fs * 1.35 + 8 : 0) + 6;
}

/** Layout of a horizontal column graph: categories down the left, values along the bottom.
 *  plotW/plotH keep their vertical meaning (category length / value length) because the data are drawn upright and turned. */
export function hframeLayout(spec: GraphSpec, yAxis: NumAxis, xAxis: XAxis, legend: LegendItem[], catLen: number, valLen: number) {
  const fs = spec.fontSize;
  const off = spec.axisStyle === 'offset' ? Math.max(6, fs * 0.6) : 0;
  const tickLen = 6;
  const cats = xAxis.kind === 'cat' ? xAxis.labels.map((l) => l.text) : [];
  const catW = Math.max(fs, ...cats.map((t) => textW(t, fs)));
  const left = off + tickLen + 5 + catW + (spec.xTitle ? fs * 1.35 + 8 : 0) + 6;
  const bottom = off + tickLen + 5 + fs * 1.25 + (spec.yTitle ? fs * 1.6 + 6 : 0) + 6;
  const top = (spec.title ? fs * 1.3 * 1.5 + 6 : 0) + fs * 0.6;
  const legendW = legendSpace(spec, legend, fs, valLen);
  const lastTick = yAxis.ticks.length ? textW(yAxis.fmt(yAxis.ticks[yAxis.ticks.length - 1]), fs) / 2 : 0;
  const right = Math.max(16, lastTick + 4) + legendW;
  return withRoom(spec, legend, { fs, plotW: catLen, plotH: valLen, off, tickLen, left, top, bottom, right, legendW, xAngle: 0, xLines: cats.map((t) => [t]), xLabH: fs * 1.25, hz: true,
    size: { width: Math.ceil(left + valLen + right), height: Math.ceil(top + catLen + bottom) } }, valLen, catLen);
}

export function frameLayout(spec: GraphSpec, yAxis: NumAxis, xAxis: XAxis, legend: LegendItem[], yAxis2?: NumAxis) {
  const fs = spec.fontSize;
  const plotW = spec.widthCm * PX_PER_CM;
  const plotH = spec.heightCm * PX_PER_CM;
  const off = spec.axisStyle === 'offset' ? Math.max(6, fs * 0.6) : 0;
  const tickLen = 6;
  const yLabW = Math.max(fs, ...yAxis.ticks.map((t) => textW(yAxis.fmt(t), fs)));
  const left = off + tickLen + 5 + yLabW + (spec.yTitle ? fs * 1.35 + 8 : 0) + 6;
  const xTexts = xAxis.kind === 'cat' ? xAxis.labels.map((l) => l.text) : xAxis.ticks.map(xAxis.fmt);
  // category labels that would run into each other are wrapped onto two lines, or slanted if they still do not fit
  let xAngle: number = spec.xLabelAngle;
  let xLines: string[][] = xTexts.map((t) => [t]);
  if (xAxis.kind === 'cat' && xAngle === 0 && xAxis.labels.length > 1) {
    const gap = Math.min(...xAxis.labels.slice(1).map((l, i) => Math.abs(l.x - xAxis.labels[i].x)));
    const fits = (lines: string[][]) => lines.every((ls) => ls.every((t) => textW(t, fs) <= gap * 0.96));
    if (!fits(xLines)) {
      const wrapped = xTexts.map((t) => wrap2(t, fs, gap * 0.96));
      if (fits(wrapped)) xLines = wrapped; else xAngle = 45;
    }
  }
  const lineCount = Math.max(1, ...xLines.map((l) => l.length));
  const maxX = Math.max(1, ...xTexts.map((t) => textW(t, fs)));
  const xLabH = xAngle === 0 ? fs * 1.25 * lineCount : xAngle === 45 ? maxX * 0.72 + fs * 0.8 : maxX + 4;
  const xRowsN = xAxis.kind === 'cat' ? (spec.xRows ?? []).length : 0;
  const bottom = off + tickLen + 5 + xLabH + xRowsN * fs * 1.35 + (spec.xTitle ? fs * 1.6 + 6 : 0) + 6;
  const top = (spec.title ? fs * 1.3 * 1.5 + 6 : 0) + fs * 0.9;
  const legendW = legendSpace(spec, legend, fs, plotW);
  const y2W = y2Width(spec, yAxis2, fs, off);
  const right = Math.max(16, xAngle === 0 ? Math.max(...xLines.map((ls) => Math.max(...ls.map((t) => textW(t, fs))))) / 2 : 0, y2W) + legendW;
  return withRoom(spec, legend, { fs, plotW, plotH, off, tickLen, left, top, bottom, right, legendW, xAngle, xLines, xLabH, hz: false, y2W, size: { width: Math.ceil(left + plotW + right), height: Math.ceil(top + plotH + bottom) } }, plotW, plotH, xAxis.kind === 'cat' ? xAxis.labels : []);
}

/** A data point. Shapes ending in "-open" are hollow (white inside, outlined in the point colour). */
export function Marker({ x, y, size, shape, fill, stroke }: { x: number; y: number; size: number; shape: PointShape; fill: string; stroke: string }) {
  const r = size / 2;
  const open = shape.endsWith('-open');
  const base = open ? shape.slice(0, -5) : shape;
  const f = open ? '#ffffff' : fill;
  const sc = open ? (fill === '#ffffff' ? stroke : fill) : stroke;
  const sw = open ? Math.max(1, size / 7) : 0.8;
  const poly = (pts: [number, number][]) => <path d={`M${pts.map(([a, b]) => `${x + a * r},${y + b * r}`).join('L')}Z`} fill={f} stroke={sc} strokeWidth={sw} strokeLinejoin="round" />;
  switch (base) {
    case 'square': return <rect x={x - r * 0.9} y={y - r * 0.9} width={r * 1.8} height={r * 1.8} fill={f} stroke={sc} strokeWidth={sw} />;
    case 'triangle': return poly([[0, -1.1], [1, 0.75], [-1, 0.75]]);
    case 'triangle-down': return poly([[0, 1.1], [1, -0.75], [-1, -0.75]]);
    case 'diamond': return poly([[0, -1.15], [1, 0], [0, 1.15], [-1, 0]]);
    case 'hexagon': return poly(Array.from({ length: 6 }, (_, k) => [Math.cos((Math.PI / 3) * k + Math.PI / 6) * 1.05, Math.sin((Math.PI / 3) * k + Math.PI / 6) * 1.05] as [number, number]));
    case 'star': return poly(Array.from({ length: 10 }, (_, k) => { const rr = k % 2 ? 0.5 : 1.25; const a = -Math.PI / 2 + (Math.PI / 5) * k; return [Math.cos(a) * rr, Math.sin(a) * rr] as [number, number]; }));
    case 'cross': return <path d={`M${x - r * 0.85},${y - r * 0.85}L${x + r * 0.85},${y + r * 0.85}M${x + r * 0.85},${y - r * 0.85}L${x - r * 0.85},${y + r * 0.85}`} stroke={fill === '#ffffff' ? stroke : fill} strokeWidth={Math.max(1.2, size / 5)} strokeLinecap="round" />;
    case 'plus': return <path d={`M${x - r},${y}L${x + r},${y}M${x},${y - r}L${x},${y + r}`} stroke={fill === '#ffffff' ? stroke : fill} strokeWidth={Math.max(1.2, size / 5)} strokeLinecap="round" />;
    default: return <circle cx={x} cy={y} r={r} fill={f} stroke={sc} strokeWidth={sw} />;
  }
}

/** A point of a graph, kept as it is on the page while it does not change (a graph can have thousands). `turn` keeps it upright in a sideways graph. */
export const Point = memo(function Point({ turn, ...p }: Parameters<typeof Marker>[0] & { turn?: string }) { return turn ? <g transform={turn}><Marker {...p} /></g> : <Marker {...p} />; });

/** Every symbol shape, for pickers. */
export const ALL_SHAPES: PointShape[] = ['circle', 'square', 'triangle', 'diamond', 'triangle-down', 'hexagon', 'star', 'cross', 'plus', 'circle-open', 'square-open', 'triangle-open', 'diamond-open', 'triangle-down-open', 'hexagon-open', 'star-open'];

interface FrameProps {
  spec: GraphSpec;
  yAxis: NumAxis;
  xAxis: XAxis;
  legend: LegendItem[];
  L: ReturnType<typeof frameLayout> | ReturnType<typeof hframeLayout>;
  children: ReactNode;
  yAxis2?: NumAxis;
  selection?: Selection;
  onSelect?: (s: Selection) => void;
  onEdit?: (t: EditTarget) => void;
  forExport?: boolean;
  zoom?: number;
  onNoteMove?: (id: string, x: number, y: number) => void;
}

export function Frame(props: FrameProps) {
  if ((props.L as { hz?: boolean }).hz) return <HFrame {...props} />;
  return <VFrame {...props} />;
}

function VFrame({ spec, yAxis, xAxis, legend, L, children, selection, onSelect, onEdit, forExport, zoom = 1, onNoteMove, yAxis2 }: FrameProps) {
  const { fs, plotW, plotH, off, tickLen } = L;
  const lw = spec.lineWidth;
  const interactive = !forExport && !!onSelect;
  const sel = (s: Selection) => (e: React.MouseEvent) => { e.stopPropagation(); onSelect?.(s); };
  const isSel = (s: Selection) => !forExport && selection && s && selection.kind === s.kind && (s.kind !== 'group' || (selection.kind === 'group' && selection.index === s.index));
  const onText = interactive ? onEdit : undefined;
  const clear = () => onSelect?.(null);
  const titleWeight = spec.boldTitles ? 700 : 400;
  const yAxisX = -off;
  const xAxisY = plotH + off;
  const xLabelY = xAxisY + tickLen + 4;
  const [y0, y1] = yAxis.domain;
  const xLine = xAxis.kind === 'num' ? [xAxis.scale(xAxis.domain[0]), xAxis.scale(xAxis.domain[1])] : [0, plotW];
  let xTicks: { x: number; text: string; edit?: EditTarget['key']; lines?: string[] }[] = xAxis.kind === 'num' ? xAxis.ticks.map((t) => ({ x: xAxis.scale(t), text: xAxis.fmt(t) })) : xAxis.labels.map((l, i) => ({ ...l, lines: L.xLines[i] }));
  // numeric tick labels that would overlap: keep every 2nd (or 3rd…) label
  if (xAxis.kind === 'num' && L.xAngle === 0 && xTicks.length > 2) {
    const gap = Math.abs(xTicks[1].x - xTicks[0].x);
    const widest = Math.max(...xTicks.map((t) => textW(t.text, fs)));
    const every = Math.ceil((widest + fs * 0.6) / Math.max(1, gap));
    if (every > 1) xTicks = xTicks.map((t, i) => (i % every === 0 ? t : { ...t, text: '' }));
  }
  const AX = spec.axisColor || INK;
  const showYMinor = yAxis.log || spec.yMinor;

  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={L.size.width * zoom} height={L.size.height * zoom} viewBox={`0 0 ${L.size.width} ${L.size.height}`}
      fontFamily={spec.fontFamily} fontSize={fs} onClick={interactive ? () => onSelect?.(null) : undefined} style={{ background: '#fff', display: 'block', ...(interactive ? { overflow: 'visible' } : {}) }}>
      <rect x={0} y={0} width={L.size.width} height={L.size.height} fill="#ffffff" />
      <Shift pad={L.pad}>
      {spec.title && (
        <EditText fs={fs} k="title" value={spec.title} onEdit={onText} onPick={() => onSelect?.({ kind: 'title' })} x={L.left + plotW / 2} y={fs * 1.3} textAnchor="middle" {...titleAttrs(spec, 'title', fs, titleWeight)} />
      )}
      <g transform={`translate(${L.left},${L.top})`}>
        {spec.grid !== 'none' && (
          <g stroke="#dedede" strokeWidth={0.8}>
            {yAxis.ticks.map((t) => <line key={`gy${t}`} x1={0} x2={plotW} y1={yAxis.scale(t)} y2={yAxis.scale(t)} />)}
            {spec.grid === 'xy' && xTicks.map((t, i) => <line key={`gx${i}`} x1={t.x} x2={t.x} y1={0} y2={plotH} />)}
          </g>
        )}
        {spec.frame && <rect x={0} y={0} width={plotW} height={plotH} fill="none" stroke={AX} strokeWidth={lw} />}
        <g className={interactive ? 'g-axis' : undefined} data-axis={interactive ? 'yaxis' : undefined} onClick={interactive ? sel({ kind: 'yaxis' }) : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
          {interactive && <rect className="g-hit" x={yAxisX - L.left + fs * 1.6} y={-6} width={L.left - fs * 1.6 + 4} height={plotH + 12} fill={isSel({ kind: 'yaxis' }) ? 'rgba(47,124,246,0.08)' : 'transparent'} />}
          {yAxis.brk
            ? <>
                <line x1={yAxisX} x2={yAxisX} y1={yAxis.scale(y0)} y2={yAxis.brk.p1} stroke={AX} strokeWidth={lw} strokeLinecap="square" />
                <line x1={yAxisX} x2={yAxisX} y1={yAxis.brk.p0} y2={yAxis.scale(y1)} stroke={AX} strokeWidth={lw} strokeLinecap="square" />
                <path d={`M${yAxisX - 5},${yAxis.brk.p1 + 2}l10,-5M${yAxisX - 5},${yAxis.brk.p0 + 3}l10,-5`} stroke={AX} strokeWidth={lw} />
              </>
            : <line x1={yAxisX} x2={yAxisX} y1={yAxis.scale(y0)} y2={yAxis.scale(y1)} stroke={AX} strokeWidth={lw} strokeLinecap="square" />}
          {showYMinor && yAxis.minor.map((t) => <line key={`ym${t}`} x1={yAxisX - tickLen * 0.55} x2={yAxisX} y1={yAxis.scale(t)} y2={yAxis.scale(t)} stroke={AX} strokeWidth={lw * 0.8} />)}
          {yAxis.ticks.map((t) => (
            <g key={t}>
              <line x1={yAxisX - tickLen} x2={yAxisX} y1={yAxis.scale(t)} y2={yAxis.scale(t)} stroke={AX} strokeWidth={lw} />
              <text x={yAxisX - tickLen - 4} y={yAxis.scale(t)} dy="0.34em" textAnchor="end" fill={INK}>{yAxis.fmt(t)}</text>
            </g>
          ))}
        </g>
        {spec.yTitle && (
          <EditText fs={fs} k="yTitle" value={spec.yTitle} onEdit={onText} onPick={clear} transform={`translate(${-(L.left - fs * 0.9)},${plotH / 2}) rotate(-90)`} textAnchor="middle" {...titleAttrs(spec, 'y', fs, titleWeight)} fill={INK} />
        )}
        <g className={interactive ? 'g-axis' : undefined} data-axis={interactive ? 'xaxis' : undefined} onClick={interactive ? sel({ kind: 'xaxis' }) : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
          {interactive && <rect className="g-hit" x={-4} y={xAxisY - 4} width={plotW + 8} height={L.bottom - (spec.xTitle ? fs * 1.6 : 0)} fill={isSel({ kind: 'xaxis' }) ? 'rgba(47,124,246,0.08)' : 'transparent'} />}
          <line x1={spec.axisStyle === 'offset' ? xLine[0] : yAxisX} x2={xLine[1]} y1={xAxisY} y2={xAxisY} stroke={AX} strokeWidth={lw} strokeLinecap="square" />
          {xAxis.kind === 'num' && xAxis.minor.map((t) => <line key={`m${t}`} x1={xAxis.scale(t)} x2={xAxis.scale(t)} y1={xAxisY} y2={xAxisY + tickLen * 0.55} stroke={AX} strokeWidth={lw * 0.8} />)}
          {xTicks.map((l, i) => (
            <g key={i}>
              <line x1={l.x} x2={l.x} y1={xAxisY} y2={xAxisY + tickLen} stroke={AX} strokeWidth={lw} />
              {L.xAngle === 0
                ? <EditText fs={fs} k={l.edit!} value={l.text} lines={l.lines} onEdit={l.edit ? onText : undefined} onPick={clear} x={l.x} y={xLabelY} dy="0.9em" textAnchor="middle" fill={INK}>
                    {l.lines && l.lines.length > 1 ? l.lines.map((ln, k) => <tspan key={k} x={l.x} dy={k === 0 ? '0.9em' : '1.2em'}>{ln}</tspan>) : l.text}
                  </EditText>
                : <EditText fs={fs} k={l.edit!} value={l.text} onEdit={l.edit ? onText : undefined} onPick={clear} transform={`translate(${l.x},${xLabelY + 2}) rotate(-${L.xAngle})`} textAnchor="end" dy="0.6em" fill={INK} />}
            </g>
          ))}
          {xAxis.kind === 'cat' && (spec.xRows ?? []).map((row, k) => {
            const y = xLabelY + L.xLabH + k * fs * 1.35;
            return (
              <g key={`xr${k}`}>
                <text x={-8} y={y} dy="0.9em" textAnchor="end" fill={INK}>{row.label}</text>
                {xAxis.labels.map((l, i) => <text key={i} x={l.x} y={y} dy="0.9em" textAnchor="middle" fill={INK}>{row.values[l.text] ?? ''}</text>)}
              </g>
            );
          })}
        </g>
        {spec.xTitle && (
          <EditText fs={fs} k="xTitle" value={spec.xTitle} onEdit={onText} onPick={clear} x={plotW / 2} y={plotH + L.bottom - fs * 0.6} textAnchor="middle" {...titleAttrs(spec, 'x', fs, titleWeight)} fill={INK} />
        )}
        {yAxis2 && (() => {
          const x2 = plotW + off;
          const [a0, a1] = yAxis2.domain;
          const labW = Math.max(fs, ...yAxis2.ticks.map((t) => textW(yAxis2.fmt(t), fs)));
          return (
            <g onClick={interactive ? sel({ kind: 'yaxis' }) : undefined}>
              <line x1={x2} x2={x2} y1={yAxis2.scale(a0)} y2={yAxis2.scale(a1)} stroke={AX} strokeWidth={lw} strokeLinecap="square" />
              {yAxis2.ticks.map((t) => <g key={t}><line x1={x2} x2={x2 + tickLen} y1={yAxis2.scale(t)} y2={yAxis2.scale(t)} stroke={AX} strokeWidth={lw} />
                <text x={x2 + tickLen + 4} y={yAxis2.scale(t)} dy="0.34em" textAnchor="start" fill={INK}>{yAxis2.fmt(t)}</text></g>)}
              {spec.y2Title && <EditText fs={fs} k="y2Title" value={spec.y2Title} onEdit={onText} onPick={clear} transform={`translate(${x2 + tickLen + 9 + labW + fs * 0.7},${plotH / 2}) rotate(90)`} textAnchor="middle" fontWeight={titleWeight} fill={INK} />}
            </g>
          );
        })()}
        {children}
        {spec.showLegend && legend.length > 0 && <Legend spec={spec} legend={legend} L={L} plotW={plotW} plotH={plotH} interactive={interactive} sel={sel} isSel={(q) => !!isSel(q)} onNoteMove={onNoteMove} />}
      </g>
      <Notes spec={spec} W={L.base.width} H={L.base.height} interactive={interactive} selection={selection} onSelect={onSelect} onEdit={onEdit} onNoteMove={onNoteMove} />
      </Shift>
    </svg>
  );
}

/** Frame of a horizontal graph. Children are drawn in vertical-graph coordinates and turned a quarter. */
function HFrame({ spec, yAxis, xAxis, legend, L, children, selection, onSelect, onEdit, forExport, zoom = 1, onNoteMove }: FrameProps) {
  const { fs, plotW: catLen, plotH: valLen, off, tickLen } = L;
  const lw = spec.lineWidth;
  const interactive = !forExport && !!onSelect;
  const sel = (s: Selection) => (e: React.MouseEvent) => { e.stopPropagation(); onSelect?.(s); };
  const onText = interactive ? onEdit : undefined;
  const clear = () => onSelect?.(null);
  const titleWeight = spec.boldTitles ? 700 : 400;
  const AX = spec.axisColor || INK;
  const vx = (v: number) => valLen - yAxis.scale(v); // value → x
  const [y0, y1] = yAxis.domain;
  const axisY = catLen + off;
  const cats = xAxis.kind === 'cat' ? xAxis.labels : [];
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={L.size.width * zoom} height={L.size.height * zoom} viewBox={`0 0 ${L.size.width} ${L.size.height}`}
      fontFamily={spec.fontFamily} fontSize={fs} onClick={interactive ? () => onSelect?.(null) : undefined} style={{ background: '#fff', display: 'block', ...(interactive ? { overflow: 'visible' } : {}) }}>
      <rect x={0} y={0} width={L.size.width} height={L.size.height} fill="#ffffff" />
      <Shift pad={L.pad}>
      {spec.title && <EditText fs={fs} k="title" value={spec.title} onEdit={onText} onPick={() => onSelect?.({ kind: 'title' })} x={L.left + valLen / 2} y={fs * 1.3} textAnchor="middle" {...titleAttrs(spec, 'title', fs, titleWeight)} />}
      <g transform={`translate(${L.left},${L.top})`}>
        {spec.grid !== 'none' && <g stroke="#dedede" strokeWidth={0.8}>{yAxis.ticks.map((t) => <line key={`g${t}`} x1={vx(t)} x2={vx(t)} y1={0} y2={catLen} />)}</g>}
        {spec.frame && <rect x={0} y={0} width={valLen} height={catLen} fill="none" stroke={AX} strokeWidth={lw} />}
        <g className={interactive ? 'g-axis' : undefined} data-axis={interactive ? 'yaxis' : undefined} onClick={interactive ? sel({ kind: 'yaxis' }) : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
          {interactive && <rect className="g-hit" x={-6} y={axisY - 4} width={valLen + 12} height={L.bottom - (spec.yTitle ? fs * 1.6 : 0)} fill="transparent" />}
          {yAxis.brk
            ? <>
                <line x1={vx(y0)} x2={valLen - yAxis.brk.p1} y1={axisY} y2={axisY} stroke={AX} strokeWidth={lw} />
                <line x1={valLen - yAxis.brk.p0} x2={vx(y1)} y1={axisY} y2={axisY} stroke={AX} strokeWidth={lw} />
                <path d={`M${valLen - yAxis.brk.p1 - 2},${axisY + 5}l5,-10M${valLen - yAxis.brk.p0 - 3},${axisY + 5}l5,-10`} stroke={AX} strokeWidth={lw} />
              </>
            : <line x1={vx(y0)} x2={vx(y1)} y1={axisY} y2={axisY} stroke={AX} strokeWidth={lw} strokeLinecap="square" />}
          {yAxis.ticks.map((t) => <g key={t}><line x1={vx(t)} x2={vx(t)} y1={axisY} y2={axisY + tickLen} stroke={AX} strokeWidth={lw} />
            <text x={vx(t)} y={axisY + tickLen + 4} dy="0.9em" textAnchor="middle" fill={INK}>{yAxis.fmt(t)}</text></g>)}
        </g>
        {spec.yTitle && <EditText fs={fs} k="yTitle" value={spec.yTitle} onEdit={onText} onPick={clear} x={valLen / 2} y={catLen + L.bottom - fs * 0.6} textAnchor="middle" {...titleAttrs(spec, 'y', fs, titleWeight)} fill={INK} />}
        <g className={interactive ? 'g-axis' : undefined} data-axis={interactive ? 'xaxis' : undefined} onClick={interactive ? sel({ kind: 'xaxis' }) : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
          {interactive && <rect className="g-hit" x={fs * 1.6 - L.left} y={-6} width={L.left - fs * 1.6 - off + 6} height={catLen + 12} fill="transparent" />}
          <line x1={-off} x2={-off} y1={spec.axisStyle === 'offset' ? 0 : 0} y2={catLen + (spec.axisStyle === 'offset' ? 0 : off)} stroke={AX} strokeWidth={lw} strokeLinecap="square" />
          {cats.map((l, i) => <g key={i}><line x1={-off - tickLen} x2={-off} y1={l.x} y2={l.x} stroke={AX} strokeWidth={lw} />
            <EditText fs={fs} k={l.edit!} value={l.text} onEdit={l.edit ? onText : undefined} onPick={clear} x={-off - tickLen - 4} y={l.x} dy="0.34em" textAnchor="end" fill={INK} /></g>)}
        </g>
        {spec.xTitle && <EditText fs={fs} k="xTitle" value={spec.xTitle} onEdit={onText} onPick={clear} transform={`translate(${-(L.left - fs * 0.9)},${catLen / 2}) rotate(-90)`} textAnchor="middle" {...titleAttrs(spec, 'x', fs, titleWeight)} fill={INK} />}
        <g transform={`matrix(0,1,-1,0,${valLen},0)`}>{children}</g>
        {spec.showLegend && legend.length > 0 && <Legend spec={spec} legend={legend} L={L} plotW={valLen} plotH={catLen} interactive={interactive} sel={sel} isSel={(q) => !!selection && JSON.stringify(selection) === JSON.stringify(q)} onNoteMove={onNoteMove} />}
      </g>
      <Notes spec={spec} W={L.base.width} H={L.base.height} interactive={interactive} selection={selection} onSelect={onSelect} onEdit={onEdit} onNoteMove={onNoteMove} />
      </Shift>
    </svg>
  );
}

let legendDragEnd = 0;

/** The legend. With spec.legendPos it sits wherever the user dragged it (fractions of the plot area); otherwise to the right of the plot.
 *  Dragging it reports the new place through onNoteMove('__legend', x, y). */
function Legend({ spec, legend, L, plotW, plotH, interactive, sel, isSel, onNoteMove }: {
  spec: GraphSpec; legend: LegendItem[]; L: { right: number; legendW: number; fs: number }; plotW: number; plotH: number; interactive: boolean;
  sel: (s: Selection) => (e: React.MouseEvent) => void; isSel: (s: Selection) => boolean; onNoteMove?: (id: string, x: number, y: number) => void;
}) {
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number } | null>(null);
  const fs = L.fs; const lw = spec.lineWidth;
  const pos = spec.legendPos;
  const bx = pos ? pos.x * plotW : plotW + L.right - L.legendW + 8;
  const by = pos ? pos.y * plotH : 4;
  const w = 34 + Math.max(...legend.map((l) => textW(l.name, fs))), h = legend.length * fs * 1.6;
  const off = (name: string) => { const o = spec.legendItems?.[name]; return o ? { x: o.x * plotW, y: o.y * plotH } : { x: 0, y: 0 }; };
  const moved = legend.some((l) => spec.legendItems?.[l.name]);
  // drag one entry, or the whole legend by its handle
  const start = (key: string) => (e: React.PointerEvent) => {
    if (!interactive || !onNoteMove || e.button !== 0) return;
    e.stopPropagation();
    const svg = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!;
    const m = svg.getScreenCTM()!.inverse();
    const p0 = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    let last = { dx: 0, dy: 0 };
    const move = (ev: PointerEvent) => { const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); last = { dx: p.x - p0.x, dy: p.y - p0.y }; setDrag({ key, ...last }); };
    follow(move, (cancelled) => {
      setDrag(null); if (cancelled) { legendDragEnd = Date.now() + 1500; return; }
      if (Math.abs(last.dx) + Math.abs(last.dy) <= 2) return;
      legendDragEnd = Date.now();
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      if (key === '__all') onNoteMove('__legend', r3((bx + last.dx) / plotW), r3((by + last.dy) / plotH));
      else { const o = off(key); onNoteMove(`__legend:${key}`, r3((o.x + last.dx) / plotW), r3((o.y + last.dy) / plotH)); }
    });
  };
  const all = drag?.key === '__all' ? drag : null;
  const active = interactive && !!onNoteMove;
  const selected = isSel({ kind: 'legend' });
  return (
    <g data-legend={interactive ? '' : undefined} transform={`translate(${bx + (all?.dx ?? 0)},${by + (all?.dy ?? 0)})`}>
      {spec.legendBox && !moved && <rect x={-6} y={-fs * 0.9} width={w + 6} height={h + fs * 0.3} fill="#ffffff" stroke={INK} strokeWidth={lw * 0.6} />}
      {active && (selected || all) && <rect x={-6} y={-fs * 0.9} width={w + 6} height={h + fs * 0.3} fill="rgba(47,124,246,0.05)" stroke="#2f7cf6" strokeDasharray="4 3" rx={4} pointerEvents="none" />}
      {legend.map((l, i) => {
        const o = off(l.name); const d = drag && drag.key === l.name ? drag : null;
        return (
          <g key={i} transform={`translate(${o.x + (d?.dx ?? 0)},${i * fs * 1.6 + o.y + (d?.dy ?? 0)})`} onPointerDown={start(l.name)}
            onClick={interactive ? (e) => { if (Date.now() - legendDragEnd < 300) { e.stopPropagation(); return; } sel({ kind: 'group', index: l.index ?? i })(e); } : undefined} style={active ? { cursor: d ? 'grabbing' : 'grab' } : undefined}>
            {active && <rect x={-4} y={-fs * 0.75} width={34 + textW(l.name, fs)} height={fs * 1.5} fill="transparent" />}
            {isSel({ kind: 'group', index: l.index ?? i }) && <rect x={-4} y={-fs * 0.75} width={34 + textW(l.name, fs)} height={fs * 1.5} fill="none" stroke="#2f7cf6" strokeDasharray="4 3" rx={3} />}
            {l.kind === 'rect' && <rect x={0} y={-fs * 0.45} width={fs * 1.1} height={fs * 0.9} fill={l.color} fillOpacity={spec.seriesStyle?.[l.name]?.fillOpacity ?? spec.fillOpacity} stroke={spec.seriesStyle?.[l.name]?.borderColor ?? (spec.borderColor === 'match' ? darken(l.color, 0.35) : INK)} strokeWidth={lw * 0.8} />}
            {l.kind !== 'rect' && !l.noLine && <line x1={0} x2={fs * 1.6} y1={0} y2={0} stroke={l.color} strokeWidth={lw * 1.3} />}
            {l.kind === 'point' && <Marker x={fs * 0.8} y={0} size={spec.pointSize} shape={l.shape ?? 'circle'} fill={l.fill ?? l.color} stroke={l.stroke ?? (isLightHex(l.fill ?? l.color) ? '#333333' : darken(l.fill ?? l.color, 0.35))} />}
            <text x={fs * 2.1} y={0} dy="0.34em" fill={INK}>{l.name}</text>
          </g>
        );
      })}
      {active && (
        <g transform={`translate(${-6 - fs * 1.1},${-fs * 0.9})`} onPointerDown={start('__all')} onClick={sel({ kind: 'legend' })} style={{ cursor: all ? 'grabbing' : 'grab' }}>
          <title>Drag to move the whole legend; drag an entry to move just that one</title>
          <rect width={fs} height={fs} rx={3} fill={selected || all ? '#2f7cf6' : 'rgba(47,124,246,0.18)'} />
          {[0.3, 0.7].flatMap((xx) => [0.25, 0.5, 0.75].map((yy) => <circle key={`${xx}${yy}`} cx={fs * xx} cy={fs * yy} r={fs * 0.06} fill={selected || all ? '#fff' : '#2f7cf6'} />))}
        </g>
      )}
    </g>
  );
}

/** Text with ^superscript^ and _subscript_ marks, as SVG tspans. */
export function rich(text: string, fs: number): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\^([^^]+)\^|_([^_]+)_/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(<tspan key={k++}>{text.slice(last, m.index)}</tspan>);
    const sup = m[1] !== undefined;
    out.push(<tspan key={k++} baselineShift={sup ? 'super' : 'sub'} fontSize={fs * 0.7}>{sup ? m[1] : m[2]}</tspan>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(<tspan key={k++}>{text.slice(last)}</tspan>);
  return out;
}

/** Text the user placed on the graph. Drag to move, double-click to retype. */
export function Notes({ spec, W, H, interactive, selection, onSelect, onEdit, onNoteMove }: { spec: GraphSpec; W: number; H: number; interactive: boolean; selection?: Selection; onSelect?: (s: Selection) => void; onEdit?: (t: EditTarget) => void; onNoteMove?: (id: string, x: number, y: number) => void }) {
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const fs = spec.fontSize;
  return (
    <g>
      {(spec.notes ?? []).map((n) => {
        const off = drag?.id === n.id ? drag : null;
        const x = n.x * W + (off?.dx ?? 0), y = n.y * H + (off?.dy ?? 0);
        const isSel = interactive && selection?.kind === 'note' && selection.id === n.id;
        return (
          <g key={n.id}>
            {isSel && <rect x={x - (n.anchor === 'end' ? n.text.length * fs * (n.size ?? 1) * 0.55 : n.anchor === 'middle' || !n.anchor ? n.text.length * fs * (n.size ?? 1) * 0.28 : 0) - 4} y={y - fs * (n.size ?? 1) * 0.85} width={n.text.length * fs * (n.size ?? 1) * 0.56 + 8} height={fs * (n.size ?? 1) * 1.25} fill="none" stroke="#2f7cf6" strokeDasharray="4 3" rx={3} />}
            <text data-note={n.id} x={x} y={y} textAnchor={n.anchor ?? 'middle'} fontSize={fs * (n.size ?? 1)} fontWeight={n.bold ? 700 : 400} fontStyle={n.italic ? 'italic' : undefined} fill={n.color ?? INK}
              style={interactive ? { cursor: 'move' } : undefined}
              onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'note', id: n.id }); } : undefined}
              onDoubleClick={interactive && onEdit ? (e) => { e.stopPropagation(); const r = (e.currentTarget as SVGGraphicsElement).getBoundingClientRect(); onEdit({ key: `note:${n.id}`, x: r.left, y: r.top, w: Math.max(140, r.width + 40), value: n.text }); } : undefined}
              onPointerDown={interactive && onNoteMove ? (e) => {
                e.stopPropagation();
                const svg = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!;
                const m = svg.getScreenCTM()!.inverse();
                const p0 = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
                let last = { dx: 0, dy: 0 };
                const move = (ev: PointerEvent) => { const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); last = { dx: p.x - p0.x, dy: p.y - p0.y }; setDrag({ id: n.id, ...last }); };
                follow(move, (cancelled) => { setDrag(null); if (!cancelled && Math.abs(last.dx) + Math.abs(last.dy) > 1) onNoteMove(n.id, Math.min(1, Math.max(0, n.x + last.dx / W)), Math.min(1, Math.max(0, n.y + last.dy / H))); });
              } : undefined}>{rich(n.text, fs * (n.size ?? 1))}</text>
          </g>
        );
      })}
    </g>
  );
}
