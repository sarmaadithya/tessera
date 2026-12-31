// What the tessera_*() commands (console, agents) do to a table: finding a cell by the names of the data frame d, excluding values,
// and the calculations of the Transform, Normalize, Baseline and Curve windows.
import type { Cell, Sheet, TableData } from '../types';
import { tableForR } from '../components/Tools';
import { cellKey, effectiveData, renameRow, renameSeries, seriesNames } from './extract';
import { recalc } from './formula';
import { applyTableChange } from './tableChange';
import { curveOp, formulaTransform, normalize, removeBaseline, transform, transformX, transpose, type CurveOp, type TransformKind } from './process';

export type Ref = string | number;

/** Which column (0-based) of the data frame d is meant: by its name, or by its number from 1. */
export function columnOf(d: TableData, ref: Ref): number {
  const names = tableForR(d).columns.map((c) => c.name);
  if (typeof ref === 'number' || /^\d+$/.test(ref) && !names.includes(ref)) { const i = Number(ref) - 1; if (i < 0 || i >= names.length || !Number.isInteger(i)) throw new Error(`There is no column ${ref}. The table has ${names.length} columns.`); return i; }
  let i = names.indexOf(ref); if (i < 0) i = names.findIndex((n) => n.toLowerCase() === ref.toLowerCase());
  if (i < 0) throw new Error(`No column called “${ref}”. The columns are: ${names.join(', ')}`);
  return i;
}
/** Which row (0-based): by its number from 1, or by the name in the first column. */
export function rowOf(d: TableData, ref: Ref, allowNew = false): number {
  const cols = tableForR(d).columns, n = Math.max(0, ...cols.map((c) => c.values.length));
  if (typeof ref === 'string') { const first = cols[0]?.text ? cols[0].values.map((v) => String(v ?? '').toLowerCase()) : []; const i = first.indexOf(ref.toLowerCase()); if (i >= 0) return i; if (!/^\d+$/.test(ref)) throw new Error(`No row called “${ref}”${first.length ? `. The rows are: ${[...new Set(first)].join(', ')}` : '. Give the number of the row'}`); }
  const i = Number(ref) - 1;
  if (!Number.isInteger(i) || i < 0 || i > n - (allowNew ? 0 : 1)) throw new Error(`There is no row ${ref}. The table has ${n} rows.`);
  return i;
}

/** The place of one value: its key for excluding (null when this kind of table cannot exclude values) and how to write it. */
function place(d: TableData, col: number, row: number): { key: string | null; set: (v: Cell) => TableData; was: Cell } {
  const put = <T,>(a: T[], i: number, v: T, blank: T): T[] => { const b = a.slice(); while (b.length < i) b.push(blank); b[i] = v; return b; };
  const noText = () => { throw new Error('That column holds names, not numbers. Use tessera_rename() for names.'); };
  switch (d.kind) {
    case 'column':
      if (d.summary) throw new Error('This table holds means with their errors, not single values');
      if (d.formulas?.[col]) throw new Error(`“${d.groups[col]}” is a calculated column, so its values follow from its formula`);
      return { key: cellKey(col, row), was: d.values[col]?.[row] ?? null, set: (v) => recalc({ ...d, values: d.values.map((c, i) => (i === col ? put(c, row, v, null) : c)) }).data };
    case 'multivar': {
      const c = col - (d.labels?.length ?? 0); if (c < 0) return noText();
      if (d.formulas?.[c]) throw new Error(`“${d.vars[c]}” is a calculated column, so its values follow from its formula`);
      return { key: cellKey(c, row), was: d.values[c]?.[row] ?? null, set: (v) => recalc({ ...d, values: d.values.map((x, i) => (i === c ? put(x, row, v, null) : x)) }).data };
    }
    case 'grouped': case 'xy': {
      if (col === 0) { if (d.kind === 'grouped') return noText(); return { key: null, was: d.x[row] ?? null, set: (v) => ({ ...d, x: put(d.x, row, v, null) }) }; }
      if (d.kind === 'grouped' && d.summary) throw new Error('This table holds means with their errors, not single values');
      const c = Math.floor((col - 1) / d.reps), k = (col - 1) % d.reps;
      const values = (v: Cell) => d.values.map((r, i) => (i !== row ? r : r.map((cell, j) => (j === c ? put(cell, k, v, null) : cell))));
      return { key: cellKey(row, c, k), was: d.values[row]?.[c]?.[k] ?? null, set: (v) => ({ ...d, values: values(v) }) as TableData };
    }
    case 'survival': return { key: null, was: (col === 0 ? d.time[row] : d.values[row]?.[col - 1]) ?? null, set: (v) => (col === 0 ? { ...d, time: put(d.time, row, v, null) } : { ...d, values: d.values.map((r, i) => (i === row ? put(r, col - 1, v, null) : r)) }) };
    case 'contingency': if (col === 0) return noText(); return { key: null, was: d.counts[row]?.[col - 1] ?? null, set: (v) => ({ ...d, counts: d.counts.map((r, i) => (i === row ? put(r, col - 1, v, null) : r)) }) };
    case 'parts': if (col === 0) return noText(); return { key: null, was: d.values[row] ?? null, set: (v) => ({ ...d, values: put(d.values, row, v, null) }) };
    case 'nested': {
      if (col !== 2) return noText();
      let n = 0; for (let g = 0; g < d.groups.length; g++) for (let u = 0; u < d.units[g].length; u++) { const vs = d.values[g]?.[u] ?? []; for (let r = 0; r < vs.length; r++) if (vs[r] !== null && n++ === row) {
        return { key: cellKey(g, u, r), was: vs[r], set: (v) => ({ ...d, values: d.values.map((x, i) => (i !== g ? x : x.map((y, j) => (j !== u ? y : put(y, r, v, null))))) }) };
      } }
      throw new Error(`There is no row ${row + 1}`);
    }
  }
}

export function setCell(s: Sheet, column: Ref, row: Ref, value: number | null): { patch: Partial<Sheet>; said: string } {
  const c = columnOf(s.data, column), canGrow = s.data.kind === 'column' || s.data.kind === 'multivar', r = rowOf(s.data, row, canGrow), p = place(s.data, c, r);
  return { patch: applyTableChange(s, p.set(value)), said: `${tableForR(s.data).columns[c].name}, row ${r + 1}: ${p.was ?? 'empty'} → ${value ?? 'empty'}` };
}

/** Exclude values (they stay in the table, but graphs and analyses leave them out), or include them again. Without a column, the whole row. */
export function excludeCells(s: Sheet, rows: Ref[], column: Ref | null, on: boolean): { patch: Partial<Sheet>; n: number } {
  if (!['column', 'grouped', 'xy', 'multivar', 'nested'].includes(s.data.kind)) throw new Error('Values of this kind of table cannot be excluded');
  const cols = tableForR(s.data).columns, all = cols.map((_, i) => i).filter((i) => !cols[i].text && !(s.data.kind === 'xy' && i === 0));
  const cs = column === null ? all : [columnOf(s.data, column)], set = new Set(s.excluded ?? []); let n = 0;
  for (const ref of rows) { const r = rowOf(s.data, ref); for (const c of cs) { const p = place(s.data, c, r); if (!p.key) throw new Error('X values cannot be excluded'); if (p.was === null) continue; if (set.has(p.key) !== on) n++; if (on) set.add(p.key); else set.delete(p.key); } }
  return { patch: { excluded: [...set] }, n };
}

/** A new name for a group or data set (or, failing that, for a row). */
export function renameColumn(s: Sheet, column: Ref, name: string): Partial<Sheet> {
  const names = seriesNames(s.data), low = String(column).toLowerCase();
  const i = typeof column === 'number' ? column - 1 : names.findIndex((n) => n.toLowerCase() === low);
  if (names[i] !== undefined) return applyTableChange(s, renameSeries(s.data, i, name));
  const rows = s.data.kind === 'grouped' || s.data.kind === 'contingency' ? s.data.rows : [], r = rows.findIndex((n) => n.toLowerCase() === low);
  if (r >= 0) return applyTableChange(s, renameRow(s.data, r, name));
  throw new Error(`No column called “${column}”. The columns are: ${[...names, ...rows].join(', ')}`);
}

export interface Calc { what: 'transform' | 'normalize' | 'baseline' | 'curve' | 'transpose'; how?: string; k?: number | null; x?: string | null; result?: string | null; rows?: number | null; column?: Ref | null }

/** A new table calculated from this one, with the name it gets (the same as in the windows of the Analyze menu). */
export function calculate(s: Sheet, c: Calc): { name: string; data: TableData } {
  const kind = s.data.kind, d = effectiveData(s), one = <T extends string>(v: string | undefined, list: Record<string, T>, what: string): T => { const q = list[(v ?? '').toLowerCase().trim()]; if (!q) throw new Error(`Unknown ${what} “${v}”. Use one of: ${[...new Set(Object.keys(list))].join(', ')}`); return q; };
  if ((d.kind === 'column' || d.kind === 'grouped') && d.summary) throw new Error('This table holds means with their errors. This needs the single values.');
  if (!['column', 'grouped', 'xy', 'nested', 'multivar', 'parts'].includes(kind)) throw new Error('This kind of table cannot be processed');
  const out = (name: string, t: TableData) => { const x = { ...t } as TableData & { formulas?: unknown }; delete x.formulas; return { name, data: x as TableData }; };
  switch (c.what) {
    case 'transform': {
      const how = c.how ?? '', kinds: Record<string, TransformKind> = { log10: 'log10', log: 'log10', ln: 'ln', log2: 'log2', sqrt: 'sqrt', reciprocal: 'reciprocal', '1/y': 'reciprocal', square: 'square', times: 'times', plus: 'plus', zscore: 'zscore', antilog10: 'antilog10' };
      const t = !how && c.x ? d : kinds[how.toLowerCase().trim()] ? transform(d, kinds[how.toLowerCase().trim()], c.k ?? 1) : /\bY\b/.test(how) ? formulaTransform(d, how, c.k ?? 1) : transform(d, one(how, kinds, 'transform (or a formula with Y, such as "Y * 100")'), c.k ?? 1);
      return out(`Transform of ${s.name}`, c.x ? transformX(t, one(c.x, { log10: 'log10', ln: 'ln', reciprocal: 'reciprocal' } as const, 'change of X')) : t);
    }
    case 'normalize': return out(`Normalized ${s.name}`, normalize(d, one(c.how ?? 'minmax', { minmax: 'minmax', '0-100': 'minmax', first: 'first', total: 'total', fraction: 'total' } as const, 'way to normalize')));
    case 'baseline': {
      const how = one(c.result ?? 'subtract', { subtract: 'subtract', difference: 'subtract', ratio: 'ratio', percent: 'percent' } as const, 'result');
      if (c.column !== null && c.column !== undefined) { const names = seriesNames(d), i = typeof c.column === 'number' ? c.column - 1 : names.findIndex((n) => n.toLowerCase() === String(c.column).toLowerCase()); if (names[i] === undefined) throw new Error(`No data set called “${c.column}”. They are: ${names.join(', ')}`); return out(`${s.name} minus baseline`, removeBaseline(d, 'column', how, 1, i)); }
      return out(`${s.name} minus baseline`, removeBaseline(d, (c.rows ?? 1) > 1 ? 'firstK' : 'first', how, c.rows ?? 1, 0));
    }
    case 'curve': {
      if (kind !== 'xy') throw new Error('This works on tables with X values (Along an axis)');
      const op: CurveOp = one(c.how ?? 'smooth', { smooth: 'smooth', derivative: 'derivative', slope: 'derivative', integral: 'integral', area: 'integral' } as const, 'calculation');
      return out(`${op === 'smooth' ? 'Smoothed' : op === 'derivative' ? 'Derivative of' : 'Integral of'} ${s.name}`, curveOp(d, op, Math.max(1, Math.round(c.k ?? 2))));
    }
    case 'transpose': return out(`Transpose of ${s.name}`, transpose(d));
  }
}
