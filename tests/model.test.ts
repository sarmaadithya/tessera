import { describe, expect, it } from 'vitest';
import { formulaOf, modelComparisons, modelTable, suggestModel } from '../src/model/modelSpec';

const grouped: any = { id: 's', name: 'G', data: { kind: 'grouped', rows: ['D1', 'D2'], cols: ['WT', 'KO'], reps: 2, rowFactor: 'Day', colFactor: 'Genotype', values: [[[1, 2], [3, 4]], [[5, 6], [7, null]]] }, graph: {}, analysis: { test: 'anova2', rm: true } };

describe('model builder', () => {
  it('writes formulas with quoting, interactions and random slopes', () => {
    expect(formulaOf({ y: 'Value', family: 'gaussian', fixed: [{ name: 'Training day', category: true }, { name: 'Genotype', category: true }], interact: 'all', random: [{ group: 'Mouse', slopes: [] }] }))
      .toBe('Value ~ `Training day` * Genotype + (1 | Mouse)');
    expect(formulaOf({ y: 'Y', family: 'lognormal', fixed: [{ name: 'A', category: true }, { name: 'B', category: true }, { name: 'C', category: false }], interact: 'pairs', random: [{ group: 'S', slopes: ['C'] }] }))
      .toBe('log(Y) ~ (A + B + C)^2 + (1 + C | S)');
  });
  it('turns a grouped table into one row per value', () => {
    const t = modelTable(grouped);
    expect(t.values[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(t.labels!.map((l) => l.name)).toEqual(['Day', 'Genotype', 'Subject']);
    expect(t.labels![2].values).toEqual(['WT 1', 'WT 2', 'KO 1', 'KO 2', 'WT 1', 'WT 2', 'KO 1']);
  });
  it('suggests subject as a random effect for repeated measures', () => {
    const m = suggestModel(grouped);
    expect(formulaOf(m)).toBe('Value ~ Day * Genotype + (1 | Subject)');
  });
  it('maps comparisons onto the graph', () => {
    const r = { pairwise_factor: 'Genotype', pairwise_by: 'Day', pairwise: [{ a: 'WT - KO', by: 'D2', diff: -1, p: 0.01 }] };
    const m = modelComparisons(grouped, r)!;
    expect(m.comparisons[0]).toMatchObject({ ai: 0, bi: 1, wi: 1, p_adj: 0.01 });
  });
});
