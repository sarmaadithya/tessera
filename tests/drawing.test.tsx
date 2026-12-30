// The drawing against the numbers: the same picture each time, lines between the right values, boxes, survival steps, curves, colours and legend.
import { expect, it, describe } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GraphSVG from '../src/graph/GraphSVG';
import { newSheet, sampleTable } from '../src/model/defaults';
import { paletteColors, allPalettes } from '../src/palettes';
import type { Sheet } from '../src/types';
const draw = (s: Sheet) => renderToStaticMarkup(<GraphSVG sheet={s} forExport />).replace(/(plotclip|surv|pat)-[\w-]+/g, '');
const make = (k: Parameters<typeof sampleTable>[0], g: object = {}) => { const s = newSheet('T', sampleTable(k), 'Y'); s.graph = { ...s.graph, ...g } as never; return s; };
describe('drawing', () => {
  it('points keep their place each time the graph is drawn', () => { for (const [k, g] of [['column', { type: 'dot' }], ['column', { type: 'violin' }], ['column', { type: 'box' }], ['grouped', {}], ['xy', {}], ['nested', {}]] as const) { const s = make(k, g); expect(draw(s)).toBe(draw(JSON.parse(JSON.stringify(s)))); } });
  it('before-after lines join the values of one row and stop at a missing value', () => {
    const s = make('column', { type: 'paired' }); (s.data as never as { groups: string[]; values: (number | null)[][] }).groups = ['A', 'B', 'C']; (s.data as never as { values: (number | null)[][] }).values = [[1, 2, 3], [4, null, 6], [7, 8, 9]];
    const lines = [...draw(s).matchAll(/<path d="M([^"]+)" fill="none" stroke="#9a9a9a"/g)].map((m) => m[1].split('L').length);
    expect(lines.sort()).toEqual([3, 3]); // rows 1 and 3 through all columns; row 2 has no neighbour to join
  });
  it('the legend has the colours of the bars, in their order', () => {
    const s = make('grouped', { showLegend: true }), svg = draw(s); const cols = (s.data as { cols: string[] }).cols; const at = cols.map((c) => svg.lastIndexOf('>' + c + '<')); expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it('no palette gives two of its first groups the same colour', () => { for (const p of allPalettes()) { const c = paletteColors(p.id ?? (p as never as { name: string }).name, Math.min(6, (p as never as { colors: string[] }).colors?.length ?? 6)).map((x) => x.toLowerCase()); expect(new Set(c).size, JSON.stringify(p).slice(0, 80)).toBe(c.length); } });
  it('survival steps: the width and height of each step fit the times and the shares', () => {
    const s = make('survival', { showCensor: false, showCIBand: false }); (s as never as { result: object }).result = { kind: 'survival', curves: [{ name: 'Wild type', time: [0, 10, 30], surv: [1, .75, .25], lower: [1, 1, 1], upper: [1, 1, 1], censor_time: [], censor_surv: [] }] };
    const m = draw(s).match(/d="M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)H([\d.]+)V([\d.]+)H/)!.slice(1).map(Number);
    expect((m[4] - m[0]) / (m[2] - m[0])).toBeCloseTo(3, 1); expect((m[5] - m[1]) / (m[3] - m[1])).toBeCloseTo(3, 1);
  });
  it('a fitted curve goes through the points that lie on it', () => {
    const s = make('xy', { xLog: false, showFit: true, xyPoints: 'all' }); const x = [1, 2, 3, 4], y = [2, 4, 6, 8]; (s as never as { data: object }).data = { kind: 'xy', xName: 'x', x, series: ['a'], reps: 1, values: y.map((v) => [[v]]) }; (s as never as { result: object }).result = { kind: 'xy', analysis: 'linear', series: [{ name: 'a', curve: { x, y } }] };
    const svg = draw(s); const c = [...svg.matchAll(/<circle[^>]*cx="([\d.]+)" cy="([\d.]+)"/g)].slice(0, 4).map((m) => [+m[1], +m[2]]); expect(c.length).toBe(4);
    const path = [...svg.matchAll(/d="M([\d.,L]+)"/g)].map((m) => m[1].split('L').map((q) => q.split(',').map(Number))).find((q) => q.length === 4)!;
    c.forEach((p, i) => { expect(p[0]).toBeCloseTo(path[i][0], 1); expect(p[1]).toBeCloseTo(path[i][1], 1); });
  });
});
