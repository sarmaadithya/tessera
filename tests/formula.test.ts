import { expect, it } from 'vitest';
import { recalc, compileCalc } from '../src/model/formula';
const m: any = { kind: 'multivar', vars: ['Weight', 'Food', 'Ratio'], values: [[200, 300, 250, 400], [20, 30, 50, 40], []],
  labels: [{ name: 'Group', values: ['Veh', 'Veh', 'Drug', 'Drug'] }], formulas: [null, null, '= B / A * 100'] };
it('calculates columns row by row, by letter or name', () => {
  expect(recalc(m).data.values[2]).toEqual([10, 10, 20, 10]);
  expect(recalc({ ...m, formulas: [null, null, '= [Food] - MEANIF([Food], [Group], "Veh")'] }).data.values[2]).toEqual([-5, 5, 25, 15]);
  expect(recalc({ ...m, formulas: [null, null, '= IF([Group] = "Drug", A, NA)'] }).data.values[2]).toEqual([null, null, 250, 400]);
  expect(recalc({ ...m, formulas: [null, null, '= CUMSUM(B)'] }).data.values[2]).toEqual([20, 50, 100, 140]);
  expect(recalc({ ...m, formulas: [null, null, '= B - LAG(B)'] }).data.values[2]).toEqual([null, 10, 20, -10]);
  expect(recalc({ ...m, formulas: [null, null, '= (A - COLMEAN(A)) / COLSD(A)'] }).data.values[2][0]).toBeCloseTo(-1.0247, 3);
  expect(recalc({ ...m, formulas: [null, null, '= RANK(A)'] }).data.values[2]).toEqual([1, 3, 2, 4]);
});
it('reports mistakes instead of crashing', () => {
  expect(recalc({ ...m, formulas: [null, null, '= [Nope] * 2'] }).errors[2]).toMatch(/no column/);
  expect(() => compileCalc('= B +')).toThrow();
  expect(() => compileCalc('= alert(1)')).toThrow();
});
