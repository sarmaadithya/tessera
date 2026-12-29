// @vitest-environment jsdom
// Every kind of graph in the user guide: both versions of its R code (short, and the exact copy) must run without errors
// or warnings on the table named at the top. TESSERA_RCODE_OUT saves R's pictures next to Tessera's, to compare them.
import { afterAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import GraphSVG from '../src/graph/GraphSVG';
import { figs } from './guide-figures';
import { allSlots, slotSheet } from '../src/model/slots';
import { analysisArgs } from '../src/model/analysisArgs';
import { graphCode, graphInches } from '../src/model/rscript';
import { tableForR } from '../src/components/Tools';
import { effectiveData } from '../src/model/extract';

const require = createRequire(import.meta.url);
const { REngine, findRscript } = require('../engine/rbridge.cjs');
const engine = findRscript() ? new REngine({ engineDir: path.resolve('engine') }) : null;
const out = process.env.TESSERA_RCODE_OUT;
if (out) fs.mkdirSync(out, { recursive: true });
afterAll(() => engine?.stop());
/** formatting that people use, which the exact copy has to follow */
const vary = (name: string, g: object) => () => { const s = figs[name](); Object.assign(s.graph, g); return s; };
const all: typeof figs = { ...figs,
  'fmt-labels': vary('scatter-dot', { pointLabels: 'row', valueLabels: 'n', title: 'A title', xTitle: 'Dose', xLabelAngle: 45 }),
  'fmt-frame': vary('scatter-bar', { grid: 'y', frame: true, axisStyle: 'standard', yMin: 0, yMax: 12, yTick: 3, yMinor: true, valueLabels: 'mean', sigStyle: 'p', errorBar: 'ci95', errorDirection: 'up' }),
  'fmt-pattern': vary('scatter-bar', { barOverrides: { '0:0': { pattern: 'diagonal' }, '1:0': { pattern: 'dots' }, '2:0': { outline: true, pointShape: 'square', pointColor: '#c0392b' } }, showNs: true }),
  'fmt-log': vary('box', { yLog: true, whiskers: 'tukey', pointShape: 'diamond-open' }),
  'fmt-shapes': vary('grouped-bars', { pointShape: 'triangle', pointSpread: 'column', legendPos: { x: 0.6, y: 0.02 }, legendBox: true, pointColor: 'match', borderColor: 'match', fillOpacity: 0.5, notes: [{ id: 'n', text: 'n = 4 mice', x: 0.3, y: 0.05 }] }),
  'fmt-iqr': vary('grouped-points', { errorBar: 'iqr', pointShape: 'star', ySuffix: ' s', xLabelAngle: 90, xRows: [{ label: 'Trial', values: { 'Day 1': 'a', 'Day 2': 'b', 'Day 4': 'd' } }] }),
  'fmt-xrows-h': vary('two-by-two', { type: 'violin' }),
  'fmt-xy': vary('xy-line', { xyPoints: 'all', grid: 'xy', frame: true, title: 'Growth', errorBar: 'sd' }),
  'fmt-order': vary('scatter-dot', { seriesOrder: ['Drug 5 mg/kg', 'Vehicle', 'Drug 1 mg/kg'], seriesStyle: { 'Drug 1 mg/kg': { hidden: true } } })
};
/** no short version: ggplot2 would need as much code as the exact copy */
const EXACT_ONLY = ['estimation', 'grouped-horizontal', 'xy-right-axis', 'pca', 'scree', 'kmeans'];

describe.skipIf(!engine)('R code of each graph', () => {
  it.each(Object.keys(all))('%s', async (name) => {
    const s = all[name](); s.name = 'Table "A" – µ';
    for (const slot of allSlots(s)) {
      const ps = slotSheet(s, slot.id), job = ps.analysis ? analysisArgs(ps) : null;
      if (!job) continue;
      const r = await engine.call(job.cmd, job.args);
      if (slot.id === 'main') s.result = r; else s.extra!.find((e) => e.id === slot.id)!.result = r;
    }
    if (out) fs.writeFileSync(path.join(out, `${name}.svg`), renderToStaticMarkup(<GraphSVG sheet={s} forExport />).replace(/^<svg (?![^>]*xmlns=)/, '<svg xmlns="http://www.w3.org/2000/svg" '));
    for (const style of ['short', 'exact'] as const) {
      const code = graphCode(s, style);
      if (style === 'short' && EXACT_ONLY.includes(name)) { expect(code).toBeNull(); continue; }
      expect(code).toContain('d <- experiments[["Table \\"A\\" – µ"]]');
      expect(/^# SHORT VERSION, NOT AN EXACT COPY/.test(code!)).toBe(style === 'short');
      const r = await engine.call('run_r', { code, name: s.name, ...tableForR(effectiveData(s)), ...graphInches(s), res: out ? 192 : 72 });
      if (out) { fs.writeFileSync(path.join(out, `${name}.${style}.R`), code!); if (r.image) fs.writeFileSync(path.join(out, `${name}.${style}.png`), Buffer.from([].concat(r.image).join(''), 'base64')); }
      expect(r.error ?? null).toBeNull();
      expect(r.output).not.toMatch(/Warning/);
      expect(r.image).toBeTruthy();
    }
  }, 120000);
});
