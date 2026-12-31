// Every analysis of one or more experiments as a single table with one result per row: overall tests, effects, comparisons,
// groups, fitted values. Numbers are kept in full, so the table can be sorted, filtered and used in Excel or R.
import type { Sheet } from '../types';
import { allSlots } from './slots';
import { plainSummary } from './plain';
import { testTitle } from '../components/ResultsView';

export const STAT_COLUMNS = ['Experiment', 'Analysis', 'Part', 'Name', 'Statistic', 'Statistic value', 'DF 1', 'DF 2', 'Estimate of', 'Estimate', '95% CI low', '95% CI high', 'P', 'Adjusted P', 'In words'] as const;
export type StatRow = (string | number | null)[];

type Part = { part: string; name?: string; stat?: string | null; value?: unknown; df1?: unknown; df2?: unknown; what?: string | null; est?: unknown; lo?: unknown; hi?: unknown; p?: unknown; adj?: unknown; words?: string };
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const list = (x: unknown): any[] => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** the numbers of one result */
function parts(r: any): Part[] {
  const out: Part[] = [], add = (p: Part) => out.push(p), s = r.summary;
  if (s) add({ part: 'Overall test', stat: s.stat_name, value: s.stat, df1: s.df1, df2: s.df2, p: s.p });
  if (r.special === 'ks2') add({ part: 'Overall test', name: `${r.a} vs. ${r.b}`, stat: 'D', value: r.D, p: r.p });
  if (r.special === 'roc') add({ part: 'Overall test', name: `${r.patients} vs. ${r.controls}`, what: 'Area under the ROC curve', est: r.auc, lo: r.ci_low, hi: r.ci_high, p: r.p });
  if (r.special === 'bland_altman') {
    add({ part: 'Agreement', name: `${r.a} and ${r.b}`, what: 'Bias', est: r.bias });
    add({ part: 'Agreement', name: `${r.a} and ${r.b}`, what: 'Lower 95% limit of agreement', est: r.loa_low });
    add({ part: 'Agreement', name: `${r.a} and ${r.b}`, what: 'Upper 95% limit of agreement', est: r.loa_high });
  }
  if (r.analysis === 'multiple_regression') add({ part: 'Overall test', name: `${r.y}`, stat: 'F', value: r.F, df1: r.df1, df2: r.df2, what: 'R²', est: r.r2, p: r.p });
  // an ANOVA's effects; in a one-way ANOVA the only effect is the overall test already given
  const errDf = r.df_resid ?? list(r.anova_table).find((x) => num(x.F) === null && /resid|within|error/i.test(String(x.source)))?.df;
  if (!s) for (const x of list(r.anova_table)) if (num(x.F) !== null) add({ part: 'Effect', name: x.source, stat: 'F', value: x.F, df1: x.df, df2: x.df2 ?? errDf, p: x.p });
  for (const x of list(r.terms)) add({ part: 'Effect', name: x.term, stat: num(x.F) !== null ? 'F' : num(x.chisq) !== null ? 'Chi-square' : null, value: x.F ?? x.chisq, df1: x.df1 ?? x.df, df2: x.df2, p: x.p });
  for (const x of list(r.coefficients)) add({ part: 'Coefficient', name: x.name, stat: num(x.t ?? x.stat) !== null ? (num(x.t) !== null ? 't' : 't or z') : null, value: x.t ?? x.stat, df1: x.df, what: 'Coefficient', est: x.estimate, lo: x.ci_low, hi: x.ci_high, p: x.p });
  for (const x of list(r.comparisons)) {
    const t = num(x.t) !== null ? 't' : num(x.z) !== null ? 'z' : null;
    add({ part: 'Comparison', name: `${x.within ? `${x.within}: ` : ''}${x.a} vs. ${x.b}`, stat: t, value: x.t ?? x.z, df1: x.df, what: r.diff_label ?? 'Difference', est: x.diff, lo: x.ci_low, hi: x.ci_high, p: x.p, adj: x.p_adj });
  }
  for (const x of list(r.pairwise)) add({ part: 'Comparison', name: `${x.by ? `${x.by}: ` : ''}${String(x.a).split(' - ').map((q) => q.replace(/^\((.*)\)$/, '$1')).join(' vs. ')}`, what: r.ratio ? 'Ratio' : 'Difference', est: x.diff, lo: x.ci_low, hi: x.ci_high, adj: x.p });
  if (r.special === 'one_sample' || r.special === 'normality') for (const x of list(r.rows)) add({ part: 'Group', name: x.name, stat: x.stat_name, value: x.stat, df1: x.df, ...(r.special === 'one_sample' ? { what: `Difference from ${r.mu ?? 0}`, est: x.diff, lo: x.ci_low, hi: x.ci_high } : {}), p: x.p });
  if (r.special === 'describe') for (const x of list(r.rows)) for (const [k, w] of [['n', 'N'], ['mean', 'Mean'], ['sd', 'SD'], ['sem', 'SEM'], ['median', 'Median'], ['min', 'Minimum'], ['max', 'Maximum']]) add({ part: 'Group', name: x.name, what: w, est: x[k], ...(k === 'mean' ? { lo: x.ci_low, hi: x.ci_high } : {}) });
  for (const x of list(r.medians)) add({ part: 'Group', name: x.name, what: 'Median survival', est: x.median, lo: x.ci_low, hi: x.ci_high });
  if (r.hazard_ratio) add({ part: 'Comparison', name: r.hazard_ratio.label, what: 'Hazard ratio', est: r.hazard_ratio.estimate, lo: r.hazard_ratio.ci_low, hi: r.hazard_ratio.ci_high });
  // curves, lines and correlations: one set of rows for each data set
  for (const x of list(r.series)) {
    for (const [k, w, st] of [['pearson', 'Pearson r', 'r'], ['spearman', 'Spearman r', 'r']]) if (x[k]) add({ part: 'Correlation', name: x.name, what: w, est: x[k][st], lo: x[k].ci_low, hi: x[k].ci_high, p: x[k].p });
    if (num(x.F) !== null || (num(x.p) !== null && x.params)) add({ part: 'Fit', name: x.name, stat: num(x.F) !== null ? 'F' : null, value: x.F, df1: num(x.F) !== null ? 1 : null, df2: x.df, p: x.p });
    if (num(x.r2) !== null) add({ part: 'Fit', name: x.name, what: 'R²', est: x.r2 });
    for (const q of list(x.params)) add({ part: 'Fit', name: x.name, what: q.name, est: q.estimate, lo: q.ci_low, hi: q.ci_high });
    if (num(x.total) !== null) add({ part: 'Fit', name: x.name, what: 'Area under the curve', est: x.total });
  }
  for (const [k, x] of Object.entries((r.comparison ?? {}) as Record<string, any>)) if (x && num(x.F) !== null) add({ part: 'Comparison', name: `${cap(k)} of the data sets`, stat: 'F', value: x.F, df1: x.df1, df2: x.df2, p: x.p });
  if (r.analysis === 'correlation_matrix') list(r.vars).forEach((a, i) => list(r.vars).forEach((b, j) => { if (j > i) add({ part: 'Correlation', name: `${a} and ${b}`, what: 'r', est: r.r?.[i]?.[j], p: r.p?.[i]?.[j] }); }));
  if (r.analysis === 'pca') list(r.pct).forEach((v, i) => add({ part: 'Component', name: `PC${i + 1}`, what: '% of variance', est: v }));
  for (const x of list(r.effects)) add({ part: 'Effect size', what: x.name, est: x.value ?? x.estimate, lo: x.ci_low, hi: x.ci_high });
  return out;
}

export function statRows(sheets: Sheet[], names?: Map<string, string>): StatRow[] {
  const rows: StatRow[] = [];
  for (const s of sheets) for (const l of allSlots(s)) {
    if (!l.analysis) continue;
    const r = l.result as any, label = r?.test_label ?? testTitle(l.analysis.test);
    const plain = plainSummary(r, l.resultError);
    const row = (p: Part): StatRow => [names?.get(s.id) ?? s.name, label, p.part, p.name ?? null, p.stat ?? null, num(p.value), num(p.df1), num(p.df2), num(p.est) === null ? null : p.what ?? null, num(p.est), num(p.lo), num(p.hi), num(p.p), num(p.adj), p.words ?? null];
    rows.push(row({ part: 'Summary', words: [plain.headline, ...(l.resultError ? plain.lines : [])].join(' ') }));
    if (r && !l.resultError) for (const p of parts(r)) rows.push(row(p));
  }
  return rows;
}

/** The table as a CSV file that Excel and R open directly. */
export function statsCsv(sheets: Sheet[], names?: Map<string, string>): string {
  const cell = (v: string | number | null) => (v === null ? '' : typeof v === 'number' ? String(v) : `"${v.replace(/"/g, '""')}"`);
  return '\ufeff' + [[...STAT_COLUMNS] as StatRow, ...statRows(sheets, names)].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
