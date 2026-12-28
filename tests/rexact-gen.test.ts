// Writes Tessera's SVG and the exact R script for each graph of a project, to compare them ($TESSERA_REXACT_OUT).
import { describe, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseProject, svgMarkup } from '../src/export';
import { graphScript, fileSafe } from '../src/model/rscript';
import { exactSupport } from '../src/model/rexact';

const file = process.env.TESSERA_REXACT_PROJECT, out = process.env.TESSERA_REXACT_OUT;
describe.skipIf(!file || !out)('exact R graphs', () => {
  it('writes pairs', () => {
    const p = parseProject(fs.readFileSync(file!, 'utf8'));
    p.sheets.forEach((s, i) => {
      const base = path.join(out!, `${i}-${fileSafe(s.name)}`);
      fs.writeFileSync(base + '.svg', svgMarkup(s));
      fs.writeFileSync(base + '.R', graphScript(s).replace(/ggsave\("[^"]+"/, `ggsave(${JSON.stringify(base + '.pdf')}`));
      console.log(i, s.name, s.graph.type, JSON.stringify(exactSupport(s)));
    });
  });
});
