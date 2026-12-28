// Writes the R scripts Tessera exports for a real project to $TESSERA_RSCRIPT_OUT, so they can be run in R.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseProject } from '../src/export';
import { graphSize } from '../src/graph/GraphSVG';
import { graphScript, figureScripts, fileSafe } from '../src/model/rscript';

const file = process.env.TESSERA_RSCRIPT_PROJECT, out = process.env.TESSERA_RSCRIPT_OUT;
describe.skipIf(!file || !out)('exported R scripts', () => {
  it('writes one script per graph and figure folders', () => {
    const p = parseProject(fs.readFileSync(file!, 'utf8'));
    for (const s of p.sheets) fs.writeFileSync(path.join(out!, `${fileSafe(s.name)}.R`), graphScript(s, { project: 'test' }));
    const layouts = p.layouts?.length ? p.layouts : [{ id: 'f', name: 'Figure 1', widthMm: 174, heightMm: 120, background: '#fff', panelLetters: true, letterSize: 10, letterStyle: 'upper' as const,
      items: p.sheets.slice(0, 4).map((s, i) => ({ id: 'i' + i, type: 'graph' as const, x: 4 + (i % 2) * 86, y: 4 + Math.floor(i / 2) * 58, w: 80, h: 55, sheetId: s.id })) }];
    for (const l of layouts) {
      const dir = path.join(out!, fileSafe(l.name)); fs.mkdirSync(dir, { recursive: true });
      for (const f of figureScripts(l, p.sheets, (it) => { const sh = p.sheets.find((x) => x.id === it.sheetId); if (!sh) return it.h; const z = graphSize(sh); return it.w * z.height / z.width; })) fs.writeFileSync(path.join(dir, f.name), f.content);
    }
    expect(p.sheets.length).toBeGreaterThan(0);
  });
});
