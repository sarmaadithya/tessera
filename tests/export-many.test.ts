import fs from 'fs';
import { expect, test } from 'vitest';
import { newSheet, sampleProject } from '../src/model/defaults';
import { planMany, safeForAll, textFiles, uniqueNames } from '../src/model/exportMany';
import { statRows, statsCsv, STAT_COLUMNS } from '../src/model/statsTable';
import { addView } from '../src/model/views';

const all = { formats: ['pdf' as const], dpi: 300, data: true, rcode: true, stats: true };

test('names are allowed everywhere and never the same', () => {
  expect(safeForAll('IL-6 / TNF: 50%?')).toBe('IL-6 - TNF- 50%-');
  expect(safeForAll('CON')).toBe('_CON'); expect(safeForAll('nul.')).toBe('_nul'); expect(safeForAll('  ')).toBe('graph'); expect(safeForAll('...')).toBe('Experiment');
  expect(safeForAll('Größe µm')).toBe('Größe µm'); expect(safeForAll('x'.repeat(200)).length).toBe(60);
  expect(uniqueNames(['A', 'a', 'A 2', 'A'])).toEqual(['A', 'a 2', 'A 2 2', 'A 3']);
});

test('every graph has its script, and all read the one data table beside them', () => {
  const s = sampleProject()[0]; const two = { ...s, ...addView(s) }; const three = { ...two, ...addView({ ...two, graph: { ...two.graph, type: 'box' } }) };
  const [e, f] = planMany([three, { ...s, id: 'other' }]);
  expect(e.graphs.map((g) => g.base)).toEqual(['Dose response - Graph 1', 'Dose response - Graph 2', 'Dose response - Graph 3']);
  expect(e.graphs[2].sheet.graph.type).toBe('box'); expect(e.graphs[0].sheet.graph.type).not.toBe('box');
  expect(f.folder).toBe('Dose response 2'); expect(f.graphs[0].base).toBe('Dose response 2');
  const files = textFiles(e, all);
  expect(files.map((x) => x.name)).toEqual(['Dose response - Tessera data.csv', 'Dose response - Graph 1.R', 'Dose response - Graph 2.R', 'Dose response - Graph 3.R']);
  for (const x of files.slice(1)) { expect(x.content).toContain('"Dose response - Tessera data.csv"'); expect(x.content).not.toContain('Graph 1 - Tessera data'); }
  expect(textFiles(e, { ...all, rcode: false }).length).toBe(1); expect(textFiles(e, { ...all, data: false }).length).toBe(4); expect(textFiles(e, { ...all, data: false, rcode: false })).toEqual([]);
});

test('the statistics table: full rows, real numbers, errors in words', () => {
  const s = newSheet('My "test", 1', sampleProject()[0].data, 'Y', { analysis: { test: 'unpaired_t' } });
  s.result = { test_label: 'Unpaired t test', summary: { stat_name: 't', stat: -5.13, df1: 14, df2: null, p: 0.000154 }, comparisons: [{ a: 'A', b: 'B', ai: 0, bi: 1, diff: -1.2, ci_low: -1.7, ci_high: -0.7, p: 0.000154, p_adj: 0.000154 }], effects: [{ name: "Cohen's d", value: -2.5, ci_low: -3, ci_high: -1 }] };
  s.extra = [{ id: 'x', analysis: { test: 'normality' }, result: null, resultError: 'Too few values', mark: { show: false, symbol: '*' } }];
  const rows = statRows([s]); for (const r of rows) expect(r.length).toBe(STAT_COLUMNS.length);
  expect(rows.map((r) => r[2])).toEqual(['Summary', 'Overall test', 'Comparison', 'Effect size', 'Summary']);
  expect(rows[1].slice(4, 7)).toEqual(['t', -5.13, 14]); expect(rows[1][12]).toBe(0.000154); expect(rows[2][3]).toBe('A vs. B'); expect(rows[4][14]).toContain('Too few values');
  const csv = statsCsv([s]); expect(csv.startsWith('\ufeff"Experiment"')).toBe(true); expect(csv).toContain('"My ""test"", 1"');
});

const shapes = process.env.TESSERA_SHAPES;
test.skipIf(!shapes)('every kind of analysis gives rows', () => {
  const o = JSON.parse(fs.readFileSync(shapes!, 'utf8')); const none: string[] = [];
  for (const [n, r] of Object.entries<any>(o)) if (r) { const s = newSheet(n, sampleProject()[0].data, 'Y', { analysis: { test: r.test ?? r.kind } }); s.result = r; const rows = statRows([s]); if (rows.length < 2) none.push(n); if (process.env.SHOW) console.log(n + '\n' + rows.slice(0, 7).map((x) => '   ' + x.slice(2).map((v) => (typeof v === 'number' ? +v.toPrecision(4) : v ?? '')).join(' | ')).join('\n')); }
  console.log('summary only:', none.join(', '));
});
