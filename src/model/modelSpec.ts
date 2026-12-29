// Linear, generalized linear and mixed models built by clicking (no formula typing).
// Any table can be modelled: column, grouped and nested tables are first turned into "one row per value".
import type { AnalysisRequest, Comparison, MultiVarData, Sheet, TableData } from '../types';
import { effectiveData } from './extract';

export type Family = 'gaussian' | 'lognormal' | 'gamma' | 'binomial' | 'poisson' | 'negbin';

export interface ModelSpec {
  y: string;
  family: Family;
  fixed: { name: string; category: boolean }[];
  /** 'none': effects add up; 'all': every combination interacts; 'pairs': only two-way interactions */
  interact: 'none' | 'all' | 'pairs';
  random: { group: string; slopes: string[] }[];
}

export const FAMILIES: { v: Family; title: string; sub: string; r: string }[] = [
  { v: 'gaussian', title: 'A measurement', sub: 'any number, roughly symmetric (e.g. time, %, score)', r: 'gaussian' },
  { v: 'lognormal', title: 'A positive measurement that is skewed', sub: 'analysed on the log scale (e.g. concentrations)', r: 'gaussian (log Y)' },
  { v: 'gamma', title: 'A positive, right-skewed measurement', sub: 'Gamma with a log link (e.g. latencies, durations)', r: 'Gamma(link = "log")' },
  { v: 'binomial', title: 'Yes / no', sub: 'coded 0 and 1 (e.g. responded, survived)', r: 'binomial' },
  { v: 'poisson', title: 'A count', sub: 'whole numbers (e.g. cells, entries, spikes)', r: 'poisson' },
  { v: 'negbin', title: 'A count that varies a lot', sub: 'negative binomial, for counts more spread than Poisson', r: 'negative binomial' },
];

const nm = (n: string) => (/^[A-Za-z.][A-Za-z0-9._]*$/.test(n) ? n : `\`${n}\``);

export function formulaOf(m: ModelSpec): string {
  const lhs = m.family === 'lognormal' ? `log(${nm(m.y)})` : nm(m.y);
  const f = m.fixed.map((x) => nm(x.name));
  const rhs = !f.length ? '1' : m.interact === 'all' ? f.join(' * ') : m.interact === 'pairs' && f.length > 2 ? `(${f.join(' + ')})^2` : m.interact === 'pairs' ? f.join(' * ') : f.join(' + ');
  const re = m.random.filter((r) => r.group).map((r) => `(${r.slopes.length ? `1 + ${r.slopes.map(nm).join(' + ')}` : '1'} | ${nm(r.group)})`);
  return `${lhs} ~ ${[rhs, ...re].join(' + ')}`;
}

/** what the model says, in a sentence */
export function describeModel(m: ModelSpec): string {
  const fam = FAMILIES.find((f) => f.v === m.family)!;
  const fx = m.fixed.map((x) => x.name);
  const what = fx.length ? `${fx.length > 1 && m.interact !== 'none' ? 'how ' + fx.join(' and ') + ' (and their combination)' : fx.join(' and ')} affect${fx.length === 1 ? 's' : ''}` : 'the average of';
  const rnd = m.random.filter((r) => r.group);
  const kind = rnd.length ? (m.family === 'gaussian' || m.family === 'lognormal' ? 'linear mixed model' : 'generalized linear mixed model') : (m.family === 'gaussian' || m.family === 'lognormal' ? 'linear model' : 'generalized linear model');
  return `A ${kind} of ${what} ${m.y} (${fam.title.toLowerCase()})${rnd.length ? `, allowing every ${rnd.map((r) => r.group).join(' and every ')} its own baseline${rnd.some((r) => r.slopes.length) ? ' and slope' : ''}` : ''}.`;
}

/** The table as one row per value, with its factors as text columns: what the model sees. */
export function modelTable(sheet: Sheet): MultiVarData {
  const d: TableData = effectiveData(sheet);
  if (d.kind === 'multivar') return d;
  const labels: { name: string; values: (string | null)[] }[] = []; const vals: (number | null)[] = [];
  const add = (lab: Record<string, string>, v: number | null) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return;
    for (const [k, s] of Object.entries(lab)) { let l = labels.find((x) => x.name === k); if (!l) { l = { name: k, values: [] }; labels.push(l); } l.values.push(s); }
    vals.push(v);
  };
  if (d.kind === 'column') {
    d.groups.forEach((g, gi) => (d.values[gi] ?? []).forEach((v, r) => add({ Group: g, Subject: `Row ${r + 1}` }, v)));
    return { kind: 'multivar', vars: ['Value'], values: [vals], labels };
  }
  if (d.kind === 'grouped') {
    const rf = d.rowFactor || 'Row factor', cf = d.colFactor || 'Column factor';
    d.rows.forEach((rw, r) => d.cols.forEach((c, ci) => (d.values[r]?.[ci] ?? []).forEach((v, k) => add({ [rf]: rw, [cf]: c, Subject: `${c} ${k + 1}` }, v))));
    return { kind: 'multivar', vars: ['Value'], values: [vals], labels };
  }
  if (d.kind === 'nested') {
    d.groups.forEach((g, gi) => d.units[gi].forEach((u, ui) => (d.values[gi]?.[ui] ?? []).forEach((v) => add({ Group: g, Unit: `${g}: ${u}` }, v))));
    return { kind: 'multivar', vars: ['Value'], values: [vals], labels };
  }
  return { kind: 'multivar', vars: [], values: [], labels: [] };
}

/** the outcome type that suits a column's numbers */
export function guessFamily(t: MultiVarData, y: string, current: Family = 'gaussian'): Family {
  const i = t.vars.indexOf(y); const v = (t.values[i] ?? []).filter((x): x is number => x !== null && Number.isFinite(x));
  if (v.length && v.every((x) => x === 0 || x === 1)) return 'binomial';
  return current === 'binomial' ? 'gaussian' : current;
}

/** a sensible first model for a table */
export function suggestModel(sheet: Sheet): ModelSpec {
  const t = modelTable(sheet);
  const labels = (t.labels ?? []).map((l) => l.name);
  const subj = labels.find((n) => /mouse|rat|animal|subject|id|participant|patient|unit|cell|slice/i.test(n));
  const y = t.vars[t.vars.length - 1] ?? 'Value';
  const d = sheet.data;
  const rm = (d.kind === 'grouped' && sheet.analysis?.rm) || (d.kind === 'column' && ['paired_t', 'wilcoxon', 'rm_anova', 'friedman'].includes(sheet.analysis?.test ?? ''));
  const fixed = labels.filter((n) => n !== subj && !(n === 'Subject' && !rm)).filter((n) => n !== 'Subject').map((name) => ({ name, category: true }));
  if (d.kind === 'multivar' && !fixed.length) t.vars.filter((v) => v !== y).forEach((name) => fixed.push({ name, category: false }));
  const random = d.kind === 'nested' ? [{ group: 'Unit', slopes: [] }] : rm || (subj && subj !== 'Subject') ? [{ group: subj ?? 'Subject', slopes: [] }] : [];
  return { y, family: guessFamily(t, y), fixed, interact: fixed.length > 1 && fixed.every((f) => f.category) ? 'all' : 'none', random };
}

export function modelRequest(m: ModelSpec, prev?: AnalysisRequest | null): AnalysisRequest {
  return { ...(prev ?? {}), test: 'mixed', analysis: 'mixed', modelSpec: m, formula: formulaOf(m), glmFamily: m.family } as AnalysisRequest;
}

/** a first model for a table, comparing what the graph shows (columns within each row for grouped tables) */
export function startModel(sheet: Sheet): AnalysisRequest {
  const req = modelRequest(suggestModel(sheet));
  const d = sheet.data;
  if (d.kind === 'grouped') { req.modelCompare = d.colFactor || 'Column factor'; req.modelBy = d.rowFactor || 'Row factor'; req.modelAdjust = 'sidak'; }
  return req;
}

/** engine call for a model on any table */
const rq = (s: string) => JSON.stringify(s ?? '');
/** R code that builds the model's table (`dat`) from the experiment's data (`d`, `long`) */
function modelDatCode(sheet: Sheet, t: MultiVarData, cats: number[]): string {
  const d = sheet.data;
  const factor = (n: string) => `dat[[${rq(n)}]] <- factor(dat[[${rq(n)}]], levels = unique(dat[[${rq(n)}]]))`;
  if (d.kind === 'column') { const names = (t.labels ?? []).map((l) => l.name); return `dat <- setNames(long[, c("group", "row", "value")], ${`c(${[names[0] ?? 'Group', names[1] ?? 'Subject', 'Value'].map(rq).join(', ')})`})  # one row per value`; }
  if (d.kind === 'grouped') return `dat <- data.frame(${rq(d.rowFactor || 'Row factor')} = long$row, ${rq(d.colFactor || 'Column factor')} = long$col, Subject = interaction(long$col, long$subject, drop = TRUE), Value = long$value, check.names = FALSE)`;
  if (d.kind === 'nested') return 'dat <- data.frame(Group = long$group, Unit = interaction(long$group, long$row, drop = TRUE), Value = long$value)  # one row per value';
  return ['dat <- d', ...cats.map((i) => factor(t.vars[i]) + '  # a number used as a category')].join('\n');
}

export function modelArgs(sheet: Sheet, a: AnalysisRequest) {
  const t = modelTable(sheet);
  const cats = (a.modelSpec?.fixed ?? []).filter((f) => f.category).map((f) => t.vars.indexOf(f.name)).filter((i) => i >= 0);
  return { cmd: 'multivar_test', args: { dat_code: modelDatCode(sheet, t, cats), vars: t.vars, values: t.values, analysis: 'mixed', labels: t.labels ?? [], factors: [...new Set([...(a.factors ?? []), ...cats])], formula: a.formula ?? (a.modelSpec ? formulaOf(a.modelSpec) : undefined), compare: a.modelCompare, by: a.modelBy, adjust: a.modelAdjust, family: a.glmFamily === 'lognormal' ? 'gaussian' : a.glmFamily ?? 'gaussian' } };
}

/** The model's pairwise comparisons as graph brackets, where the compared factor matches the graph's groups. */
export function modelComparisons(sheet: Sheet, r: any): { comparisons: Comparison[]; family?: string } | null {
  const d = sheet.data; const pw: any[] = Array.isArray(r?.pairwise) ? r.pairwise : [];
  if (!pw.length) return null;
  const split = (txt: string, names: string[]) => {
    for (const sep of [' - ', ' / ']) {
      const parts = txt.split(sep);
      for (let k = 1; k < parts.length; k++) {
        const x = parts.slice(0, k).join(sep).replace(/^\((.*)\)$/, '$1'), y = parts.slice(k).join(sep).replace(/^\((.*)\)$/, '$1');
        const i = names.indexOf(x), j = names.indexOf(y);
        if (i >= 0 && j >= 0) return [i, j];
      }
    }
    return null;
  };
  const make = (c: any, names: string[], wi?: number, within?: string): Comparison | null => {
    const ij = split(String(c.a), names); if (!ij) return null;
    return { a: names[ij[0]], b: names[ij[1]], ai: ij[0], bi: ij[1], wi, within, diff: c.diff ?? null, ci_low: c.ci_low ?? null, ci_high: c.ci_high ?? null, p: c.p ?? null, p_adj: c.p ?? null };
  };
  if (d.kind === 'column' && r.pairwise_factor === 'Group' && !r.pairwise_by) return { comparisons: pw.map((c) => make(c, d.groups)).filter(Boolean) as Comparison[] };
  if (d.kind === 'nested' && r.pairwise_factor === 'Group') return { comparisons: pw.map((c) => make(c, d.groups)).filter(Boolean) as Comparison[] };
  if (d.kind === 'grouped' && r.pairwise_by) {
    const rf = d.rowFactor || 'Row factor', cf = d.colFactor || 'Column factor';
    if (r.pairwise_factor === cf && r.pairwise_by === rf) return { comparisons: pw.map((c) => make(c, d.cols, d.rows.indexOf(c.by), c.by)).filter(Boolean) as Comparison[] };
    if (r.pairwise_factor === rf && r.pairwise_by === cf) return { comparisons: pw.map((c) => make(c, d.rows, d.cols.indexOf(c.by), c.by)).filter(Boolean) as Comparison[], family: 'within_cols' };
  }
  return null;
}
