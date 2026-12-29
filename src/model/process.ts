// Data processing that creates a new table from an existing one (transform, normalize, fraction of total).
import type { Cell, TableData } from '../types';

export type TransformKind = 'log10' | 'ln' | 'log2' | 'sqrt' | 'reciprocal' | 'square' | 'times' | 'plus' | 'zscore' | 'antilog10';
export type NormalizeKind = 'minmax' | 'first' | 'total';

/** Apply f(value, dataSetIndex) to every Y value. Data sets are columns (column, multivar), column groups (grouped, nested) or Y series (XY). */
export function mapValues(d: TableData, f: (v: number, set: number) => number | null): TableData {
  const g = (v: Cell, set: number): Cell => (typeof v === 'number' && Number.isFinite(v) ? clean(f(v, set)) : v);
  switch (d.kind) {
    case 'column': return { ...d, values: d.values.map((col, c) => col.map((v) => g(v, c))) };
    case 'multivar': return { ...d, values: d.values.map((col, c) => col.map((v) => g(v, c))) };
    case 'grouped': return { ...d, values: d.values.map((row) => row.map((cell, c) => cell.map((v) => g(v, c)))) };
    case 'xy': return { ...d, values: d.values.map((row) => row.map((cell, s) => cell.map((v) => g(v, s)))) };
    case 'nested': return { ...d, values: d.values.map((grp, gi) => grp.map((u) => u.map((v) => g(v, gi)))) };
    case 'parts': return { ...d, values: d.values.map((v) => g(v, 0)) };
    default: throw new Error('This table type cannot be transformed');
  }
}

const clean = (v: number | null): Cell => (v === null || !Number.isFinite(v) ? null : Number(v.toPrecision(12)));

/** All numeric values of each data set, in table order (rows first). */
export function setValues(d: TableData): number[][] {
  const out: number[][] = [];
  const push = (set: number, v: Cell) => { if (typeof v === 'number' && Number.isFinite(v)) (out[set] ??= []).push(v); };
  mapValues(d, (v, set) => { push(set, v); return v; });
  return out;
}

export function transform(d: TableData, kind: TransformKind, k = 1): TableData {
  const stats = setValues(d).map((vs) => { const m = vs.reduce((a, b) => a + b, 0) / vs.length; const sd = Math.sqrt(vs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, vs.length - 1)); return { m, sd }; });
  return mapValues(d, (v, set) => {
    switch (kind) {
      case 'log10': return v > 0 ? Math.log10(v) : null;
      case 'ln': return v > 0 ? Math.log(v) : null;
      case 'log2': return v > 0 ? Math.log2(v) : null;
      case 'antilog10': return Math.pow(10, v);
      case 'sqrt': return v >= 0 ? Math.sqrt(v) : null;
      case 'reciprocal': return v !== 0 ? 1 / v : null;
      case 'square': return v * v;
      case 'times': return v * k;
      case 'plus': return v + k;
      case 'zscore': return stats[set]?.sd ? (v - stats[set].m) / stats[set].sd : null;
    }
  });
}

export function normalize(d: TableData, kind: NormalizeKind, toPercent = true): TableData {
  const sets = setValues(d);
  const scale = toPercent ? 100 : 1;
  return mapValues(d, (v, set) => {
    const vs = sets[set] ?? [];
    if (!vs.length) return null;
    if (kind === 'minmax') { const lo = Math.min(...vs), hi = Math.max(...vs); return hi === lo ? null : (scale * (v - lo)) / (hi - lo); }
    if (kind === 'first') return vs[0] === 0 ? null : (scale * v) / vs[0];
    const tot = vs.reduce((a, b) => a + b, 0);
    return tot === 0 ? null : (scale * v) / tot;
  });
}

export const transformLabel: Record<TransformKind, string> = {
  log10: 'Y = log10(Y)', ln: 'Y = ln(Y)', log2: 'Y = log2(Y)', antilog10: 'Y = 10^Y', sqrt: 'Y = √Y', reciprocal: 'Y = 1/Y', square: 'Y = Y²',
  times: 'Y = Y × K', plus: 'Y = Y + K', zscore: 'Z score within each data set'
};
export const normalizeLabel: Record<NormalizeKind, string> = {
  minmax: '0% = smallest, 100% = largest value in each data set',
  first: '100% = first value in each data set',
  total: 'Fraction of total (each data set sums to 100%)'
};

// ---------------------------------------------------------------- your own formula

const FNS: Record<string, (...a: number[]) => number> = {
  log: Math.log10, log10: Math.log10, ln: Math.log, log2: Math.log2, exp: Math.exp, sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, pow: Math.pow
};

/** Compiles "Y = 100 * Y / K + log(X)" into a function of Y, X and K with a small expression parser (no eval):
 *  numbers, Y, X, K, pi, e, the functions above, + − × ÷ ^ and brackets. */
export function compileFormula(text: string): (Y: number, X: number, K: number) => number {
  const body = text.replace(/^\s*Y\s*=/i, '').trim();
  if (!body) throw new Error('Write a formula, for example  Y = Y * 100 / K');
  const toks = (body.match(/\d*\.?\d+(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|\*\*|[-+*/^(),]|\S/g) ?? []).map((t) => (t === '**' ? '^' : t));
  let pos = 0;
  type Node = (v: { Y: number; X: number; K: number }) => number;
  const peek = () => toks[pos], next = () => toks[pos++];
  const expect = (t: string) => { if (next() !== t) throw new Error(`Expected “${t}” in the formula`); };
  const expr = (): Node => { let a = term(); while (peek() === '+' || peek() === '-') { const op = next(); const b = term(); const l = a; a = op === '+' ? (v) => l(v) + b(v) : (v) => l(v) - b(v); } return a; };
  const term = (): Node => { let a = unary(); while (peek() === '*' || peek() === '/') { const op = next(); const b = unary(); const l = a; a = op === '*' ? (v) => l(v) * b(v) : (v) => l(v) / b(v); } return a; };
  const unary = (): Node => { if (peek() === '-') { next(); const a = unary(); return (v) => -a(v); } if (peek() === '+') { next(); return unary(); } return power(); };
  const power = (): Node => { const a = atom(); if (peek() === '^') { next(); const b = unary(); return (v) => Math.pow(a(v), b(v)); } return a; };
  const atom = (): Node => {
    const t = next();
    if (t === undefined) throw new Error('The formula ends too early');
    if (t === '(') { const a = expr(); expect(')'); return a; }
    if (/^\d*\.?\d+(?:[eE][+-]?\d+)?$/.test(t)) { const c = Number(t); return () => c; }
    const u = t.toUpperCase();
    if (u === 'Y' || u === 'X' || u === 'K') return (v) => v[u as 'Y' | 'X' | 'K'];
    if (t === 'pi') return () => Math.PI;
    if (t === 'e') return () => Math.E;
    if (FNS[t]) {
      expect('(');
      const args: Node[] = [];
      if (peek() !== ')') { args.push(expr()); while (peek() === ',') { next(); args.push(expr()); } }
      expect(')');
      const fn = FNS[t];
      return (v) => fn(...args.map((a) => a(v)));
    }
    throw new Error(`“${t}” is not allowed. Use Y, X, K, numbers and functions like log, ln, exp, sqrt, abs.`);
  };
  const root = expr();
  if (pos < toks.length) throw new Error(`Unexpected “${toks[pos]}” in the formula`);
  return (Y, X, K) => root({ Y, X, K });
}

/** Y = f(Y, X, K) for every value; X is the row's X value in XY tables, the row number otherwise. */
export function formulaTransform(d: TableData, text: string, k = 1): TableData {
  const f = compileFormula(text);
  const g = (v: Cell, x: number): Cell => (typeof v === 'number' && Number.isFinite(v) ? clean(f(v, x, k)) : v);
  switch (d.kind) {
    case 'column': case 'multivar': return { ...d, values: d.values.map((col) => col.map((v, r) => g(v, r + 1))) } as TableData;
    case 'grouped': return { ...d, values: d.values.map((row, r) => row.map((cell) => cell.map((v) => g(v, r + 1)))) };
    case 'xy': return { ...d, values: d.values.map((row, r) => row.map((cell) => cell.map((v) => g(v, typeof d.x[r] === 'number' ? d.x[r] as number : r + 1)))) };
    case 'nested': return { ...d, values: d.values.map((grp) => grp.map((u) => u.map((v, r) => g(v, r + 1)))) };
    case 'parts': return { ...d, values: d.values.map((v, r) => g(v, r + 1)) };
    default: throw new Error('This table type cannot be transformed');
  }
}

/** XY tables: transform the X values too (concentrations to log, minutes to hours, …). */
export function transformX(d: TableData, kind: 'none' | 'log10' | 'ln' | 'times' | 'reciprocal', k = 1): TableData {
  if (d.kind !== 'xy' || kind === 'none') return d;
  const f = (x: number) => (kind === 'log10' ? (x > 0 ? Math.log10(x) : null) : kind === 'ln' ? (x > 0 ? Math.log(x) : null) : kind === 'reciprocal' ? (x !== 0 ? 1 / x : null) : x * k);
  return { ...d, x: d.x.map((x) => (typeof x === 'number' && Number.isFinite(x) ? clean(f(x)) : x)) };
}

// ---------------------------------------------------------------- remove baseline

export type BaselineKind = 'first' | 'firstK' | 'column';

/** Subtract (or divide by) a baseline: the first value, the mean of the first K rows, or a chosen data set row by row. */
export function removeBaseline(d: TableData, kind: BaselineKind, how: 'subtract' | 'ratio' | 'percent', k = 1, base = 0): TableData {
  const sets = setValues(d);
  // the first K rows, with every replicate in them (not the first K values)
  const rowsOf = (set: number): Cell[][] => {
    switch (d.kind) {
      case 'column': case 'multivar': return (d.values[set] ?? []).map((v) => [v]);
      case 'grouped': case 'xy': return d.values.map((rw) => rw[set] ?? []);
      case 'nested': { const u = d.values[set] ?? []; return Array.from({ length: Math.max(0, ...u.map((x) => x.length)) }, (_, r) => u.map((x) => x[r] ?? null)); }
      case 'parts': return d.values.map((v) => [v]);
      default: return [];
    }
  };
  const mean = (vs: Cell[]) => { const s = vs.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN; };
  const refs = new Map<number, number>();
  const ref = (set: number) => { if (!refs.has(set)) refs.set(set, kind === 'firstK' ? mean(rowsOf(set).slice(0, Math.max(1, Math.round(k))).flat()) : mean((sets[set] ?? []).slice(0, 1))); return refs.get(set)!; };
  const op = (v: number, b: number) => (!Number.isFinite(b) ? null : how === 'subtract' ? v - b : b === 0 ? null : how === 'ratio' ? v / b : (100 * v) / b);
  if (kind !== 'column') return mapValues(d, (v, set) => op(v, ref(set)));
  // a chosen data set as the baseline, row by row
  const row = (vals: Cell[], r: number) => { const b = vals[r]; return typeof b === 'number' ? b : NaN; };
  switch (d.kind) {
    case 'column': case 'multivar': { const bc = d.values[base] ?? []; return { ...d, values: d.values.map((col) => col.map((v, r) => (typeof v === 'number' ? clean(op(v, row(bc, r))) : v))) } as TableData; }
    case 'grouped': return { ...d, values: d.values.map((rw) => rw.map((cell) => cell.map((v, j) => { const b = rw[base]?.[j]; return typeof v === 'number' && typeof b === 'number' ? clean(op(v, b)) : typeof v === 'number' ? null : v; }))) };
    case 'xy': return { ...d, values: d.values.map((rw) => rw.map((cell) => cell.map((v, j) => { const bcell = rw[base] ?? []; const b = bcell.length === 1 ? bcell[0] : bcell[j]; return typeof v === 'number' && typeof b === 'number' ? clean(op(v, b)) : typeof v === 'number' ? null : v; }))) };
    default: return mapValues(d, (v, set) => op(v, ref(set)));
  }
}

// ---------------------------------------------------------------- smooth, differentiate, integrate (XY)

export type CurveOp = 'smooth' | 'derivative' | 'integral';

/** Each XY data set's mean curve: smoothed (moving average of 2k+1 points), its slope, or its cumulative area (trapezoids). */
export function curveOp(d: TableData, op: CurveOp, k = 2): TableData {
  if (d.kind !== 'xy') throw new Error('Smoothing, derivatives and integrals need X values: use an "Along an axis" table');
  const rows = d.x.map((x, r) => ({ x, r })).filter((p): p is { x: number; r: number } => typeof p.x === 'number' && Number.isFinite(p.x)).sort((a, b) => a.x - b.x);
  const xs = rows.map((p) => p.x);
  const series = d.series.map((_, s) => rows.map((p) => { const vs = (d.values[p.r]?.[s] ?? []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)); return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : NaN; }));
  const outS = series.map((ys) => {
    if (op === 'smooth') return ys.map((_, i) => { const w = ys.slice(Math.max(0, i - k), i + k + 1).filter(Number.isFinite); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : NaN; });
    if (op === 'derivative') return ys.map((y, i) => { const a = i === 0 ? 0 : i - 1, b = i === ys.length - 1 ? i : i + 1; return xs[b] !== xs[a] ? (ys[b] - ys[a]) / (xs[b] - xs[a]) : NaN; });
    // across a missing point the curve goes straight from the last point before it to the next one
    let acc = 0, last = -1; return ys.map((y, i) => { if (!Number.isFinite(y)) return NaN; if (last >= 0) acc += ((y + ys[last]) / 2) * (xs[i] - xs[last]); last = i; return acc; });
  });
  return { ...d, x: xs, reps: 1, values: xs.map((_, i) => outS.map((ys) => [Number.isFinite(ys[i]) ? clean(ys[i]) : null])) } as TableData;
}

// ---------------------------------------------------------------- transpose

/** Rows become data sets and data sets become rows. Column/multivariable tables become column tables with one
 *  column per row; grouped tables swap their row and column factors. */
export function transpose(d: TableData): TableData {
  if (d.kind === 'column' || d.kind === 'multivar') {
    const names = d.kind === 'column' ? d.groups : d.vars;
    const n = Math.max(0, ...d.values.map((c) => c.length));
    const labels = d.kind === 'multivar' ? d.labels?.[0]?.values : undefined;
    return { kind: 'column', groups: Array.from({ length: n }, (_, r) => (labels?.[r] ? String(labels[r]) : `Row ${r + 1}`)), values: Array.from({ length: n }, (_, r) => names.map((_, c) => d.values[c]?.[r] ?? null)) } as TableData;
  }
  if (d.kind === 'grouped') {
    return { ...d, rows: d.cols, cols: d.rows, rowFactor: d.colFactor, colFactor: d.rowFactor, values: d.cols.map((_, c) => d.rows.map((_, r) => d.values[r]?.[c] ?? [])) };
  }
  throw new Error('Transpose works on column, grouped and multiple-variable tables');
}
