// The console's and agents' way into Tessera: tables from data frames, graph settings, and what they can read.
import { describe, expect, it } from 'vitest';
import { checkGraphPatch, controlState, findSheet, guessKind, tableFromColumns, tableKind } from '../src/model/control';
import { defaultGraph, newSheet } from '../src/model/defaults';

describe('tables from data frame columns', () => {
  it('makes a groups table, wide or long', () => {
    const wide = tableFromColumns('column', [{ name: 'Control', values: [1, 2, 3] }, { name: 'KO', values: [4, 5, null] }]);
    expect(wide).toEqual({ kind: 'column', groups: ['Control', 'KO'], values: [[1, 2, 3], [4, 5, null]] });
    const long = tableFromColumns('column', [{ name: 'group', values: ['A', 'B', 'A'], text: true }, { name: 'value', values: [1, 2, 3] }]);
    expect(long).toEqual({ kind: 'column', groups: ['A', 'B'], values: [[1, 3], [2]] });
  });
  it('turns A_1, A_2 into replicates of a grouped table', () => {
    const g = tableFromColumns('grouped', [{ name: 'Day', values: ['1', '2'], text: true }, { name: 'WT_1', values: [1, 2] }, { name: 'WT_2', values: [3, 4] }, { name: 'KO_1', values: [5, 6] }, { name: 'KO_2', values: [7, null] }]);
    expect(g.kind === 'grouped' && g.cols).toEqual(['WT', 'KO']);
    expect(g.kind === 'grouped' && g.reps).toBe(2);
    expect(g.kind === 'grouped' && g.values[1]).toEqual([[2, 4], [6, null]]);
    expect(g.kind === 'grouped' && g.rowFactor).toBe('Day');
  });
  it('makes XY, survival, counts, parts and many-measures tables', () => {
    const xy = tableFromColumns('xy', [{ name: 'Dose', values: [1, 10] }, { name: 'Y', values: [5, 9] }]);
    expect(xy.kind === 'xy' && xy.values).toEqual([[[5]], [[9]]]);
    const sv = tableFromColumns('survival', [{ name: 'Days', values: [3, 8] }, { name: 'WT', values: [1, 0] }]);
    expect(sv.kind === 'survival' && sv.groups).toEqual(['WT']);
    const ct = tableFromColumns('contingency', [{ name: 'g', values: ['Drug', 'Placebo'], text: true }, { name: 'Better', values: [10, 4] }, { name: 'Worse', values: [2, 8] }]);
    expect(ct.kind === 'contingency' && ct.counts).toEqual([[10, 2], [4, 8]]);
    const mv = tableFromColumns('multivar', [{ name: 'Mouse', values: ['m1', 'm2'], text: true }, { name: 'Score', values: [1, 2] }]);
    expect(mv.kind === 'multivar' && mv.labels?.[0].name).toBe('Mouse');
  });
  it('guesses the kind and understands the names people use', () => {
    expect(guessKind([{ name: 'a', values: [1] }, { name: 'b', values: [2] }])).toBe('column');
    expect(guessKind([{ name: 'g', values: ['x'], text: true }, { name: 'v', values: [1] }])).toBe('column');
    expect(guessKind([{ name: 'id', values: ['x'], text: true }, { name: 'v', values: [1] }, { name: 'w', values: [1] }])).toBe('multivar');
    expect(tableKind('Two factors')).toBe('grouped');
    expect(tableKind('XY')).toBe('xy');
    expect(tableKind('nonsense')).toBeNull();
  });
});

describe('graph settings from outside', () => {
  it('keeps known settings, merges nested ones and reports the rest', () => {
    const g = defaultGraph('column');
    const r = checkGraphPatch(g, { type: 'box', bogus: 1, bracket: { tip: 4 }, rPlot: {} });
    expect(r.patch.type).toBe('box');
    expect(r.unknown).toEqual(['bogus', 'rPlot']);
    expect((r.patch.bracket as { tip: number }).tip).toBe(4);
  });
});

describe('what the console and agents can read', () => {
  const a = newSheet('Weights', { kind: 'column', groups: ['C', 'T'], values: [[1, 2], [3, 4]] });
  const b = newSheet('Dose', { kind: 'xy', xName: 'x', x: [1, 2], series: ['Y'], reps: 1, values: [[[1]], [[2]]] });
  const project = { format: 'tessera' as const, version: 1, sheets: [a, b], layouts: [] };
  it('sends data only when it changed', () => {
    const sent = new Map<string, string>();
    const s1 = controlState(project, a.id, sent);
    expect(s1.experiments[0].columns?.map((c) => c.name)).toEqual(['C', 'T']);
    const s2 = controlState(project, a.id, sent);
    expect(s2.experiments[0].columns).toBeUndefined();
    expect(s2.key).toBe(s1.key);
    const edited = { ...project, sheets: [{ ...a, data: { ...a.data } }, b] };
    expect(controlState(edited, a.id, sent).experiments[0].columns).toBeDefined();
  });
  it('finds experiments by name, in any case, or by part of the name', () => {
    expect(findSheet(project, 'dose', a.id)?.id).toBe(b.id);
    expect(findSheet(project, 'Weig', a.id)?.id).toBe(a.id);
    expect(findSheet(project, null, b.id)?.id).toBe(b.id);
    expect(findSheet(project, 'nothing', a.id)).toBeNull();
  });
});
