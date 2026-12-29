// Every analysis on awkward data (blanks, ties, constant columns, one value, empty groups): the results, the plain summary
// and the graph never show NaN or undefined, and what cannot be run says why in words.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { newSheet } from '../src/model/defaults';
import { analysisArgs } from '../src/model/analysisArgs';
import { plainSummary } from '../src/model/plain';
import { partsResult } from '../src/components/ResultsMore';
import ResultsView from '../src/components/ResultsView';
import GraphSVG from '../src/graph/GraphSVG';
import { plainError } from '../src/model/errors';
import { EQUATIONS } from '../src/model/equations';
import type { AnalysisRequest, Sheet, TableData } from '../src/types';
const require = createRequire(import.meta.url);
const { REngine, findRscript } = require('../engine/rbridge.cjs');
const have = !!findRscript();
const engine = new REngine({ engineDir: path.join(__dirname, '..', 'engine') });
beforeAll(async () => { if (have) await engine.start(); });
afterAll(() => engine.stop());

const N = null;
const col = (groups: string[], values: (number | null)[][]): TableData => ({ kind: 'column', groups, values } as TableData);
const grp = (rows: string[], cols: string[], reps: number, values: (number | null)[][][]): TableData => ({ kind: 'grouped', rowFactor: 'Day', rows, cols, reps, values } as TableData);
const xy = (x: (number | null)[], series: string[], reps: number, values: (number | null)[][][]): TableData => ({ kind: 'xy', xName: 'Time', x, series, reps, values } as TableData);
const COL: Record<string, TableData> = {
  empty: col(['A', 'B', 'C'], [[], [], []]),
  oneEach: col(['A', 'B', 'C'], [[1], [2], [3]]),
  twoEach: col(['A', 'B', 'C'], [[1, 2], [2, 4], [3, 7]]),
  constant: col(['A', 'B', 'C'], [[5, 5, 5, 5], [5, 5, 5, 5], [5, 5, 5, 5]]),
  constantEach: col(['A', 'B', 'C'], [[1, 1, 1, 1], [2, 2, 2, 2], [3, 3, 3, 3]]),
  oneConstant: col(['A', 'B', 'C'], [[1, 1, 1, 1], [2, 3, 4, 5], [3, 1, 6, 3]]),
  emptyGroup: col(['A', 'B', 'C'], [[1, 2, 3, 4], [], [3, 5, 6, 9]]),
  blanks: col(['A', 'B', 'C'], [[1, N, 3, 4, 6, N], [N, 2, 2.5, 7, 6.1, 8], [3, 5, N, 9, 1, 2]]),
  sameDiff: col(['A', 'B', 'C'], [[1, 2, 3, 4], [2, 3, 4, 5], [4, 5, 6, 7]]),
  ties: col(['A', 'B', 'C'], [[1, 1, 2, 2, 3], [2, 2, 3, 3, 1], [1, 2, 3, 1, 2]]),
  zeros: col(['A', 'B', 'C'], [[0, 0, 0, 1], [0, 0, 0, 0], [0, 1, 0, 0]]),
  huge: col(['A', 'B', 'C'], [[1e12, 2e12, 3.3e12, 1.7e12], [1e-9, 2e-9, 3e-9, 5e-9], [-1e6, 1e6, 0, 5e5]]),
  sameNames: col(['A', 'A', ''], [[1, 2, 3, 5], [2, 4, 6, 7], [3, 5, 4, 9]]),
  oneGroup: col(['A'], [[1, 2, 3, 5]]),
  twoGroups: col(['A "x"', "B's %"], [[1, 2, 3, 5, 4.4], [2, 4, 6, 7, 5.1]])
};
const V = (f: (r: number, c: number, k: number) => number | null, R = 3, C = 2, K = 4) => Array.from({ length: R }, (_, r) => Array.from({ length: C }, (_, c) => Array.from({ length: K }, (_, k) => f(r, c, k))));
const nz = (r: number, c: number, k: number) => Math.round(100 * (2 * r + 3 * c + ((k * 7 + r * 5 + c * 3) % 11) / 3)) / 100;
const R3 = ['d1', 'd2', 'd3'], C2 = ['wt', 'ko'];
const GRP: Record<string, TableData> = {
  empty: grp(R3, C2, 4, V(() => N)),
  normal: grp(R3, C2, 4, V(nz)),
  oneRep: grp(R3, C2, 1, V(nz, 3, 2, 1)),
  constant: grp(R3, C2, 4, V(() => 5)),
  constantRow: grp(R3, C2, 4, V((r, c, k) => (r === 1 ? 4 : nz(r, c, k)))),
  sameDiffRow: grp(R3, C2, 4, V((r, c, k) => (r === 1 ? k + c : nz(r, c, k)))),
  missingCell: grp(R3, C2, 4, V((r, c, k) => (r === 1 && c === 1 ? N : nz(r, c, k)))),
  blanks: grp(R3, C2, 4, V((r, c, k) => ((r + c + k) % 5 === 0 ? N : nz(r, c, k)))),
  oneCol: grp(R3, ['wt'], 4, V(nz, 3, 1)),
  oneRow: grp(['d1'], C2, 4, V(nz, 1, 2)),
  threeWay: grp(R3, ['WT / Veh', 'WT / Drug', 'KO / Veh', 'KO / Drug'], 4, V(nz, 3, 4)),
  sameNames: grp(['d', 'd', ''], ['g', 'g'], 4, V(nz))
};
const X = [0, 1, 2, 4, 8, 16, 32];
const XY: Record<string, TableData> = {
  empty: xy(X, ['s'], 2, X.map(() => [[N, N]])),
  normal: xy(X, ['s', 't'], 2, X.map((x) => [[x * 2 + 1.1, x * 2 + 0.7], [40 - x + 0.2 * (x % 3), 39 - x]])),
  flat: xy(X, ['s', 't'], 2, X.map(() => [[3, 3], [4, 4]])),
  two: xy([1, 2], ['s'], 1, [[[1]], [[3]]]),
  one: xy([1], ['s'], 1, [[[1]]]),
  blanks: xy([1, N, 3, 4, 5, 6], ['s', 't'], 2, [[[1, N], [N, N]], [[2, 3], [1, 1]], [[4, 3], [N, N]], [[N, N], [N, N]], [[7, 6], [N, 2]], [[8, 9], [N, N]]]),
  sameX: xy([2, 2, 2, 2], ['s'], 1, [[[1]], [[2]], [[3]], [[4]]]),
  binary: xy([1, 2, 3, 4, 5, 6, 7, 8], ['s'], 1, [0, 0, 1, 0, 1, 1, 0, 1].map((v) => [[v]])),
  separated: xy([1, 2, 3, 4, 5, 6], ['s'], 1, [0, 0, 0, 1, 1, 1].map((v) => [[v]])),
  negative: xy([-3, -2, -1, 0, 1, 2], ['s'], 1, [-5, -3, 0, 1, 2, 9].map((v) => [[v]]))
};
const cont = (rows: string[], cols: string[], counts: (number | null)[][]): TableData => ({ kind: 'contingency', rows, cols, counts } as TableData);
const CONT: Record<string, TableData> = {
  empty: cont(['a', 'b'], ['y', 'n'], [[N, N], [N, N]]), normal: cont(['a', 'b'], ['y', 'n'], [[10, 5], [3, 12]]), zero: cont(['a', 'b'], ['y', 'n'], [[10, 0], [0, 12]]),
  zeroRow: cont(['a', 'b'], ['y', 'n'], [[0, 0], [3, 12]]), zeroCol: cont(['a', 'b'], ['y', 'n'], [[3, 0], [4, 0]]), big: cont(['a', 'b', 'c'], ['x', 'y', 'z'], [[10, 5, 2], [3, 12, 9], [N, 4, 5]]), oneRow: cont(['a'], ['y', 'n'], [[4, 5]]), decimals: cont(['a', 'b'], ['y', 'n'], [[1.5, 2], [3, 4]])
};
const surv = (groups: string[], time: (number | null)[], values: (0 | 1 | null)[][]): TableData => ({ kind: 'survival', groups, time, values } as TableData);
const SURV: Record<string, TableData> = {
  empty: surv(['a', 'b'], [N, N], [[N, N], [N, N]]), normal: surv(['a', 'b'], [3, 5, 6, 8, 9, 12, 4, 4], [[1, N], [1, N], [0, N], [N, 1], [N, 1], [N, 0], [N, 1], [1, N]]),
  allCensored: surv(['a', 'b'], [3, 5, 6, 8], [[0, N], [0, N], [N, 0], [N, 0]]), oneCensored: surv(['a', 'b'], [3, 5, 6, 8], [[1, N], [1, N], [N, 0], [N, 0]]), oneGroup: surv(['a'], [3, 5, 6, 8], [[1], [1], [0], [1]]), emptyGroup: surv(['a', 'b'], [3, 5, 6, 8], [[1, N], [1, N], [0, N], [1, N]]), three: surv(['a', 'b', 'c'], [3, 5, 6, 8, 2, 9], [[1, N, N], [1, N, N], [N, 1, N], [N, 0, N], [N, N, 1], [N, N, 1]])
};
const nested = (values: (number | null)[][][]): TableData => ({ kind: 'nested', groups: values.map((_, i) => `g${i + 1}`), units: values.map((g) => g.map((_, i) => `u${i + 1}`)), values } as TableData);
const NEST: Record<string, TableData> = {
  empty: nested([[[], []], [[], []]]), normal: nested([[[1, 2, 3], [2, 3, 5]], [[4, 5, 7], [5, 6, 9]]]), constant: nested([[[1, 1], [1, 1]], [[1, 1], [1, 1]]]), oneUnit: nested([[[1, 2, 3]], [[4, 5, 7]]]), oneValue: nested([[[1], [2], [4]], [[4], [5], [9]]]), emptyUnit: nested([[[1, 2, 3], []], [[4, 5, 7], [5, 6, 9]]]), three: nested([[[1, 2, 3], [2, 3, 5]], [[4, 5, 7], [5, 6, 9]], [[1, 5, 7], [2, 6, 9]]])
};
const mv = (vars: string[], values: (number | null)[][], labels: unknown[] = []): TableData => ({ kind: 'multivar', vars, values, labels } as TableData);
const MV: Record<string, TableData> = {
  empty: mv(['a', 'b', 'c'], [[], [], []]), normal: mv(['a', 'b', 'c'], [[1, 2, 3, 4, 5, 7, 6, 9], [2, 1, 4, 3, 6, 5, 9, 8], [0, 1, 0, 1, 1, 0, 1, 1]]), constant: mv(['a', 'b', 'c'], [[1, 2, 3, 4, 5, 6], [2, 2, 2, 2, 2, 2], [0, 1, 0, 1, 1, 0]]),
  blanks: mv(['a', 'b', 'c'], [[1, N, 3, 4, 5, 7, 6, 9], [2, 1, N, 3, 6, 5, 9, 8], [0, 1, 0, 1, N, 0, 1, 1]]), few: mv(['a', 'b', 'c'], [[1, 2], [2, 1], [3, 5]]), collinear: mv(['a', 'b', 'c'], [[1, 2, 3, 4, 5, 6], [2, 4, 6, 8, 10, 12], [0, 1, 0, 1, 1, 0]]), oneVar: mv(['a'], [[1, 2, 3, 4]])
};
const c01 = { columns: [0, 1] };
const A: [string, Record<string, TableData>, AnalysisRequest[]][] = [
  ['column', COL, [
    ...['unpaired_t', 'welch_t', 'paired_t', 'mann_whitney', 'wilcoxon', 'ks2', 'roc', 'bland_altman'].map((test) => ({ test, ...c01 })),
    ...['tukey', 'dunnett', 'newman_keuls', 'holm_sidak', 'sidak', 'bonferroni', 'none'].map((posthoc) => ({ test: 'anova1', posthoc, family: posthoc === 'dunnett' ? 'control' : 'all' })),
    { test: 'anova1', posthoc: 'sidak', family: 'all', pairs: [[0, 1]] }, { test: 'welch_anova', posthoc: 'games_howell' }, { test: 'welch_anova', posthoc: 'tamhane' }, { test: 'kruskal', posthoc: 'dunn' }, { test: 'kruskal', posthoc: 'holm' },
    ...['tukey', 'paired_holm', 'paired_bonferroni', 'holm_sidak', 'sidak', 'bonferroni', 'none'].map((posthoc) => ({ test: 'rm_anova', posthoc, family: 'all' })), { test: 'friedman', posthoc: 'dunn' },
    { test: 'describe' }, { test: 'frequency' }, { test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'], lognormal: true }, { test: 'one_sample', mu: 0 }, { test: 'one_sample_wilcoxon', mu: 1 }] as AnalysisRequest[]],
  ['grouped', GRP, [
    ...['sidak', 'tukey', 'holm_sidak', 'bonferroni', 'none'].map((posthoc) => ({ test: 'anova2', posthoc, family: 'within_rows' })), { test: 'anova2', posthoc: 'tukey', family: 'within_cols' }, { test: 'anova2', rm: true, posthoc: 'sidak' }, { test: 'anova2', rm: true, rmMethod: 'reml', posthoc: 'sidak' }, { test: 'anova2', rm: true, rmBoth: true, posthoc: 'sidak' },
    { test: 'multiple_t' }, { test: 'multiple_t', paired: true }, { test: 'multiple_t', paired: true, nonparametric: true }, { test: 'multiple_t', nonparametric: true, correction: 'fdr' }, { test: 'art' }, { test: 'art', rm: true }, { test: 'art', rm: true, rmBoth: true },
    { test: 'one_sample', mu: 0 }, { test: 'one_sample_wilcoxon', mu: 0 }, { test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'] }, { test: 'anova3' }] as AnalysisRequest[]],
  ['xy', XY, [...['linear', 'correlation', 'deming', 'logistic', 'lowess', 'auc'].map((analysis) => ({ test: 'xy', analysis })), ...(process.env.TESSERA_EDGE_OUT ? EQUATIONS : EQUATIONS.filter((_, i) => i % 4 === 0)).map((e) => ({ test: 'xy', analysis: 'nonlinear', model: e.v }))] as AnalysisRequest[]],
  ['contingency', CONT, [{ test: 'fisher' }, { test: 'chisq' }, { test: 'chisq', yates: true }]],
  ['survival', SURV, [{ test: 'survival' }]],
  ['nested', NEST, [{ test: 'nested' }]],
  ['multivar', MV, [{ test: 'multivar', analysis: 'correlation_matrix' }, { test: 'multivar', analysis: 'correlation_matrix_s' }, { test: 'multivar', analysis: 'multiple_regression', y: 0, x: [1, 2] }, { test: 'multivar', analysis: 'logistic', y: 2, x: [0, 1] }, { test: 'multivar', analysis: 'pca' }, { test: 'multivar', analysis: 'kmeans', k: 2 }, { test: 'multivar', analysis: 'hclust' }]],
  ['parts', { empty: { kind: 'parts', categories: ['a', 'b'], values: [N, N] } as TableData, normal: { kind: 'parts', categories: ['a', 'b'], values: [3, 5] } as TableData, negative: { kind: 'parts', categories: ['a', 'b'], values: [-3, 5] } as TableData }, [{ test: 'fraction' }]]
];
const only = process.env.TESSERA_EDGE; // e.g. "column"
const out = process.env.TESSERA_EDGE_OUT;
const BAD = /\b(NaN|undefined|Infinity|\[object)\b/;
const said = (t: string) => t.replace(/\(R’s message: [^)]*(\([^)]*\)[^)]*)*\)/g, '');
for (const [kind, sets, analyses] of A) {
  if (only && only !== kind) continue;
  test.skipIf(!have)(`${kind} tables with awkward data`, async () => {
    const problems: string[] = []; const errors = new Map<string, string[]>();
    for (const [name, data] of Object.entries(sets)) for (const a of analyses) {
      const s: Sheet = newSheet('T', JSON.parse(JSON.stringify(data)), 'Y', { analysis: a });
      const at = `${name} / ${[a.test, a.analysis, a.model, a.posthoc, a.paired && 'paired', a.nonparametric && 'np', a.rm && 'rm', a.rmBoth && 'both', a.rmMethod].filter(Boolean).join(' ')}`;
      const job = analysisArgs(s);
      try { s.result = job ? await engine.call(job.cmd, job.args) : partsResult(s); } catch (e) { s.resultError = plainError((e as Error).message); errors.set(s.resultError, [...(errors.get(s.resultError) ?? []), at]); }
      const show = (what: string, f: () => string) => { try { const m = said(f()).replace(/<pre[\s\S]*?<\/pre>|<textarea[\s\S]*?<\/textarea>/g, '').match(new RegExp(`.{0,60}${BAD.source}.{0,30}`)); if (m) problems.push(`${at}: ${what} shows ${m[0]}`); } catch (e) { problems.push(`${at}: ${what} fails: ${(e as Error).message}`); } };
      show('summary', () => { const p = plainSummary(s.result, s.resultError); return [p.headline, ...p.lines].join(' | '); });
      show('results', () => renderToStaticMarkup(<ResultsView sheet={s} running={false} onChangeAnalysis={() => {}} onRun={() => {}} />));
      show('graph', () => renderToStaticMarkup(<GraphSVG sheet={s} forExport />));
    }
    if (out) fs.appendFileSync(out, `## ${kind}\n${problems.join('\n')}\n--- errors\n${[...errors].map(([e, l]) => `${e.replace(/\n/g, ' ')}   <= ${l.length}: ${l.slice(0, 4).join('; ')}`).join('\n')}\n`);
    else expect(problems).toEqual([]);
  }, 600000);
}
