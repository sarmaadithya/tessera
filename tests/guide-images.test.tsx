// @vitest-environment jsdom
// Draws every graph type for docs/USER_GUIDE.md, with its statistics run in R. Only runs when GUIDE_OUT names a folder:
//   GUIDE_OUT=docs/images/graphs npx vitest run tests/guide-images.test.tsx   (needs rsvg-convert)
import { it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { execFileSync } from 'child_process';
import { mkdirSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import path from 'path';
import GraphSVG from '../src/graph/GraphSVG';
import { newSheet, sampleTable } from '../src/model/defaults';
import { templates } from '../src/model/templates';
import { journalStyle } from '../src/components/FormatPanel';
import { analysisArgs } from '../src/model/analysisArgs';
import { allSlots, slotSheet } from '../src/model/slots';
import type { AnalysisRequest, GraphSpec, Sheet, TableData } from '../src/types';

const require = createRequire(import.meta.url);
const OUT = process.env.GUIDE_OUT;
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const norm = (m = 0, s = 1) => m + s * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const many = (n: number, m: number, s: number) => Array.from({ length: n }, () => +norm(m, s).toFixed(2));
type G = Partial<GraphSpec>;
const tpl = (id: string, g: G = {}) => { const s = templates.find((t) => t.id === id)!.make(); Object.assign(s.graph, g); return s; };
const sh = (d: TableData, y: string | undefined, a: AnalysisRequest | null, g: G = {}) => { const s = newSheet('x', d, y, { analysis: a }); Object.assign(s.graph, g); return s; };
const groups = (g: G) => sh(sampleTable('column'), 'Response', { test: 'anova1', posthoc: 'tukey' }, g);
const wide = (g: G) => sh({ kind: 'column', groups: ['Young', 'Old'], values: [many(60, 21, 4), many(60, 27, 6)] }, 'Reaction time (ms)', { test: 'unpaired_t', columns: [0, 1] }, g);
const maze = (g: G) => sh(sampleTable('grouped'), 'Escape latency (s)', { test: 'anova2', posthoc: 'sidak', family: 'within_rows' } as AnalysisRequest, { xTitle: 'Training day', ...g });
const comp = (g: G) => sh({ kind: 'grouped', rows: ['Control', 'Stress', 'Stress + drug'], cols: ['NREM', 'REM', 'Wake'], reps: 1, rowFactor: 'Group', colFactor: 'State', values: [[[31], [6], [22]], [[24], [3], [38]], [[30], [5], [27]]] } as TableData, 'Bouts per hour', null, { showPoints: false, errorBar: 'none', ...g });
const xy = (a: AnalysisRequest | null, g: G) => sh(sampleTable('xy'), 'Response (%)', a, { xLog: true, xTitle: 'Agonist (M)', ...g });
const times = [0, 1, 2, 4, 6, 8, 12, 24];
const growth = (): TableData => ({ kind: 'xy', xName: 'Days', x: [0, 2, 4, 6, 8, 10, 12, 14], series: ['Control', 'Treated'], reps: 4, values: [0, 2, 4, 6, 8, 10, 12, 14].map((t) => [many(4, 20 + 1.1 * t, 1.2), many(4, 20 + 0.45 * t, 1.2)]) });
const course = (): TableData => ({ kind: 'xy', xName: 'Hours', x: times, series: ['Glucose', 'Insulin'], reps: 3, values: times.map((t) => [many(3, 5 + 6 * t * Math.exp(-t / 2.5), 0.35), many(3, 20 + 90 * t * Math.exp(-t / 3), 7)]) });
const mv = (a: AnalysisRequest | null, g: G = {}) => sh(sampleTable('multivar'), undefined, a, { mvX: 1, mvY: 3, xTitle: 'Weight (g)', yTitle: 'Freezing (%)', ...g });
const genes = (): TableData => { const fc: number[] = [], p: number[] = [], nm: string[] = []; for (let i = 0; i < 220; i++) { const hit = i < 12; const f = hit ? (i % 2 ? 1 : -1) * (1.4 + rnd() * 1.8) : norm(0, 0.45); fc.push(+f.toFixed(2)); p.push(hit ? Math.pow(10, -(2.5 + rnd() * 4)) : Math.min(1, Math.pow(10, -Math.abs(norm(0, 0.6))))); nm.push(`Gene${i + 1}`); } return { kind: 'multivar', vars: ['log2 fold change', 'P'], values: [fc, p], labels: [{ name: 'Gene', values: nm }] } as TableData; };
const three = (): TableData => { const c = [[2, 3], [6, 7], [9, 3]]; const X: number[] = [], Y: number[] = []; c.forEach(([a, b]) => { for (let i = 0; i < 16; i++) { X.push(+norm(a, 0.7).toFixed(2)); Y.push(+norm(b, 0.7).toFixed(2)); } }); return { kind: 'multivar', vars: ['Feature 1', 'Feature 2'], values: [X, Y] } as TableData; };
const spikes = (): TableData => ({ kind: 'column', groups: Array.from({ length: 8 }, (_, i) => `Trial ${i + 1}`), values: Array.from({ length: 8 }, () => Array.from({ length: 22 }, (_, i) => +(i < 10 ? rnd() * 2 : 0.8 + rnd() * 0.5).toFixed(3)).sort((a, b) => a - b)) });
const mvA = (analysis: string, p: object = {}) => ({ test: 'multivar', analysis, ...p }) as AnalysisRequest;

const figs: Record<string, () => Sheet> = {
  'scatter-dot': () => groups({ type: 'dot' }), 'scatter-bar': () => groups({ type: 'bar', showPoints: true }),
  'before-after': () => tpl('paired'), 'before-after-mean': () => tpl('paired', { pairedMean: 'beside', pairedNudge: true, errorBar: 'sem' }),
  box: () => groups({ type: 'box' }), violin: () => wide({ type: 'violin' }),
  bar: () => groups({ type: 'bar', showPoints: false, errorBar: 'sem' }), 'mean-error': () => groups({ type: 'meanerr', showPoints: false, errorBar: 'ci95' }),
  histogram: () => wide({ type: 'histogram', xTitle: 'Reaction time (ms)', yTitle: 'Number of values', showSig: false }),
  qq: () => wide({ type: 'qq', xTitle: 'Predicted: Reaction time (ms)', yTitle: 'Actual: Reaction time (ms)', showSig: false }),
  estimation: () => tpl('vs-zero', { type: 'estimation' }),
  'horizontal-bars': () => groups({ type: 'bar', horizontal: true, showPoints: true }), 'horizontal-dots': () => groups({ type: 'dot', horizontal: true }),
  raster: () => sh(spikes(), 'Time (s)', null, { type: 'raster' }),
  'one-sample': () => tpl('vs-zero'), 'two-by-two': () => tpl('two-by-two'), letters: () => groups({ type: 'bar', sigMode: 'letters' }),
  journal: () => { const s = groups({ type: 'bar' }); s.graph = journalStyle(s.graph); return s; },
  'grouped-bars': () => maze({ type: 'bar', showPoints: true }), 'grouped-points': () => maze({ type: 'dot' }),
  'grouped-lines': () => maze({ type: 'lines', connectMeans: true, showPoints: false, errorBar: 'sem' }),
  'grouped-horizontal': () => maze({ type: 'bar', horizontal: true, showPoints: false }),
  stacked: () => comp({ type: 'bar', stack: 'stacked' }), 'stacked-100': () => comp({ type: 'bar', stack: 'percent', yTitle: '% of bouts' }), heatmap: () => maze({ type: 'heatmap' }),
  'xy-line': () => sh(growth(), 'Body weight (g)', null, { xTitle: 'Days', connect: true, showFit: false, yMin: 15 }),
  'xy-right-axis': () => sh(course(), 'Glucose (mM)', null, { xTitle: 'Time (h)', connect: true, showFit: false, rightSeries: ['Insulin'], y2Title: 'Insulin (pM)' }),
  'dose-response': () => xy({ test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true } as AnalysisRequest, {}),
  regression: () => { const s = tpl('correlation', { fitBand: 'ci', showLegend: false }); s.analysis = { test: 'xy', analysis: 'nonlinear', model: 'line' } as AnalysisRequest; return s; },
  'survival-curve': () => tpl('survival'), 'survival-risk': () => tpl('survival', { showAtRisk: true, showCIBand: true }),
  'counts-stacked': () => sh(sampleTable('contingency'), 'Animals', { test: 'fisher' }, { stacked: true, percent: true, yTitle: '% of animals' }),
  'counts-side': () => sh(sampleTable('contingency'), 'Animals', { test: 'fisher' }, { stacked: false, percent: false }),
  pie: () => sh(sampleTable('parts'), undefined, { test: 'fraction' }, { donut: false }), donut: () => sh(sampleTable('parts'), undefined, { test: 'fraction' }, { donut: true }),
  'mv-scatter': () => mv(null), bubble: () => mv(null, { mvPlot: 'bubble', mvSize: 2 }),
  volcano: () => sh(genes(), undefined, null, { mvX: 0, mvY: 1, mvPlot: 'volcano', xTitle: 'log₂ fold change', yTitle: '−log₁₀ P' }),
  'correlation-matrix': () => mv(mvA('correlation_matrix')), pca: () => mv(mvA('pca'), { pcaPlot: 'biplot' }), scree: () => mv(mvA('pca'), { pcaPlot: 'scree' }),
  kmeans: () => sh(three(), undefined, mvA('kmeans', { k: 3 }), { mvX: 0, mvY: 1, xTitle: 'Feature 1', yTitle: 'Feature 2' }),
  nested: () => sh(sampleTable('nested'), 'Spines per 10 µm', { test: 'nested' }),
};

it.skipIf(!OUT)('draws the guide pictures', async () => {
  const { REngine } = require('../engine/rbridge.cjs');
  const engine = new REngine({ engineDir: path.resolve(__dirname, '../engine') });
  mkdirSync(OUT!, { recursive: true });
  for (const [name, make] of Object.entries(figs)) {
    const s = make();
    for (const slot of allSlots(s)) {
      const ps = slotSheet(s, slot.id), job = ps.analysis ? analysisArgs(ps) : null;
      if (!job) continue;
      const r = await engine.call(job.cmd, job.args);
      if (slot.id === 'main') s.result = r; else s.extra!.find((e) => e.id === slot.id)!.result = r;
    }
    const svg = renderToStaticMarkup(<GraphSVG sheet={s} forExport />);
    if (/NaN|undefined|Infinity/.test(svg)) console.log('CHECK', name);
    const f = path.join(OUT!, `${name}.svg`);
    writeFileSync(f, svg.replace(/^<svg (?![^>]*xmlns=)/, '<svg xmlns="http://www.w3.org/2000/svg" '));
    execFileSync('rsvg-convert', ['--background-color', 'white', '-h', '520', '-o', f.replace('.svg', '.png'), f]);
    execFileSync('rm', [f]);
  }
  engine.stop();
}, 300000);
