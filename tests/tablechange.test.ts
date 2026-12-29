// Deleting, moving and renaming columns or rows must take everything along that refers to them
import { expect, it } from 'vitest';
import { newSheet, sampleTable } from '../src/model/defaults';
import { applyTableChange, swapped, without } from '../src/model/tableChange';
import { moveFormula, recalc } from '../src/model/formula';
import { effectiveData, renameSeries } from '../src/model/extract';
import type { ColumnData, GroupedData, Sheet } from '../src/types';

const col = (): Sheet => {
  const s = newSheet('x', sampleTable('column'));
  return { ...s, excluded: ['0:1', '2:3'], analysis: { test: 'anova1', posthoc: 'dunnett', control: 2, pairs: [[0, 2], [1, 2]], columns: [0, 1, 2] },
    graph: { ...s.graph, pointOverrides: { '2:0': { color: '#f00' } }, barOverrides: { '1:0': { fill: '#0f0' } }, colorOverrides: { 'Drug 5 mg/kg': '#123456' }, seriesOrder: ['Drug 5 mg/kg', 'Vehicle', 'Drug 1 mg/kg'] } };
};
it('deleting a column', () => {
  const s = col(), d = s.data as ColumnData, m = without(3, 0);
  const n = { ...s, ...applyTableChange(s, { ...d, groups: d.groups.slice(1), values: d.values.slice(1) }, { sets: m }) };
  expect(n.excluded).toEqual(['1:3']);
  expect((effectiveData(n) as ColumnData).values[1][3]).toBeNull();
  expect(n.analysis).toMatchObject({ control: 1, pairs: [[0, 1]], columns: [0, 1] });
  expect(n.graph.pointOverrides).toEqual({ '1:0': { color: '#f00' } });
  expect(n.graph.barOverrides).toEqual({ '0:0': { fill: '#0f0' } });
});
it('moving a column', () => {
  const s = col(), d = s.data as ColumnData;
  const n = applyTableChange(s, { ...d, groups: [d.groups[1], d.groups[0], d.groups[2]], values: [d.values[1], d.values[0], d.values[2]] }, { sets: swapped(3, 0, 1) });
  expect(n.excluded).toEqual(['1:1', '2:3']);
  expect(n.analysis).toMatchObject({ control: 2, pairs: [[1, 2], [0, 2]], columns: [1, 0, 2] });
});
it('renaming a data set, in every graph of the table', () => {
  const s = col(); s.views = [{ name: 'a', graph: s.graph }, { name: 'b', graph: s.graph }];
  const n = applyTableChange(s, renameSeries(s.data, 2, 'High'));
  expect(n.graph!.colorOverrides).toEqual({ High: '#123456' });
  expect(n.graph!.seriesOrder).toEqual(['High', 'Vehicle', 'Drug 1 mg/kg']);
  expect(n.views![1].graph.colorOverrides).toEqual({ High: '#123456' });
  // a name another data set already has is left alone, so the two never swap styles
  expect(applyTableChange(s, renameSeries(s.data, 0, 'Drug 5 mg/kg')).graph!.colorOverrides).toEqual({ 'Drug 5 mg/kg': '#123456' });
});
it('deleting a row of a Two factors table', () => {
  const s = newSheet('g', sampleTable('grouped')), d = s.data as GroupedData;
  s.excluded = ['0:1:2', '3:0:0']; s.graph.barOverrides = { '1:3': { fill: '#f00' } }; s.analysis = { test: 'multiple_t', pairs: [[0, 1]] };
  const n = applyTableChange(s, { ...d, rows: d.rows.slice(1), values: d.values.slice(1) }, { rows: without(4, 0) });
  expect(n.excluded).toEqual(['2:0:0']); expect(n.graph!.barOverrides).toEqual({ '1:2': { fill: '#f00' } }); expect(n.analysis!.pairs).toEqual([[0, 1]]);
  // one data set: column tests compare the rows
  const one: Sheet = { ...s, data: { ...d, cols: ['A'], values: d.values.map((r) => [r[0]]) }, analysis: { test: 'anova1', control: 2 } };
  expect(applyTableChange(one, { ...(one.data as GroupedData), rows: d.rows.slice(1), values: (one.data as GroupedData).values.slice(1) }, { rows: without(4, 0) }).analysis!.control).toBe(1);
});
it('formulas follow their columns', () => {
  const names = ['Weight', 'Dose', 'Ratio'];
  expect(moveFormula('= B / A * 100', names, (i) => [1, 0, 2][i])).toBe('= A / B * 100');
  expect(moveFormula('= COLMEAN(B) + LAG(A) + PI + IF([Dose] = "A", B, NA)', names, (i) => (i === 0 ? null : i - 1))).toBe('= COLMEAN(A) + LAG([Weight (deleted)]) + PI + IF([Dose] = "A", A, NA)');
  expect(moveFormula('= [Dose] / 2', names, (i) => i, { from: 'Dose', to: 'mg' })).toBe('= [mg] / 2');
  const r = recalc({ kind: 'column', groups: ['b', 'c'], values: [[1, 2], []], formulas: [null, '= [a (deleted)] * 2'] } as ColumnData);
  expect(r.errors[1]).toContain('There is no column');
});
