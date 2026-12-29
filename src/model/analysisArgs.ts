// Turns a sheet's analysis choice into an R engine call.
import type { Sheet } from '../types';
import { columnGroups } from './defaults';
import { COLUMN_TESTS, effectiveData, groupedAsColumns } from './extract';
import { modelArgs } from './modelSpec';
import { groupedDatCode, columnRefs, FROM_SUMMARY, xyColumns } from './dataRefs';

export function analysisKey(s: Sheet) {
  return s.analysis ? JSON.stringify([s.data, s.analysis, s.excluded ?? []]) : '';
}

/** n values with exactly the given mean and SD. Parametric tests (t tests, ANOVA, Tukey, …) depend only on the
 *  means, SDs and Ns, so running them on these values gives exactly the results computed from the summary. */
export function synthetic(mean: number | null, err: number | null, kind: 'sd' | 'sem', n: number | null): number[] {
  if (mean === null || n === null || !Number.isFinite(mean) || !Number.isFinite(n) || n < 1) return [];
  const N = Math.round(n);
  const sd = err === null || !Number.isFinite(err) ? 0 : kind === 'sd' ? err : err * Math.sqrt(N);
  if (N === 1) return [mean];
  const z = Array.from({ length: N }, (_, i) => i - (N - 1) / 2);
  const sz = Math.sqrt(z.reduce((a, b) => a + b * b, 0) / (N - 1));
  return z.map((v) => mean + (sd * v) / sz);
}

export function analysisArgs(s: Sheet): { cmd: string; args: unknown } | null {
  const a = s.analysis!;
  let d = effectiveData(s);
  // tables entered as mean, SD/SEM and N
  if (d.kind === 'column' && d.summary) { const sm = d.summary; d = { ...d, summary: undefined, values: d.groups.map((_, i) => synthetic(d.kind === 'column' ? (d.values[i]?.[0] ?? null) : null, sm.err[i] ?? null, sm.error, sm.n[i] ?? null)) }; }
  if (d.kind === 'grouped' && d.summary) { const sm = d.summary, g = d; d = { ...g, summary: undefined, reps: 1, values: g.values.map((row, r) => row.map((cell, c) => synthetic(cell?.[0] ?? null, sm.err[r]?.[c] ?? null, sm.error, sm.n?.[r]?.[c] ?? null))) }; }
  const fromSummary = !!((s.data.kind === 'column' || s.data.kind === 'grouped') && s.data.summary);
  // linear / generalized / mixed models work on any table, as one row per value
  if ((a.test === 'mixed' && d.kind !== 'multivar') || (d.kind === 'multivar' && a.analysis === 'mixed' && a.modelSpec)) return modelArgs(s, a);
  // a grouped table with one row or one data set can be analysed like a column table (one-sample, paired, RM…)
  const src = effectiveData(s); // the table as R code sees it, for the code shown with the result
  const asCol = COLUMN_TESTS.includes(a.test) ? groupedAsColumns(d) : null;
  if (asCol) d = asCol.data;
  switch (d.kind) {
    case 'column':
      return { cmd: 'column_test', args: { groups: columnGroups(d).map((g, i, all) => ({ ...g, ref: columnRefs(src, all.length)[i] })), has_long: src.kind === 'column' && !src.summary && new Set(src.groups).size === src.groups.length, ref_setup: fromSummary ? FROM_SUMMARY : undefined, test: a.test, posthoc: a.posthoc, family: a.family, columns: a.columns, control: a.control, sphericity: a.sphericity, mu: a.mu, tests: a.tests, lognormal: a.lognormal, pairs: a.pairs, from_summary: fromSummary } };
    case 'grouped':
      return { cmd: 'grouped_test', args: { rows: d.rows, cols: d.cols, values: d.values, rowFactor: d.rowFactor?.trim() || 'Row factor', colFactor: d.colFactor?.trim() || 'Column factor', posthoc: a.posthoc, family: a.family, test: a.test, rm: a.rm, rm_method: a.rmMethod, rm_both: a.rmBoth, sphericity: a.sphericity, correction: a.correction, welch: a.welch, paired: a.paired, nonparametric: a.nonparametric, pairs: a.pairs, mu: a.mu, tests: a.tests, lognormal: a.lognormal, from_summary: fromSummary, dat_code: groupedDatCode(src) } };
    case 'xy':
      return { cmd: 'xy_test', args: { x: d.x, x_col: d.xName || 'x', series: d.series.map((name, i) => ({ name, cols: xyColumns(src, i), values: d.values.map((row) => row[i] ?? []) })), analysis: a.analysis ?? 'linear', model: a.model, xLog: a.xLog, unknowns: a.unknowns, baseline: a.baseline,
        equation: a.equation, eqStarts: a.eqStarts, constraints: a.constraints, weighting: a.weighting, compare: a.compare } };
    case 'contingency':
      return { cmd: 'contingency_test', args: { rows: d.rows, cols: d.cols, counts: d.counts, test: a.test, yates: a.yates } };
    case 'survival':
      return { cmd: 'survival_test', args: { groups: d.groups, time: d.time, values: d.values } };
    case 'nested':
      return { cmd: 'nested_test', args: { groups: d.groups.map((name, gi) => ({ name, units: d.units[gi].map((u, ui) => ({ name: u, values: d.values[gi]?.[ui] ?? [] })) })) } };
    case 'multivar': {
      const spearman = a.analysis === 'correlation_matrix_s';
      return { cmd: 'multivar_test', args: { vars: d.vars, values: d.values, analysis: spearman ? 'correlation_matrix' : a.analysis ?? 'correlation_matrix', method: spearman ? 'spearman' : 'pearson', y: a.y, x: a.x, k: a.k,
        labels: d.labels ?? [], factors: a.factors ?? d.factors ?? [], formula: a.formula, family: a.glmFamily ?? 'gaussian' } };
    }
    case 'parts':
      return null; // computed locally
  }
}

