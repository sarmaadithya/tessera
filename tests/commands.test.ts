import { expect, test } from 'vitest';
import { calculate, columnOf, excludeCells, renameColumn, rowOf, setCell } from '../src/model/commands';
import { newSheet, sampleTable } from '../src/model/defaults';
import { effectiveData } from '../src/model/extract';
import { tableForR } from '../src/components/Tools';
import type { Sheet, TableKind } from '../src/types';

const kinds: TableKind[] = ['column', 'grouped', 'xy', 'contingency', 'survival', 'parts', 'multivar', 'nested'];
const cells = (s: Sheet, eff = false) => tableForR(eff ? effectiveData(s) : s.data).columns.map((c) => c.values);

test.each(kinds)('%s: a value set by name and row is the one the data frame shows, and nothing else changes', (k) => {
  const s = newSheet('T', sampleTable(k)); const before = cells(s), cols = tableForR(s.data).columns;
  cols.forEach((c, i) => { if (c.text) { expect(() => setCell(s, i + 1, 1, 5)).toThrow(/names/); return; }
    const r = Math.min(1, c.values.length - 1), after = cells({ ...s, ...setCell(s, c.name, r + 1, 0.123).patch });
    before.forEach((v, j) => v.forEach((x, q) => expect(after[j][q], `${c.name} ${j}:${q}`).toBe(j === i && q === r ? 0.123 : x))); });
});
test.each(['column', 'grouped', 'xy', 'multivar'] as TableKind[])('%s: excluding leaves out exactly that value, including brings it back', (k) => {
  const s = newSheet('T', sampleTable(k)); const cols = tableForR(s.data).columns; let i = cols.findIndex((c) => !c.text); if (k === 'xy') i++;
  const e = excludeCells(s, [2], cols[i].name, true); expect(e.n).toBe(1); const x = { ...s, ...e.patch };
  cells(s).forEach((v, j) => v.forEach((q, r) => expect(cells(x, true)[j][r]).toBe(j === i && r === 1 ? null : q)));
  expect(excludeCells(x, [2], null, false).patch.excluded).toEqual([]);
});
test('names, numbers and mistakes', () => {
  const g = newSheet('T', sampleTable('grouped')).data; expect(rowOf(g, 'day 2')).toBe(1); expect(columnOf(g, 'wild type_1')).toBe(1); expect(() => columnOf(g, 'Nope')).toThrow(/The columns are/); expect(() => rowOf(g, 99)).toThrow(/no row 99/i); expect(() => rowOf(g, 0)).toThrow();
  const c = newSheet('T', sampleTable('column')); const n = (c.data as any).values[0].length; expect((setCell(c, 1, n + 1, 7).patch.data as any).values[0][n]).toBe(7); expect(() => setCell(c, 1, n + 5, 7)).toThrow();
  const r = renameColumn(c, 1, 'Saline'); expect((r.data as any).groups[0]).toBe('Saline'); expect(() => excludeCells(newSheet('T', sampleTable('survival')), [1], null, true)).toThrow(/cannot be excluded/);
});
test('calculations give the same tables as the windows of the Analyze menu', () => {
  const s = newSheet('T', { kind: 'column', groups: ['A', 'B'], values: [[1, 10, 100], [2, 4, 8]] }), v = (c: Parameters<typeof calculate>[1]) => (calculate(s, c).data as any).values;
  expect(v({ what: 'transform', how: 'log10' })[0]).toEqual([0, 1, 2]); expect(v({ what: 'transform', how: 'Y * 100 / K', k: 50 })[1]).toEqual([4, 8, 16]); expect(v({ what: 'transform', how: 'times', k: 2 })[1]).toEqual([4, 8, 16]);
  expect(v({ what: 'baseline', result: 'percent' })[0]).toEqual([100, 1000, 10000]); expect(v({ what: 'baseline', column: 'B' })[0]).toEqual([-1, 6, 92]); expect(v({ what: 'normalize', how: 'first' })[1].length).toBe(3);
  expect(() => calculate(s, { what: 'transform', how: 'cube' })).toThrow(/Use one of/); expect(() => calculate(s, { what: 'curve', how: 'smooth' })).toThrow(/X values/); expect(calculate(s, { what: 'transpose' }).name).toBe('Transpose of T');
});
