// What the R console and connected agents can see and change. The console's R functions (tessera_graph(),
// tessera_new()…) and the agent connection both come down to the actions below, which App applies like any other
// edit: they show up straight away and can be undone.
import type { AnalysisRequest, Cell, GraphSpec, Project, Sheet, TableData, TableKind } from '../types';
import { effectiveData } from './extract';
import { tableForR } from '../components/Tools';
import { allSlots } from './slots';
import type { Calc, Ref } from './commands';
import { testTitle } from '../components/ResultsView';
import { emptyTable } from './defaults';

export interface RColumn { name: string; values: (number | string | null)[]; text?: boolean }

export type ControlAction =
  | { type: 'select'; experiment: string }
  | { type: 'do'; experiment?: string | null; text: string }
  | { type: 'graph'; experiment?: string | null; patch: Record<string, unknown> }
  | { type: 'analyse'; experiment?: string | null; analysis: AnalysisRequest; add?: boolean }
  | { type: 'new'; name: string; table?: string | null; columns: RColumn[] }
  | { type: 'set_data'; experiment?: string | null; columns: RColumn[] }
  | { type: 'export'; experiment?: string | null; file: string; format: string; dpi?: number }
  | { type: 'set_value'; experiment?: string | null; column: Ref; row: Ref; value: number | null }
  | { type: 'exclude'; experiment?: string | null; rows: Ref[] | Ref; column?: Ref | null; on: boolean }
  | { type: 'outliers'; experiment?: string | null; method: 'rout' | 'grubbs'; level: number; exclude: boolean }
  | { type: 'rename'; experiment?: string | null; name: string; column?: Ref | null }
  | { type: 'duplicate'; experiment?: string | null; name?: string | null }
  | { type: 'delete'; experiment?: string | null }
  | { type: 'remove_analysis'; experiment?: string | null; which: number }
  | { type: 'add_graph'; experiment?: string | null; look?: string | null; name?: string | null }
  | { type: 'show_graph' | 'remove_graph'; experiment?: string | null; graph: Ref }
  | ({ type: 'calculate'; experiment?: string | null; name?: string | null } & Calc)
  | { type: 'figure'; experiments: string[] | string; name?: string | null; columns: number; width?: number | null; height?: number | null; add_to?: Ref | null }
  | { type: 'export_figure'; figure: Ref; file: string; format: string; dpi?: number }
  | { type: 'export_all'; experiments?: string[] | string | null; folder: string; formats: string[] | string; data: boolean; r_code: boolean; statistics: boolean; dpi: number }
  | { type: 'notes'; experiment?: string | null; text: string; add: boolean }
  | { type: 'save'; file?: string | null } | { type: 'open'; file: string }
  | { type: 'undo' } | { type: 'redo' };

const kindNames: Record<string, TableKind> = {
  column: 'column', columns: 'column', groups: 'column', group: 'column',
  grouped: 'grouped', 'two factors': 'grouped', twofactor: 'grouped', two_factors: 'grouped',
  xy: 'xy', 'along an axis': 'xy', axis: 'xy',
  contingency: 'contingency', counts: 'contingency',
  survival: 'survival', 'time to event': 'survival',
  parts: 'parts', pie: 'parts', 'shares of a whole': 'parts',
  multivar: 'multivar', 'many measures': 'multivar', multiple: 'multivar', variables: 'multivar'
};
export const tableKind = (t?: string | null): TableKind | null => (t ? kindNames[t.toLowerCase().trim()] ?? null : null);

const kindTitle: Record<TableKind, string> = { xy: 'Along an axis', column: 'Groups', grouped: 'Two factors', contingency: 'Counts', survival: 'Time to event', parts: 'Shares of a whole', multivar: 'Many measures', nested: 'Samples per animal' };

// a small id for each version of a table's data, so the console is only sent data that changed
const ids = new WeakMap<object, number>();
let nextId = 1;
const idOf = (o: object | undefined) => { if (!o) return 0; let v = ids.get(o); if (!v) { v = nextId++; ids.set(o, v); } return v; };
const dataKey = (s: Sheet) => `${s.id}:${idOf(s.data)}:${idOf(s.excluded as object | undefined)}:${s.name}`;

const slim = (r: unknown): unknown => {
  // results go to R and to agents: keep numbers and words, drop pictures
  if (Array.isArray(r)) return r.length > 400 ? r.slice(0, 400) : r.map(slim);
  if (r && typeof r === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (!['image', 'svg', 'png'].includes(k) && !(typeof v === 'string' && v.length > 20000)) o[k] = slim(v);
    return o;
  }
  return r;
};

/** Everything the console and agents may read: the experiments, their data, analyses, results and graph settings. */
export function controlState(project: Project, currentId: string, sentKeys?: Map<string, string>) {
  const key = project.sheets.map(dataKey).join('|') + `|${currentId}`;
  return {
    key,
    current: currentId,
    experiments: project.sheets.map((s) => {
      const k = dataKey(s);
      const send = !sentKeys || sentKeys.get(s.id) !== k;
      if (sentKeys) sentKeys.set(s.id, k);
      const t = send ? tableForR(effectiveData(s)) : null;
      const slots = allSlots(s).filter((x) => x.analysis);
      return {
        id: s.id, name: s.name, kind: s.data.kind, table: kindTitle[s.data.kind],
        analyses: slots.map((x) => x.result?.test_label ?? testTitle(x.analysis!.test)),
        results: slots.map((x) => ({ label: x.result?.test_label ?? testTitle(x.analysis!.test), analysis: x.analysis, result: x.result ? slim(x.result) : null, error: x.resultError })),
        notes: s.notes ?? '',
        graph: slim({ ...s.graph, rPlot: undefined, beforeJournal: undefined }),
        ...(t ? { columns: t.columns, long: t.long ?? null } : {})
      };
    })
  };
}

/** Find an experiment by id, exact name, name in any case, or part of a name. */
export function findSheet(project: Project, ref: string | null | undefined, currentId: string): Sheet | null {
  const list = project.sheets;
  if (ref == null || ref === '') return list.find((s) => s.id === currentId) ?? list[0] ?? null;
  return list.find((s) => s.id === ref) ?? list.find((s) => s.name === ref) ?? list.find((s) => s.name.toLowerCase() === ref.toLowerCase())
    ?? list.find((s) => s.name.toLowerCase().includes(ref.toLowerCase())) ?? null;
}

const num = (v: unknown): Cell => (v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v)) ? null : typeof v === 'number' ? v : isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * A Tessera table from data-frame columns.
 * column: each number column is a group (or, with one text and one number column, the long form group + value).
 * grouped: the first column names the rows; the others are data sets (A_1, A_2… become replicates of A).
 * xy: the first column is X; the others are Y data sets. contingency: row names, then counts.
 * survival: time, then one column per group (1 = event, 0 = censored). parts: categories, values.
 * multivar: every column; text columns are kept as labels (for mixed models).
 */
export function tableFromColumns(kind: TableKind, cols: RColumn[]): TableData {
  if (!cols.length) return emptyTable(kind, {});
  const textCols = cols.filter((c) => c.text), numCols = cols.filter((c) => !c.text);
  const rows = Math.max(...cols.map((c) => c.values.length));
  switch (kind) {
    case 'column': {
      if (textCols.length === 1 && numCols.length === 1) {
        const groups: string[] = []; const values: Cell[][] = [];
        textCols[0].values.forEach((g, i) => { const n = str(g) || 'Group'; let k = groups.indexOf(n); if (k < 0) { k = groups.length; groups.push(n); values.push([]); } values[k].push(num(numCols[0].values[i])); });
        return { kind: 'column', groups, values };
      }
      if (!numCols.length) throw new Error('A table of groups needs columns of numbers');
      return { kind: 'column', groups: numCols.map((c) => c.name), values: numCols.map((c) => c.values.map(num)) };
    }
    case 'grouped': {
      const [rowCol, ...rest] = cols[0].text ? cols : [{ name: 'Row', values: Array.from({ length: rows }, (_, i) => `Row ${i + 1}`), text: true }, ...cols];
      const base = (n: string) => n.replace(/[_.]\d+$/, '');
      const names: string[] = []; rest.forEach((c) => { const b = base(c.name); if (!names.includes(b)) names.push(b); });
      const reps = Math.max(1, ...names.map((n) => rest.filter((c) => base(c.name) === n).length));
      const rowNames = rowCol.values.map((v, i) => str(v) || `Row ${i + 1}`);
      const values = rowNames.map((_, r) => names.map((n) => { const cs = rest.filter((c) => base(c.name) === n); return Array.from({ length: reps }, (_, k) => num(cs[k]?.values[r])); }));
      return { kind: 'grouped', rows: rowNames, cols: names, reps, rowFactor: rowCol.name === 'Row' || rowCol.name === 'row' ? 'Row' : rowCol.name, colFactor: 'Group', values };
    }
    case 'xy': {
      const [x, ...ys] = numCols;
      if (!x) throw new Error('An XY table needs a column of X values');
      return { kind: 'xy', xName: x.name, x: x.values.map(num), series: ys.map((c) => c.name), reps: 1, values: x.values.map((_, r) => ys.map((c) => [num(c.values[r])])) };
    }
    case 'contingency': {
      const lab = cols[0].text ? cols[0] : null;
      const cs = lab ? cols.slice(1) : cols;
      const n = Math.max(...cs.map((c) => c.values.length));
      return { kind: 'contingency', rows: Array.from({ length: n }, (_, i) => (lab ? str(lab.values[i]) : '') || `Row ${i + 1}`), cols: cs.map((c) => c.name), counts: Array.from({ length: n }, (_, r) => cs.map((c) => num(c.values[r]))) };
    }
    case 'survival': {
      const [t, ...gs] = numCols;
      if (!t) throw new Error('A survival table needs a column of times');
      return { kind: 'survival', timeName: t.name, time: t.values.map(num), groups: gs.map((c) => c.name), values: t.values.map((_, r) => gs.map((c) => num(c.values[r]))) };
    }
    case 'parts': {
      const lab = textCols[0], v = numCols[0];
      if (!v) throw new Error('A parts-of-a-whole table needs a column of numbers');
      return { kind: 'parts', categories: v.values.map((_, i) => (lab ? str(lab.values[i]) : '') || `Part ${i + 1}`), values: v.values.map(num) };
    }
    case 'multivar':
      return { kind: 'multivar', vars: numCols.map((c) => c.name), values: numCols.map((c) => c.values.map(num)), ...(textCols.length ? { labels: textCols.map((c) => ({ name: c.name, values: c.values.map((v) => (v === null ? null : str(v))) })) } : {}) };
    default:
      throw new Error('Tables of samples per animal cannot be made from a data frame yet. Use type = "multivar" and a mixed model instead.');
  }
}

/** Guess the kind of table for a data frame when none was given. */
export function guessKind(cols: RColumn[]): TableKind {
  const text = cols.filter((c) => c.text).length;
  if (text === 1 && cols.length === 2) return 'column';
  return text ? 'multivar' : 'column';
}

// graph settings people may change from outside: every key of GraphSpec except internal ones
const internal = new Set(['rPlot', 'beforeJournal']);
export function checkGraphPatch(g: GraphSpec, patch: Record<string, unknown>): { patch: Partial<GraphSpec>; unknown: string[] } {
  const out: Record<string, unknown> = {}; const unknown: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (internal.has(k) || !(k in g || ['yBreak', 'pairedMean', 'pairedNudge', 'horizontal', 'barBase', 'zeroLine', 'fitBand', 'stack', 'legendBox', 'connectMeans', 'pointSpread', 'histBin', 'histStart', 'histMode', 'heatPalette', 'pointLabels', 'pcaPlot', 'mvPlot', 'showAtRisk', 'y2Title', 'y2Min', 'y2Max', 'rightSeries', 'notes', 'bracket', 'gapsAfter', 'titleStyles'].includes(k))) { unknown.push(k); continue; }
    const cur = (g as unknown as Record<string, unknown>)[k];
    // R sends one-element vectors as plain values; keep objects merged so bracket = list(tip = 4) changes only the tip
    out[k] = cur && typeof cur === 'object' && !Array.isArray(cur) && v && typeof v === 'object' && !Array.isArray(v) ? { ...cur, ...v } : v;
  }
  return { patch: out as Partial<GraphSpec>, unknown };
}
