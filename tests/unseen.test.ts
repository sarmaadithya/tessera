import { expect, it } from 'vitest';
import { valuesNotShown } from '../src/model/unseen';
import { newSheet, sampleTable } from '../src/model/defaults';
it('says how many values the graph leaves out', () => {
  const s = newSheet('T', sampleTable('column'), 'Y'); s.graph = { ...s.graph, type: 'bar', showPoints: true, yMin: null, yMax: null };
  expect(valuesNotShown(s)).toBeNull();
  const v = (s.data as { values: number[][] }).values; v[0][0] = 0; v[1][0] = -2;
  expect(valuesNotShown(s)).toBeNull();
  expect(valuesNotShown({ ...s, graph: { ...s.graph, yLog: true } })).toBe('2 values are not shown: 0 or less on a log axis.');
  expect(valuesNotShown({ ...s, graph: { ...s.graph, yMin: -1 } })).toBe('1 value is not shown: outside the range of the axis.');
  expect(valuesNotShown({ ...s, graph: { ...s.graph, yLog: true, showPoints: false } })).toBeNull();
  v[0][0] = 50; const g = { ...s.graph, yBreak: { from: 20, to: 80 } };
  expect(valuesNotShown({ ...s, graph: g })).toBe('1 value lies inside the break in the axis and can’t be seen.');
  expect(valuesNotShown({ ...s, graph: { ...g, yBreak: { from: 80, to: 20 } } })).toBeNull();
});
