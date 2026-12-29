// Every value of every graph setting, on every kind of table: the graph is drawn, without NaN, and the R code can be written.
import { afterAll, expect, test } from 'vitest';
import { createRequire } from 'module';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import GraphSVG, { graphSize } from '../src/graph/GraphSVG';
import { ALL_SHAPES } from '../src/graph/frame';
import { newSheet, sampleTable } from '../src/model/defaults';
import { graphCode } from '../src/model/rscript';
import type { GraphSpec, Sheet, TableKind } from '../src/types';

import { analysisArgs } from '../src/model/analysisArgs';
import type { AnalysisRequest } from '../src/types';
const { REngine, findRscript } = createRequire(import.meta.url)('../engine/rbridge.cjs');
const engine = findRscript() ? new REngine({ engineDir: path.join(__dirname, '..', 'engine') }) : null;
afterAll(() => engine?.stop());
// with results where R is available, so that brackets, letters, curves and bands are drawn too
const ANALYSES: Partial<Record<TableKind, AnalysisRequest>> = { column: { test: 'anova1', posthoc: 'tukey', family: 'all' }, grouped: { test: 'anova2', posthoc: 'sidak', family: 'within_rows' }, xy: { test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true }, survival: { test: 'survival' }, contingency: { test: 'fisher' }, nested: { test: 'nested' }, multivar: { test: 'multivar', analysis: 'multiple_regression', y: 0, x: [1, 2] } };

const V: Partial<Record<keyof GraphSpec, unknown[]>> = {
  errorBar: ['sd', 'sem', 'ci95', 'range', 'iqr', 'none'], errorDirection: ['both', 'up'], showPoints: [true, false], pointShape: ALL_SHAPES, pointSize: [2, 18], pointColor: ['black', 'match', 'white', 'darker', 'custom'],
  barWidth: [0.2, 0.95], barBase: ['zero', 'axis'], zeroLine: [true, false], zeroLineStyle: ['solid', 'dotted'], histBin: [0.3, 1000], histStart: [-100, 3], histMode: ['count', 'percent', 'cumulative'], fillOpacity: [0.1, 1], fillMode: ['filled', 'outline'], borderColor: ['black', 'match'],
  lineWidth: [0.5, 4], palette: ['greys', 'viridis', 'no_such_palette'], title: ['T <&> "é"'], xTitle: ['', 'x_1_'], yTitle: ['', 'y^2^'], yMin: [-5, 3, 1e6], yMax: [-5, 3, 1e6], yTick: [1e-6, 2, 1e6], widthCm: [2, 40], heightCm: [2, 40], fontSize: [6, 32], boldTitles: [true, false], axisStyle: ['offset', 'standard'],
  xLabelAngle: [0, 45, 90], gapsAfter: [[0], [0, 1, 99]], xRows: [[{ label: 'Drug', values: {} }]], pointSpread: ['swarm', 'column'], showSig: [true, false], sigStyle: ['stars', 'p', 'both'], sigMode: ['brackets', 'letters'], showNs: [true, false], showLegend: [true, false], whiskers: ['minmax', 'tukey'],
  xMin: [-5, 3, 1e6], xMax: [-5, 3, 1e6], xTick: [1e-6, 2], xLog: [true, false], xyPoints: ['mean', 'all'], connect: [true, false], showFit: [true, false], fitBand: ['none', 'ci', 'pi'], survPercent: [true, false], showCensor: [true, false], showCIBand: [true, false], showAtRisk: [true, false], stacked: [true, false], percent: [true, false],
  pairedMean: ['none', 'beside', 'on'], pairedNudge: [true, false], valueLabels: ['none', 'mean', 'median', 'n'], yLog: [true, false], yMinor: [true, false], yDecimals: [0, 4], yPrefix: ['$'], ySuffix: ['%'], grid: ['none', 'y', 'xy'], frame: [true, false], donut: [true, false], pieLabels: ['percent', 'value', 'none'],
  mvX: [0, 99], mvY: [0, 99], mvPlot: ['scatter', 'bubble', 'volcano'], mvSize: [0, 99], horizontal: [true, false], yBreak: [{ from: 1, to: 3 }, { from: 5, to: 2 }], legendPos: [{ x: 0.1, y: 0.1 }], legendBox: [true], connectMeans: [true, false], stack: ['none', 'stacked', 'percent'], pointLabels: ['none', 'row', 'custom'], heatPalette: ['viridis', 'magma', 'blues', 'rdbu'],
  bracket: [{ tip: 0, width: 3, gap: 2, font: 2, offset: 4, labelGap: -4, inset: 20 }], seriesOrder: [['nobody'], []], rightSeries: [['Wild type'], ['nobody']]
};
const TYPES: Partial<Record<TableKind, string[]>> = { column: ['dot', 'bar', 'box', 'violin', 'meanerr', 'paired', 'histogram', 'qq', 'estimation', 'raster'], grouped: ['bar', 'dot', 'lines', 'heatmap'], nested: ['nested', 'dot', 'bar', 'box', 'violin'] };
const kinds: TableKind[] = ['column', 'grouped', 'xy', 'survival', 'contingency', 'parts', 'multivar', 'nested'];

for (const kind of kinds) test(`${kind}: every setting is drawn`, async () => {
  const bad: string[] = [];
  const base = newSheet('T', sampleTable(kind), 'Y', ANALYSES[kind] ? { analysis: ANALYSES[kind] } : {});
  if (engine && base.analysis) { const j = analysisArgs(base); if (j) base.result = await engine.call(j.cmd, j.args); }
  for (const type of TYPES[kind] ?? [base.graph.type]) for (const [k, values] of Object.entries(V)) for (const v of values as unknown[]) {
    const s: Sheet = { ...base, graph: { ...base.graph, type: type as GraphSpec['type'], [k]: v } };
    const at = `${type} ${k}=${JSON.stringify(v)}`;
    try {
      const svg = renderToStaticMarkup(<GraphSVG sheet={s} forExport />);
      const m = svg.match(/.{0,40}(NaN|undefined|Infinity).{0,20}/); if (m) bad.push(`${at}: ${m[0]}`);
      const z = graphSize(s); if (!(z.width > 0 && z.height > 0)) bad.push(`${at}: size ${z.width} × ${z.height}`);
    } catch (e) { bad.push(`${at}: ${(e as Error).message}`); }
  }
  // the R code, for a sample of them (it is slower)
  for (const type of TYPES[kind] ?? [base.graph.type]) for (const [k, values] of Object.entries(V).filter((_, i) => i % 4 === 0)) {
    const s: Sheet = { ...base, graph: { ...base.graph, type: type as GraphSpec['type'], [k]: (values as unknown[])[0] } };
    try { const c = graphCode(s, 'exact') ?? ''; if (/\b(NaN|undefined|Infinity)\b/.test(c)) bad.push(`R code ${type} ${k}`); } catch (e) { bad.push(`R code ${type} ${k}: ${(e as Error).message}`); }
  }
  expect(bad).toEqual([]);
}, 200000);
