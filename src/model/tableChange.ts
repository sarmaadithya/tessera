// When columns or rows of a table are deleted, moved or renamed, everything that refers to them goes along: excluded
// values, the formatting of single points, bars and data sets, and the columns chosen in analyses.
import type { AnalysisRequest, GraphSpec, Sheet, TableData } from '../types';
import { COLUMN_TESTS, seriesNames } from './extract';
import { formulaOf, type ModelSpec } from './modelSpec';

/** Where each new data set (column) or row was before: new position → old position, or null for one that is new. */
export interface TableChange { sets?: (number | null)[]; rows?: (number | null)[] }

/** the change made by taking one out, or swapping two */
export const without = (n: number, i: number) => Array.from({ length: n }, (_, k) => k).filter((k) => k !== i);
export const swapped = (n: number, i: number, j: number) => Array.from({ length: n }, (_, k) => (k === i ? j : k === j ? i : k));

type Map1 = (i: number) => number | null;
const mapper = (m?: (number | null)[]): Map1 => (m ? (i) => { const k = m.indexOf(i); return k < 0 ? null : k; } : (i) => i);
const same: Map1 = (i) => i;

function mapKeys<T>(o: Record<string, T> | undefined, a: Map1, b: Map1): Record<string, T> | undefined {
  if (!o) return o;
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(o)) { const [x, y] = k.split(':').map(Number); const p = a(x), q = b(y); if (p !== null && q !== null) out[`${p}:${q}`] = v; }
  return Object.keys(out).length ? out : undefined;
}
const renameKey = <T,>(o: Record<string, T> | undefined, from: string, to: string) => {
  if (!o || !(from in o)) return o;
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k === from ? to : k, v]));
};

function changeGraph(g: GraphSpec, d: TableData, set: Map1, row: Map1, structural: boolean): GraphSpec {
  if (!structural) return g;
  const out: GraphSpec = { ...g, pointOverrides: mapKeys(g.pointOverrides, set, row), barOverrides: mapKeys(g.barOverrides, set, d.kind === 'grouped' ? row : same), sigShift: undefined, sigSide: undefined, sigHide: undefined };
  if (d.kind === 'multivar') { out.mvX = set(g.mvX) ?? 0; out.mvY = set(g.mvY) ?? 1; if (g.mvSize !== undefined) out.mvSize = set(g.mvSize) ?? undefined; }
  if (g.gapsAfter) out.gapsAfter = g.gapsAfter.map(set).filter((x): x is number => x !== null);
  return out;
}

function changeAnalysis(a: AnalysisRequest, d: TableData, set: Map1, row: Map1): AnalysisRequest {
  // column tests on a Two factors table with one data set compare its rows
  const by = d.kind === 'grouped' && d.rows.length > 1 && COLUMN_TESTS.includes(a.test) ? row : set;
  const list = (l: number[] | undefined, f: Map1) => l?.map(f).filter((x): x is number => x !== null);
  const out: AnalysisRequest = { ...a, codeMarks: undefined };
  if (a.columns) { const c = list(a.columns, by)!; out.columns = c.length === a.columns.length || c.length > 1 ? c : undefined; }
  if (a.control !== undefined) out.control = by(a.control) ?? 0;
  if (a.pairs) { const p = a.pairs.map(([x, y]) => [by(x), by(y)]).filter((q): q is [number, number] => q[0] !== null && q[1] !== null); out.pairs = p.length ? p : undefined; }
  if (a.y !== undefined) { const y = set(a.y); if (y === null) delete out.y; else out.y = y; }
  if (a.x) out.x = list(a.x, set)!.filter((i) => i !== out.y);
  if (a.factors) out.factors = list(a.factors, set);
  return out;
}

export function renameGraph(g: GraphSpec, from: string, to: string): GraphSpec {
  const names = (l: string[] | null | undefined) => l?.map((n) => (n === from ? to : n));
  return {
    ...g, colorOverrides: renameKey(g.colorOverrides, from, to) ?? {}, seriesStyle: renameKey(g.seriesStyle, from, to) ?? {}, seriesOrder: names(g.seriesOrder) ?? null,
    rightSeries: names(g.rightSeries) ?? undefined, legendItems: renameKey(g.legendItems, from, to), xRows: g.xRows?.map((r) => ({ ...r, values: renameKey(r.values, from, to)! })),
    sigShift: g.sigShift && Object.fromEntries(Object.entries(g.sigShift).map(([k, v]) => [k.split(from).join(to), v])),
    sigHide: g.sigHide?.map((k) => k.split('~').map((x) => { const i = x.indexOf('.'); return x.slice(i + 1) === from ? x.slice(0, i + 1) + to : x; }).sort().join('~')),
    sigSide: g.sigSide && Object.fromEntries(Object.entries(g.sigSide).map(([k, v]) => [k.split(from).join(to), v]))
  };
}
function renameAnalysis(a: AnalysisRequest, from: string, to: string): AnalysisRequest {
  const r = (n: string | undefined) => (n === from ? to : n);
  if (!a.modelSpec) return a;
  const m: ModelSpec = { ...a.modelSpec, y: r(a.modelSpec.y)!, fixed: a.modelSpec.fixed.map((f) => ({ ...f, name: r(f.name)! })), random: a.modelSpec.random.map((x) => ({ group: r(x.group)!, slopes: x.slopes.map((s) => r(s)!) })) };
  return { ...a, modelSpec: m, formula: a.formula === formulaOf(a.modelSpec) ? formulaOf(m) : a.formula, modelCompare: r(a.modelCompare), modelBy: r(a.modelBy) };
}

const rowNames = (d: TableData): string[] => (d.kind === 'grouped' || d.kind === 'contingency' ? d.rows : []);
const labelNames = (d: TableData): string[] => (d.kind === 'multivar' ? (d.labels ?? []).map((l) => l.name) : []);

/** The experiment with its new table, and everything that refers to the table brought along. */
export function applyTableChange(s: Sheet, data: TableData, change?: TableChange): Partial<Sheet> {
  const set = mapper(change?.sets), row = mapper(change?.rows), structural = !!(change?.sets || change?.rows);
  const old = s.data;
  let graphs = [s.graph, ...(s.views ?? []).map((v) => v.graph)].map((g) => changeGraph(g, old, set, row, structural));
  let main = s.analysis, extra = s.extra ?? [];
  const eachAnalysis = (f: (a: AnalysisRequest) => AnalysisRequest) => { main = main && f(main); extra = extra.map((e) => ({ ...e, analysis: f(e.analysis) })); };
  let excluded = s.excluded;
  if (structural) {
    eachAnalysis((a) => changeAnalysis(a, old, set, row));
    excluded = (s.excluded ?? []).flatMap((k) => {
      const p = k.split(':').map(Number);
      const q = old.kind === 'grouped' || old.kind === 'xy' ? [row(p[0]), set(p[1]), p[2]] : old.kind === 'nested' ? [set(p[0]), p[1], p[2]] : [set(p[0]), row(p[1])];
      return q.some((x) => x === null) ? [] : [q.join(':')];
    });
  } else {
    // a name that was retyped (a name two data sets share for a moment while typing is left alone)
    const pairs: [string[], string[]][] = [[seriesNames(old), seriesNames(data)], [rowNames(old), rowNames(data)], [labelNames(old), labelNames(data)]];
    if (old.kind === data.kind) for (const [a, b] of pairs) {
      if (a.length !== b.length) continue;
      const diff = a.map((_, i) => i).filter((i) => a[i] !== b[i]);
      if (diff.length !== 1) continue;
      const from = a[diff[0]], to = b[diff[0]];
      if (a.filter((n) => n === from).length > 1 || a.includes(to)) continue;
      graphs = graphs.map((g) => renameGraph(g, from, to));
      eachAnalysis((q) => renameAnalysis(q, from, to));
    }
  }
  return { data, graph: graphs[0], ...(s.views ? { views: s.views.map((v, i) => ({ ...v, graph: graphs[i + 1] })) } : {}), analysis: main, ...(s.extra ? { extra } : {}), excluded };
}
