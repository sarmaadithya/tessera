// Before-after graphs with the group mean and error bar
import { describe, expect, it } from 'vitest';
import fs from 'fs';
import { newSheet } from '../src/model/defaults';
import { svgMarkup } from '../src/export';
import { parseIntents } from '../src/model/intent';
import { graphFiles } from '../src/model/rscript';

const a = [0.29, 0.12, 0.27, 0.53, 0.38, 0.36, 0.06, 0.18, 0.38, 0.42, -0.04, 0.25], b = [0.47, 0.17, 0.23, 0.34, -0.18, 0.09, 0.15, 0.22, 0.32, 0.24, 0, 0.08]; // drawn at random
const make = (g: object) => { const s = newSheet('Index', { kind: 'column', groups: ['First', 'Second'], values: [a, b] }, 'Index'); return { ...s, graph: { ...s.graph, type: 'paired' as const, ...g } }; };
const circles = (svg: string) => (svg.match(/<circle/g) ?? []).length;

describe('before-after with the group mean', () => {
  it('adds one mean per group and keeps the plain graph as it was', () => {
    const plain = svgMarkup(make({})), mean = svgMarkup(make({ pairedMean: 'beside', pairedNudge: true, errorBar: 'sem', zeroLine: true }));
    expect(circles(mean)).toBe(circles(plain) + 2);
    expect(svgMarkup(make({ errorBar: 'sem' }))).toBe(plain);
    const out = process.env.TESSERA_PAIRED_OUT;
    if (out) { fs.writeFileSync(`${out}/beside.svg`, mean); fs.writeFileSync(`${out}/on.svg`, svgMarkup(make({ pairedMean: 'on', errorBar: 'sem' })));
      const three = make({ pairedMean: 'beside', pairedNudge: true, errorBar: 'sd' }); three.data = { kind: 'column', groups: ['A', 'B', 'C'], values: [a, b, a.map((v) => v + 0.1)] }; fs.writeFileSync(`${out}/three.svg`, svgMarkup(three));
      for (const f of graphFiles(make({ pairedMean: 'beside', pairedNudge: true, errorBar: 'sem', zeroLine: true }), 'r')) fs.writeFileSync(`${out}/${f.name}`, f.content); }
  });
  it('understands it in words', () => {
    const p = Object.assign({}, ...parseIntents('connected dots with mean and SEM', make({ type: 'dot' })).map((i) => (i.kind === 'graph' ? i.patch : {})));
    expect(p).toMatchObject({ type: 'paired', pairedMean: 'beside', errorBar: 'sem' });
  });
});
