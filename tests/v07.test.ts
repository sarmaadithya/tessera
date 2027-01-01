// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseIntents } from '../src/model/intent';
import { plainSummary } from '../src/model/plain';
import { colourBlindClashes, fingerprint, sourceDataWorkbook } from '../src/model/figure';
import { newSheet } from '../src/model/defaults';
import { newLayout, newItem } from '../src/model/layout';
import { templates, emptied } from '../src/model/templates';

const sheet = newSheet('DI', { kind: 'column', groups: ['Control', 'KO', 'Drug'], values: [[1, 2, 3], [2, 3, 4], [5, 6, 7]] }, 'Y');

describe('command bar intents', () => {
  it('one sample test with a value', () => {
    const a = parseIntents('one sample t test vs 0.5', sheet).find((i) => i.kind === 'analysis');
    expect(a && a.kind === 'analysis' && a.analysis).toMatchObject({ test: 'one_sample', mu: 0.5 });
  });
  it('compare two named columns', () => {
    const a = parseIntents('compare KO and Drug', sheet)[0];
    expect(a.kind === 'analysis' && a.analysis).toMatchObject({ test: 'unpaired_t', columns: [1, 2] });
  });
  it('mann-whitney, anova, normality', () => {
    expect((parseIntents('mann whitney', sheet)[0] as any).analysis.test).toBe('mann_whitney');
    expect((parseIntents('one-way anova dunnett', sheet)[0] as any).analysis).toMatchObject({ test: 'anova1', posthoc: 'dunnett' });
    expect((parseIntents('shapiro', sheet)[0] as any).analysis.test).toBe('normality');
  });
  it('graph changes', () => {
    expect(parseIntents('box plot', sheet).some((i) => i.kind === 'graph' && i.patch.type === 'box')).toBe(true);
    expect(parseIntents('mean with SEM', sheet).some((i) => i.kind === 'graph' && i.patch.errorBar === 'sem')).toBe(true);
    expect(parseIntents('title Grip strength', sheet).some((i) => i.kind === 'graph' && i.patch.title === 'Grip strength')).toBe(true);
  });
});

describe('plain-language results', () => {
  it('one-sample headline', () => {
    const p = plainSummary({ special: 'one_sample', mu: 0, rows: [{ name: 'A', mean: 0.3, stat: 9.8, df: 9, p: 0.00001 }, { name: 'B', mean: 0.02, stat: 1.1, df: 9, p: 0.3 }] });
    expect(p.headline).toBe('A differs from 0; B does not.');
  });
  it('two-group comparison', () => {
    const p = plainSummary({ kind: 'column', test_label: 'Unpaired t test', summary: { stat_name: 't', stat: 6.9, df1: 18, p: 0.00001 }, comparisons: [{ a: 'A', b: 'B', diff: 0.25, ci_low: 0.17, ci_high: 0.32, p: 0.00001 }] });
    expect(p.headline).toBe('A and B differ.');
    expect(p.lines[0]).toContain('t(18) = 6.9, P < 0.0001');
  });
  it('errors are explained', () => { expect(plainSummary(null, 'boom').tone).toBe('error'); });
});

describe('figure tools', () => {
  it('flags red/green for colour-blind readers but not Okabe-Ito', () => {
    expect(colourBlindClashes(['#d62728', '#2ca02c']).length).toBeGreaterThan(0);
    expect(colourBlindClashes(['#0072B2', '#E69F00', '#009E73']).length).toBe(0);
  });
  it('fingerprint changes with the data', () => {
    const a = fingerprint(sheet);
    const b = fingerprint({ ...sheet, data: { ...sheet.data, values: [[1, 2, 3], [2, 3, 4], [5, 6, 8]] } as any });
    expect(a).not.toBe(b);
    expect(a).toBe(fingerprint(sheet));
  });
  it('source data workbook has a sheet per panel', () => {
    const l = newLayout('Fig'); l.items.push(newItem('graph', 0, 0, { sheetId: sheet.id }));
    const wb = XLSX.read(sourceDataWorkbook(l, [sheet], () => 'A'), { type: 'array' });
    expect(wb.SheetNames).toEqual(['About', 'A DI']);
    const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets['A DI'], { header: 1 });
    expect(rows[2]).toEqual(['Control', 'KO', 'Drug']);
  });
  it('templates build and can be emptied', () => {
    for (const t of templates) {
      const s = t.make();
      expect(s.name.length).toBeGreaterThan(0);
      const e = emptied(s);
      expect(JSON.stringify(e.data)).not.toMatch(/\d\.\d/);
    }
  });
});
