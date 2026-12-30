import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GraphSVG, { columnGeometry, graphSize, plotOrigin } from '../src/graph/GraphSVG';
import { newSheet, sampleTable } from '../src/model/defaults';
import type { Sheet } from '../src/types';

const make = (kind: 'grouped' | 'xy' | 'survival' | 'contingency', g: Partial<Sheet['graph']>) => { const s = newSheet('T', sampleTable(kind), 'Y'); s.graph = { ...s.graph, showLegend: true, ...g }; return s; };
const size = (s: Sheet) => { const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(renderToStaticMarkup(<GraphSVG sheet={s} forExport />))!; return { width: Number(m[1]), height: Number(m[2]) }; };

describe('a legend or text moved out of the picture is not cut off', () => {
  for (const kind of ['grouped', 'xy', 'survival', 'contingency'] as const) it(kind, () => {
    const a = make(kind, { legendPos: { x: 0.1, y: 0.1 } }), a0 = size(a), o0 = plotOrigin(a);
    expect(graphSize(a)).toEqual(a0);
    const up = make(kind, { legendPos: { x: 0.1, y: -0.3 } });
    expect(size(up).height).toBeGreaterThan(a0.height + 10); expect(plotOrigin(up).top).toBeGreaterThan(o0.top + 10); expect(plotOrigin(up).left).toBe(o0.left);
    const left = make(kind, { legendPos: { x: -0.6, y: 0.1 } }); expect(plotOrigin(left).left).toBeGreaterThan(o0.left + 10);
    const down = make(kind, { legendPos: { x: 0.1, y: 1.6 } }); expect(size(down).height).toBeGreaterThan(a0.height + 10); expect(plotOrigin(down)).toEqual(o0);
    for (const s of [up, left, down]) expect(graphSize(s)).toEqual(size(s));
    const note = make(kind, { legendPos: { x: 0.1, y: 0.1 }, notes: [{ id: 'n', text: 'A long remark at the edge of the graph', x: 0.98, y: 0.5 }] as never }); expect(size(note).width).toBeGreaterThan(a0.width + 40);
  });
  it('text on a pie and a heatmap', () => {
    const notes = [{ id: 'n', text: 'A long remark at the edge of the graph', x: 0.01, y: 0.5 }] as never;
    for (const [kind, g] of [['parts', {}], ['grouped', { type: 'heatmap' }]] as const) { const s = newSheet('T', sampleTable(kind), 'Y'); s.graph = { ...s.graph, ...g } as never; const a = size(s); expect(graphSize(s)).toEqual(a); s.graph = { ...s.graph, notes }; expect(size(s).width).toBeGreaterThan(a.width + 40); expect(graphSize(s)).toEqual(size(s)); }
  });
  it('one entry moved on its own, and the R code follows', () => {
    const s = make('grouped', { title: 'T' }); const name = (s.data as { cols: string[] }).cols[0]; const g0 = columnGeometry(s);
    s.graph = { ...s.graph, legendItems: { [name]: { x: -0.5, y: -0.3 } } }; const g = columnGeometry(s);
    expect(g.padT).toBeGreaterThan(5); expect(g.top).toBe(g0.top + g.padT); expect(g.H).toBe(g0.H + g.padT); expect(Math.min(...g.legend.map((l) => l.y))).toBeGreaterThan(g.fs * 0.6);
  });
});

describe('long titles and names are not cut off', () => {
  const long = 'Conditioned place preference of the mice in the second cohort after retraining, corrected for distance';
  it('axis titles, the title and slanted names', () => {
    const a = make('grouped', {}), a0 = size(a), o0 = plotOrigin(a);
    expect(plotOrigin(make('grouped', { yTitle: long })).top).toBeGreaterThan(o0.top + 40);
    expect(size(make('grouped', { title: long })).width).toBeGreaterThan(a0.width + 20);
    const s = make('grouped', { xLabelAngle: 45 }); const x0 = plotOrigin(s).left; (s.data as { rows: string[] }).rows[0] = long; expect(plotOrigin(s).left).toBeGreaterThan(x0 + 60);
    for (const q of [make('grouped', { yTitle: long }), make('grouped', { yTitle: long, horizontal: true }), s]) expect(graphSize(q)).toEqual(size(q));
  });
});
