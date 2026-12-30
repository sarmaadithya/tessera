// @vitest-environment jsdom
// Renders every table type × every graph type (sample data plus any .tessera projects in TESSERA_SAMPLES) to one HTML page,
// with analyses run through the R engine, so broken graphs can be spotted by eye. Output: GALLERY_OUT (default /tmp/gallery.html)
import { it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { createRequire } from 'module';
import path from 'path';
import GraphSVG from '../src/graph/GraphSVG';
import { sampleProject, sampleTable, newSheet } from '../src/model/defaults';
import { parseProject } from '../src/export';
import { analysisArgs } from '../src/model/analysisArgs';
import { allSlots, slotSheet } from '../src/model/slots';
import type { Sheet, TableKind } from '../src/types';

const require = createRequire(import.meta.url);
type V = { t: string; p?: Record<string, unknown>; n?: string };
const variants: Partial<Record<TableKind, V[]>> = {
  column: [{ t: 'bar', p: { horizontal: true }, n: 'horizontal bar' }, { t: 'dot', p: { horizontal: true }, n: 'horizontal dot' }, { t: 'raster' }, { t: 'bar', p: { yBreak: { from: 2, to: 4 } }, n: 'axis break' },
    { t: 'meanerr', p: { connectMeans: true }, n: 'connect means' }, { t: 'dot', p: { pointLabels: 'row', pointOverrides: { '0:0': { color: '#ff0000', shape: 'star', label: 'M1' } } }, n: 'point overrides' },
    { t: 'bar', p: { bracket: { tip: 10, width: 2, gap: 1.5, font: 1.4 } }, n: 'bracket style' }],
  grouped: [{ t: 'bar', p: { stack: 'stacked' }, n: 'stacked' }, { t: 'bar', p: { stack: 'percent' }, n: 'percent' }, { t: 'heatmap' }, { t: 'bar', p: { horizontal: true }, n: 'horizontal grouped' }, { t: 'dot', p: { connectMeans: true }, n: 'grouped connect' }],
  xy: [{ t: 'xy', p: { rightSeries: ['__ALL_BUT_FIRST__'], y2Title: 'Right' }, n: 'right axis' }]
};
const typesFor: Record<TableKind, string[]> = { column: ['dot', 'bar', 'box', 'violin', 'meanerr', 'paired'], grouped: ['bar', 'dot'], nested: ['nested'], xy: ['xy'], survival: ['survival'], contingency: ['contingency'], parts: ['pie'], multivar: ['multivar'] };

it('renders the gallery', async () => {
  const { REngine } = require('../engine/rbridge.cjs');
  const engine = new REngine({ engineDir: path.resolve(__dirname, '../engine') });
  const sheets: { src: string; s: Sheet }[] = sampleProject().map((s) => ({ src: 'sample', s }));
  (['column', 'grouped', 'xy', 'contingency', 'survival', 'parts', 'multivar', 'nested'] as TableKind[]).forEach((k) => sheets.push({ src: 'sampleTable', s: newSheet(`${k} sample`, sampleTable(k), 'Y') }));
  const dir = process.env.TESSERA_SAMPLES;
  if (dir && existsSync(dir)) for (const f of readdirSync(dir).filter((f) => /\.tessera$/i.test(f))) {
    try { parseProject(readFileSync(path.join(dir, f), 'utf8')).sheets.forEach((s) => sheets.push({ src: f, s })); }
    catch (e) { console.log('OPEN FAIL', f, (e as Error).message); }
  }
  const cards: string[] = [];
  const problems: string[] = [];
  for (const { src, s } of sheets) {
    for (const slot of allSlots(s)) {
      const ps = slotSheet(s, slot.id);
      const job = ps.analysis ? analysisArgs(ps) : null;
      if (!job) continue;
      try { const r = await engine.call(job.cmd, job.args); if (slot.id === 'main') s.result = r; else s.extra!.find((e) => e.id === slot.id)!.result = r; }
      catch (e) { problems.push(`${src} / ${s.name} [${ps.analysis?.test}]: R error ${(e as Error).message}`); }
    }
    const list: V[] = [...typesFor[s.data.kind].map((t) => ({ t })), ...(variants[s.data.kind] ?? [])];
    for (const v of list) {
      const t = v.n ?? v.t;
      const patch: Record<string, unknown> = { ...(v.p ?? {}) };
      if (Array.isArray(patch.rightSeries) && s.data.kind === 'xy') patch.rightSeries = s.data.series.slice(1);
      const sh: Sheet = { ...s, graph: { ...s.graph, type: v.t as Sheet['graph']['type'], ...patch } };
      let svg = '';
      try { svg = renderToStaticMarkup(<GraphSVG sheet={sh} forExport />); }
      catch (e) { problems.push(`${src} / ${s.name} [${t}]: render crash ${(e as Error).message}`); continue; }
      if (/NaN|undefined|Infinity/.test(svg)) problems.push(`${src} / ${s.name} [${t}]: SVG contains ${svg.match(/NaN|undefined|Infinity/)![0]}`);
      cards.push(`<div class="c"><div class="l">${src} · ${s.name} · ${t}${s.analysis ? ' · ' + s.analysis.test : ''}</div>${svg}</div>`);
    }
  }
  engine.stop();
  writeFileSync(process.env.GALLERY_OUT ?? require('path').join(require('os').tmpdir(), 'gallery.html'), `<html><body style="font:11px sans-serif;background:#ddd"><style>.c{display:inline-block;vertical-align:top;background:#fff;margin:4px;padding:4px}.c svg{max-width:420px;height:auto}</style>${cards.join('\n')}</body></html>`);
  console.log(`${cards.length} graphs; problems:\n` + problems.join('\n'));
}, 600000);
