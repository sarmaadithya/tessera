import { expect, it } from 'vitest';
import { compileFormula, curveOp, removeBaseline, transpose, formulaTransform } from '../src/model/process';
it('formula parser', () => {
  expect(compileFormula('Y = 100 * Y / K')(5, 0, 50)).toBe(10);
  expect(compileFormula('-Y^2 + log(X) + max(1, 2)')(3, 100, 0)).toBe(-9 + 2 + 2);
  expect(compileFormula('2^3^2')(0, 0, 0)).toBe(512);
  expect(() => compileFormula('Y + alert(1)')).toThrow();
  expect(() => compileFormula('Y +')).toThrow();
});
it('processing', () => {
  const xy: any = { kind: 'xy', x: [0, 1, 2], series: ['A'], reps: 1, values: [[[0]], [[2]], [[4]]] };
  expect(curveOp(xy, 'integral').values.map((r: any) => r[0][0])).toEqual([0, 1, 4]);
  expect(curveOp(xy, 'derivative').values.map((r: any) => r[0][0])).toEqual([2, 2, 2]);
  const col: any = { kind: 'column', groups: ['a', 'b'], values: [[1, 2], [3, 5]] };
  expect((removeBaseline(col, 'column', 'subtract', 1, 0) as any).values).toEqual([[0, 0], [2, 3]]);
  expect((transpose(col) as any).values).toEqual([[1, 3], [2, 5]]);
  expect((formulaTransform(col, 'Y*X') as any).values).toEqual([[1, 4], [3, 10]]);
});
