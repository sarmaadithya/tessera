// Post hoc tests: only the valid ones are offered, one of those is recommended, and never because of a P value.
import { describe, expect, it } from 'vitest';
import { advise, fitPostHoc, namedPostHoc, postHocsFor, withPostHoc } from '../src/model/posthoc';
import type { AnalysisRequest, TableData } from '../src/types';
const col = (values: number[][]) => ({ data: { kind: 'column', groups: values.map((_, i) => `g${i}`), values } as TableData, excluded: undefined });
const even = col([[1, 2, 3, 4, 5, 6], [2, 3, 4, 5, 6, 7], [3, 4, 5, 6, 7, 8]]), uneven = col([[1, 1.1, 1.2, 1.3], [2, 9, 4, 12], [3, 3.1, 3.3, 3.4]]);
const grouped = { data: { kind: 'grouped', rows: ['a', 'b'], cols: ['x', 'y'], rowFactor: 'R', colFactor: 'C', reps: 3, values: [[[1, 2, 3], [2, 3, 4]], [[1, 2, 3], [2, 3, 4]]] } as unknown as TableData, excluded: undefined };
const ids = (a: AnalysisRequest) => postHocsFor(a).map((p) => p.v);
describe('post hoc tests', () => {
  it('offers only what is valid after the test', () => {
    expect(ids({ test: 'unpaired_t' })).toEqual([]); expect(ids({ test: 'anova3' })).toEqual([]);
    expect(ids({ test: 'kruskal' })).toEqual(['dunn', 'holm']); expect(ids({ test: 'friedman' })).toEqual(['dunn']);
    expect(ids({ test: 'welch_anova' })).toEqual(['games_howell', 'tamhane']);
    expect(ids({ test: 'anova1', family: 'control' })).not.toContain('tukey'); expect(ids({ test: 'anova1', pairs: [[0, 1]] })).not.toContain('tukey');
    expect(ids({ test: 'anova2' })).not.toContain('dunnett'); expect(ids({ test: 'anova2', rm: true })).toEqual(ids({ test: 'anova2' }));
  });
  it('recommends one of the tests it offers, for the design', () => {
    for (const s of [even, uneven]) for (const test of ['anova1', 'welch_anova', 'kruskal', 'rm_anova', 'friedman']) for (const more of [{}, { family: 'control' }, { pairs: [[0, 1]] as [number, number][] }]) { const a = { test, ...more }; expect(ids(a)).toContain(advise(s, a)!.v); }
    expect(advise(even, { test: 'anova1' })).toMatchObject({ v: 'tukey', better: undefined });
    expect(advise(even, { test: 'anova1', family: 'control' })!.v).toBe('dunnett');
    expect(advise(even, { test: 'welch_anova' })!.v).toBe('games_howell'); expect(advise(uneven, { test: 'welch_anova' })!.v).toBe('tamhane');
    expect(advise(uneven, { test: 'anova1' })!.better).toMatchObject({ test: 'welch_anova', posthoc: 'tamhane' });
    expect(advise(grouped, { test: 'anova2', rm: true })!.v).toBe('sidak');
  });
  it('keeps a valid choice and replaces one that is not', () => {
    expect(fitPostHoc(even, { test: 'anova1', posthoc: 'bonferroni' }).posthoc).toBe('bonferroni');
    expect(fitPostHoc(even, { test: 'kruskal', posthoc: 'tukey' }).posthoc).toBe('dunn');
    expect(fitPostHoc(even, { test: 'anova1', posthoc: 'dunnett' }).posthoc).toBe('tukey');
    expect(withPostHoc({ test: 'anova1', posthoc: 'tukey' }, 'dunnett')).toMatchObject({ family: 'control', control: 0 });
  });
  it('understands the names', () => {
    for (const [t, v] of [['with Bonferroni', 'bonferroni'], ['use Holm-Šídák', 'holm_sidak'], ['sidak', 'sidak'], ['dunnett', 'dunnett'], ['Games Howell', 'games_howell'], ['tukey test', 'tukey'], ['blue bars', null]] as const) expect(namedPostHoc(t)).toBe(v);
  });
});
