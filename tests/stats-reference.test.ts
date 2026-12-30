// Unequal groups, missing values and ties: Tessera's results against other R packages (emmeans, car, rstatix, afex).
import { expect, test } from 'vitest';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const { REngine, findRscript } = require('../engine/rbridge.cjs');
const N = null;
const R = findRscript(), have = (() => { try { return execFileSync(R, ['--vanilla', '-e', "cat(all(vapply(c('emmeans','car','rstatix','afex','jsonlite'), requireNamespace, TRUE, quietly = TRUE)))"], { stdio: ['ignore', 'pipe', 'ignore'] }).toString() === 'TRUE'; } catch { return false; } })();
const A = [4.2, 5.1, N, 4.8, 5.0, 4.4, 7.9], B = [6.1, 6.8, 5.9, N, 6.5, 6.0, 9.4], C = [5.0, 5.6, 4.9, 6.1, 5.2, 5.0, N], D = [8.1, 7.7, 9.9, 8.4, N, N, N];
const groups = [['A', A], ['B', B], ['C', C], ['D', D]].map(([name, values]) => ({ name, values }));
const RM = [[[5, 6, 7, 5.5], [6.6, 8, 7.5, 9.1]], [[4, 5.5, 6, 5.1], [9, 8.2, 10, 7.9]], [[6, 6.2, 8.8, 7], [7.5, 8.9, 7.1, 9.4]]];
const T: Record<string, [string, object]> = { unp: ['column_test', { groups, test: 'unpaired_t', columns: [0, 1] }], welch: ['column_test', { groups, test: 'welch_t', columns: [0, 3] }], paired: ['column_test', { groups, test: 'paired_t', columns: [0, 1] }], mw: ['column_test', { groups, test: 'mann_whitney', columns: [0, 2] }], wil: ['column_test', { groups, test: 'wilcoxon', columns: [0, 1] }],
 tukey: ['column_test', { groups, test: 'anova1', posthoc: 'tukey' }], dunnett: ['column_test', { groups, test: 'anova1', posthoc: 'dunnett', family: 'control', control: 0 }], bonf: ['column_test', { groups, test: 'anova1', posthoc: 'bonferroni' }], holm: ['column_test', { groups, test: 'anova1', posthoc: 'holm' }], sidak: ['column_test', { groups, test: 'anova1', posthoc: 'sidak' }], none: ['column_test', { groups, test: 'anova1', posthoc: 'none' }],
 wa: ['column_test', { groups, test: 'welch_anova' }], kw: ['column_test', { groups, test: 'kruskal' }], rm: ['column_test', { groups: groups.slice(0, 3), test: 'rm_anova' }], fr: ['column_test', { groups: groups.slice(0, 3), test: 'friedman' }], os: ['column_test', { groups, test: 'one_sample', mu: 5 }], osw: ['column_test', { groups, test: 'one_sample_wilcoxon', mu: 5 }],
 two: ['grouped_test', { rows: ['d1', 'd2', 'd3'], cols: ['wt', 'ko'], rowFactor: 'Day', colFactor: 'Geno', test: 'anova2', posthoc: 'sidak', values: [[[5, 6, 7, N], [8, 9, 7.5, 9.1]], [[4, 5.5, N, N], [9, 8.2, 10, 7.9]], [[6, 6.2, 5.8, 7], [12, 11, N, 13.4]]] }],
 rm2: ['grouped_test', { rows: ['d1', 'd2', 'd3'], cols: ['wt', 'ko'], rowFactor: 'Day', colFactor: 'Geno', test: 'anova2', rm: true, values: RM }], rm2b: ['grouped_test', { rows: ['d1', 'd2', 'd3'], cols: ['wt', 'ko'], rowFactor: 'Day', colFactor: 'Geno', test: 'anova2', rm: true, rm_both: true, values: RM }],
 cont: ['contingency_test', { rows: ['a', 'b'], cols: ['y', 'n'], counts: [[12, 5], [4, 15]], test: 'fisher' }], chi: ['contingency_test', { rows: ['a', 'b'], cols: ['y', 'n'], counts: [[12, 5], [4, 15]], test: 'chisq' }] };

test.skipIf(!have)('results match other R packages', async () => {
  const e = new REngine({ engineDir: path.join(__dirname, '..', 'engine') }); await e.start();
  const out: Record<string, unknown> = {}; for (const [k, [cmd, args]] of Object.entries(T)) out[k] = await e.call(cmd, args); e.stop();
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-ref-')), 'out.json'); fs.writeFileSync(f, JSON.stringify(out));
  const said = execFileSync(R, ['--vanilla', path.join(__dirname, 'stats-reference.R'), f], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 90000 }).toString();
  expect(said.split('\n').filter((l) => /DIFF|tessera|R  /.test(l))).toEqual([]);
  expect(said.match(/^ok/gm)?.length).toBeGreaterThan(30);
  // tied differences: the P value is approximate and is called so
  expect((out.wil as { summary: { exact: boolean } }).summary.exact).toBe(false);
}, 120000);
