// @vitest-environment jsdom
// Draws every graph type for docs/USER_GUIDE.md, with its statistics run in R. Only runs when GUIDE_OUT names a folder:
//   GUIDE_OUT=docs/images/graphs npx vitest run tests/guide-images.test.tsx   (needs rsvg-convert)
import { it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { execFileSync } from 'child_process';
import { mkdirSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { figs } from './guide-figures';
import GraphSVG from '../src/graph/GraphSVG';
import { analysisArgs } from '../src/model/analysisArgs';
import { allSlots, slotSheet } from '../src/model/slots';

const require = createRequire(import.meta.url);
const OUT = process.env.GUIDE_OUT;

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
