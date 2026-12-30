import type { ColumnData, Sheet, TableData } from '../types';

/** Key that identifies one value in a table, used for excluding values. */
export const cellKey = (...ix: number[]) => ix.join(':');

/** The table as graphs and analyses should see it: excluded values become blank. */
export function effectiveData(sheet: Sheet): TableData {
  const ex = new Set(sheet.excluded ?? []);
  const d = sheet.data;
  if (!ex.size) return d;
  switch (d.kind) {
    case 'column':
      return { ...d, values: d.values.map((col, c) => col.map((v, r) => (ex.has(cellKey(c, r)) ? null : v))) };
    case 'grouped':
      return { ...d, values: d.values.map((row, r) => row.map((cell, c) => cell.map((v, k) => (ex.has(cellKey(r, c, k)) ? null : v)))) };
    case 'xy':
      return { ...d, values: d.values.map((row, r) => row.map((cell, s) => cell.map((v, k) => (ex.has(cellKey(r, s, k)) ? null : v)))) };
    case 'multivar':
      return { ...d, values: d.values.map((col, c) => col.map((v, r) => (ex.has(cellKey(c, r)) ? null : v))) };
    case 'nested':
      return { ...d, values: d.values.map((g, gi) => g.map((u, ui) => u.map((v, r) => (ex.has(cellKey(gi, ui, r)) ? null : v)))) };
    default:
      return d;
  }
}

export function withEffectiveData(sheet: Sheet): Sheet {
  const data = effectiveData(sheet);
  return data === sheet.data ? sheet : { ...sheet, data };
}

/** Names of the data sets that get colours on a graph. */
export function seriesNames(d: TableData): string[] {
  switch (d.kind) {
    case 'column': return d.groups;
    case 'grouped': return d.cols;
    case 'xy': return d.series;
    case 'contingency': return d.cols;
    case 'survival': return d.groups;
    case 'parts': return d.categories;
    case 'multivar': return d.vars;
    case 'nested': return d.groups;
  }
}

/** The new name of a row on the category axis (tables with two factors and tables of counts). */
export function renameRow(d: TableData, i: number, name: string): TableData {
  return d.kind === 'grouped' || d.kind === 'contingency' ? { ...d, rows: d.rows.map((x, j) => (j === i ? name : x)) } : d;
}
export function renameSeries(d: TableData, i: number, name: string): TableData {
  const r = (a: string[]) => a.map((x, j) => (j === i ? name : x));
  switch (d.kind) {
    case 'column': return { ...d, groups: r(d.groups) };
    case 'grouped': return { ...d, cols: r(d.cols) };
    case 'xy': return { ...d, series: r(d.series) };
    case 'contingency': return { ...d, cols: r(d.cols) };
    case 'survival': return { ...d, groups: r(d.groups) };
    case 'parts': return { ...d, categories: r(d.categories) };
    case 'multivar': return { ...d, vars: r(d.vars) };
    case 'nested': return { ...d, groups: r(d.groups) };
  }
}

/** Tests that run on column tables; a grouped table with one row or one data set can use them too. */
export const COLUMN_TESTS = ['unpaired_t', 'welch_t', 'paired_t', 'mann_whitney', 'wilcoxon', 'ks2', 'anova1', 'welch_anova', 'kruskal', 'describe', 'frequency',
  'normality', 'one_sample', 'one_sample_wilcoxon', 'roc', 'bland_altman', 'rm_anova', 'friedman'];

/** A grouped table with one row (its data sets are compared) or one data set (its rows are compared), seen as a
 *  column table. Each subcolumn is one subject, so paired and repeated-measures tests pair values by subcolumn. */
export function groupedAsColumns(d: TableData): { data: ColumnData; along: 'cols' | 'rows' } | null {
  if (d.kind !== 'grouped' || d.summary) return null;
  if (d.rows.length === 1) return { along: 'cols', data: { kind: 'column', groups: d.cols.map((c, i) => c || d.rows[0] || `Group ${i + 1}`), values: d.cols.map((_, c) => [...(d.values[0]?.[c] ?? [])]) } };
  if (d.cols.length === 1) return { along: 'rows', data: { kind: 'column', groups: [...d.rows], values: d.rows.map((_, r) => [...(d.values[r]?.[0] ?? [])]) } };
  return null;
}
