// The exported data file and R script must give the results Tessera reported: every example table and many analyses
// are run through the engine, exported, run again in plain R from the exported files, and the P values compared.
import { afterAll, describe, expect, it } from 'vitest';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AnalysisRequest, Sheet, TableData } from '../src/types';
import { newSheet, sampleTable } from '../src/model/defaults';
import { analysisArgs } from '../src/model/analysisArgs';
import { graphFiles } from '../src/model/rscript';
import { tableForR } from '../src/components/Tools';
import { effectiveData } from '../src/model/extract';
import { exactGgplot } from '../src/model/rexact';
import { figureScripts } from '../src/model/rscript';
import { startModel } from '../src/model/modelSpec';

const require = createRequire(import.meta.url);
const { REngine, findRscript } = require('../engine/rbridge.cjs');
const rscript = findRscript();
const out = process.env.TESSERA_RUN_OUT ?? fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-r-'));
const engine = rscript ? new REngine({ engineDir: path.resolve('engine') }) : null;
afterAll(() => engine?.stop());

const col = sampleTable('column'), grp = sampleTable('grouped'), xy = sampleTable('xy');
const messy: TableData = { kind: 'column', groups: ['Contrôle "A", 1%', 'µM / 5', 'NA'], values: [[4.2, null, 5.1, 3.9, 4.8, 5], [6.1, 6.8, null, 7.2, 6.5], [5, 5.6, 4.9, 6.1, 5.2, 5.8]] };
const summary: TableData = { kind: 'column', groups: ['A', 'B', 'C'], values: [[10], [12], [15]], summary: { error: 'sem', err: [1, 1.1, 0.9], n: [8, 9, 7] } };
const gsum: TableData = { kind: 'grouped', rows: ['r1', 'r2'], cols: ['A', 'B'], reps: 1, rowFactor: 'Day', colFactor: 'Drug', values: [[[10], [12]], [[11], [15]]], summary: { error: 'sd', err: [[1, 2], [1.5, 2]], n: [[5, 6], [5, 6]] } };
const three: TableData = { kind: 'grouped', rows: ['M', 'F'], cols: ['WT / Veh', 'WT / Drug', 'KO / Veh', 'KO / Drug'], reps: 3, rowFactor: 'Sex', colFactor: 'x', values: [[[1, 2, 3], [2, 4, 3], [5, 6, 8], [4, 5, 9]], [[1, 3, 3], [3, 4, 6], [5, 7, 8], [6, 5, 7]]] };
const oneRow: TableData = { kind: 'grouped', rows: ['only'], cols: ['A', 'B'], reps: 5, rowFactor: '', colFactor: '', values: [[[1, 2, 3, 4, 6], [3, 4, 5, 7, 9]]] };
const line: TableData = { kind: 'xy', xName: 'Dose', x: [1, 2, 3, 4, 5, 6], series: ['a', 'b'], reps: 2, values: [[[1, 1.2], [2, 2.5]], [[2.1, 2.2], [3, null]], [[2.9, 3.3], [4.4, 4]], [[4.2, 3.8], [5, 5.6]], [[5.1, 5.2], [6, 7]], [[6, 6.4], [7.7, 8]]] };
const logit: TableData = { kind: 'xy', xName: 'Dose', x: [1, 2, 3, 4, 5, 6, 7, 8], series: ['a'], reps: 1, values: [0, 0, 1, 0, 1, 0, 1, 1].map((v) => [[v]]) };

const cases: [string, TableData, AnalysisRequest, Partial<Sheet>?, Partial<Sheet['graph']>?][] = [
  ...['unpaired_t', 'welch_t', 'paired_t', 'mann_whitney', 'wilcoxon', 'ks2', 'roc', 'bland_altman'].map((t): [string, TableData, AnalysisRequest] => [t, col, { test: t, columns: [0, 1] }]),
  ...['anova1', 'welch_anova', 'kruskal', 'rm_anova', 'friedman', 'describe', 'frequency', 'normality', 'one_sample', 'one_sample_wilcoxon'].map((t): [string, TableData, AnalysisRequest] => [t, col, { test: t }]),
  ['subset', messy, { test: 'anova1', columns: [2, 0] }],
  ['messy names', messy, { test: 'unpaired_t', columns: [0, 1] }],
  ['excluded', col, { test: 'unpaired_t', columns: [0, 1] }, { excluded: ['0:1', '1:3'] }, { type: 'bar' }],
  ['from means', summary, { test: 'anova1' }],
  ['from means t', summary, { test: 'welch_t', columns: [0, 1] }],
  ...['anova2', 'multiple_t', 'one_sample', 'normality', 'art'].map((t): [string, TableData, AnalysisRequest] => [`grouped ${t}`, grp, { test: t }]),
  ['grouped excluded', grp, { test: 'anova2' }, { excluded: ['0:0:1'] }, { type: 'bar' }],
  ['grouped paired t', three, { test: 'multiple_t', paired: true, correction: 'fdr', pairs: [[0, 3]] }],
  ['grouped rm', grp, { test: 'anova2', rm: true }], ['grouped rm reml', grp, { test: 'anova2', rm: true, rmMethod: 'reml' }, { excluded: ['0:0:1'] }],
  ['grouped rm both', grp, { test: 'anova2', rm: true, rmBoth: true }],
  ['grouped means', gsum, { test: 'anova2' }], ['three-way', three, { test: 'anova3' }], ['one row', oneRow, { test: 'paired_t', columns: [0, 1] }],
  ['nested', sampleTable('nested'), { test: 'nested' }], ['nested excluded', sampleTable('nested'), { test: 'nested' }, { excluded: ['0:0:1'] }],
  ['contingency', sampleTable('contingency'), { test: 'fisher' }], ['chi', sampleTable('contingency'), { test: 'chisq' }],
  ['survival', sampleTable('survival'), { test: 'survival' }], ['parts', sampleTable('parts'), { test: 'fraction' }],
  ['dose', xy, { test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true }, {}, { xLog: true }],
  ['dose sd', xy, { test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true, weighting: 'sd' }, {}, { xLog: true }],
  ['linear', line, { test: 'xy', analysis: 'linear' }], ['linear all', line, { test: 'xy', analysis: 'linear' }, { excluded: ['2:0:1'] }, { xyPoints: 'all', connect: true, yMin: 2, yMax: 7 }],
  ...['correlation', 'deming', 'auc', 'lowess'].map((a): [string, TableData, AnalysisRequest] => [a, line, { test: 'xy', analysis: a }]),
  ['logistic', logit, { test: 'xy', analysis: 'logistic' }],
  ...['correlation_matrix', 'pca', 'kmeans', 'hclust'].map((a): [string, TableData, AnalysisRequest] => [a, sampleTable('multivar'), { test: 'multivar', analysis: a }]),
  ['regression', sampleTable('multivar'), { test: 'multivar', analysis: 'multiple_regression', y: 0, x: [1, 2] }]
];
const all = cases.map(([name, data, analysis, extra, graph]): [string, Sheet] => { const s = newSheet(name, structuredClone(data)); return [name, { ...s, ...extra, analysis, graph: { ...s.graph, ...graph } }]; });
for (const [n, d] of [['model column', col], ['model grouped', grp], ['model nested', sampleTable('nested')]] as [string, TableData][]) { const s = newSheet(n, d); all.push([n, { ...s, analysis: startModel(s) }]); }

/** the P values Tessera reports for the main result */
const pValues = (r: any): number[] => {
  const p = r?.summary?.p ?? (r?.special === 'rm2' ? null : r?.anova_table?.find((x: any) => typeof x.p === 'number')?.p) ?? r?.rows?.find?.((x: any) => typeof x.p === 'number')?.p ?? r?.series?.[0]?.pearson?.p;
  return typeof p === 'number' ? [p] : [];
};

describe.skipIf(!rscript)('exported data and script, run again in plain R', () => {
  it.each(all)('%s', async (name, sheet) => {
    const job = analysisArgs(sheet);
    const result = job ? await engine.call(job.cmd, job.args) : (await import('../src/components/ResultsMore')).partsResult(sheet);
    const dir = path.join(out, name.replace(/\W+/g, '-')); fs.mkdirSync(dir, { recursive: true });
    const files = graphFiles({ ...sheet, result }, 'g');
    for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.content);
    const nums = (files[1].content.match(/(?<=^|,)-?\d+\.\d+(?=,|\r)/gm) ?? []).slice(0, 4);
    // the script names the data; it must not carry a copy of it
    if (nums.length === 4 && sheet.data.kind !== 'xy') expect(files[0].content).not.toContain(nums.join(', '));
    const text = execFileSync(rscript, ['--vanilla', path.join(dir, 'g.R')], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...(process.platform === 'win32' ? {} : { LC_ALL: process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8' }) }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 });
    fs.writeFileSync(path.join(dir, 'out.txt'), text);
    expect(text).not.toMatch(/Not run here/);
    expect(text).not.toMatch(/has changed/);
    expect(fs.existsSync(path.join(dir, 'g (drawn by R).pdf'))).toBe(true);
    const found = (text.match(/-?\d+\.?\d*(?:e[-+]\d+)?/g) ?? []).map(Number);
    for (const p of pValues(result)) if (p > 1e-15) expect(found.some((x) => Math.abs(x - p) <= Math.max(0.03 * p, 1e-15)), `P = ${p} printed by R`).toBe(true);
    // the same code also runs inside Tessera (code mode and the console), where d and long are already there
    for (const code of [(result as any)?.rcode, exactGgplot({ ...sheet, result })]) if (code) expect((await engine.call('run_r', { code, ...tableForR(effectiveData(sheet)) })).error ?? null).toBeNull();
  }, 120000);

  it('a figure: every panel reads its own data file', async () => {
    const sheets = all.filter(([n]) => ['anova1', 'linear', 'grouped anova2'].includes(n)).map(([, s]) => s);
    for (const s of sheets) { const j = analysisArgs(s)!; s.result = await engine.call(j.cmd, j.args); }
    const dir = path.join(out, 'figure folder'); fs.mkdirSync(dir, { recursive: true });
    const layout: any = { id: 'f', name: 'Figure 1', widthMm: 174, heightMm: 120, background: '#fff', panelLetters: true, letterSize: 10, letterStyle: 'upper', items: sheets.map((s, i) => ({ id: 'i' + i, type: 'graph', x: 4 + (i % 2) * 86, y: 4 + Math.floor(i / 2) * 58, w: 80, h: 55, sheetId: s.id })) };
    const files = figureScripts(layout, sheets, (it) => it.h);
    expect(files.filter((f) => f.name.endsWith('.csv')).length).toBe(3);
    for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.content);
    // run from another folder: the scripts find their data themselves
    execFileSync(rscript, ['--vanilla', path.join(dir, 'figure.R')], { cwd: os.tmpdir(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(process.platform === 'win32' ? {} : { LC_ALL: process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8' }) } });
  }, 120000);
});
