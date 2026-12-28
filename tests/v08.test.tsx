// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sampleProject, newSheet, sampleTable } from '../src/model/defaults';
import { shareHTML } from '../src/model/share';
import { adjustP, methodsText, projectPs, tableForR } from '../src/components/Tools';
import { addView, switchView, removeView, viewList, formatOf, pasteFormat } from '../src/model/views';
import { analysisArgs } from '../src/model/analysisArgs';
import { tableFromLinked } from '../src/components/ImportDialog';
import type { Project } from '../src/types';

const project = (): Project => ({ format: 'tessera', version: 1, sheets: sampleProject(), layouts: [] });

describe('v0.8', () => {
  it('adjusts P values like R', () => {
    const p = [0.01, 0.04, 0.03, 0.2];
    expect(adjustP(p, 'holm').map((x) => +x.toFixed(4))).toEqual([0.04, 0.09, 0.09, 0.2]);
    expect(adjustP(p, 'BH').map((x) => +x.toFixed(4))).toEqual([0.04, 0.0533, 0.0533, 0.2]);
    expect(adjustP(p, 'bonferroni')).toEqual([0.04, 0.16, 0.12, 0.8]);
    expect(adjustP(p, 'hochberg').map((x) => +x.toFixed(4))).toEqual([0.04, 0.08, 0.08, 0.2]);
  });
  it('shares a project as one HTML page with the project embedded', () => {
    const html = shareHTML(project(), 'Demo');
    expect(html).toContain('<svg');
    expect(html).toContain('tessera-project');
    expect(html).not.toMatch(/NaN/);
  });
  it('writes methods and lists P values', () => {
    const pr = project();
    pr.sheets[0].result = { kind: 'column', test_label: 'Ordinary one-way ANOVA', posthoc_label: "Tukey's multiple comparisons test", summary: { p: 0.001 } } as never;
    expect(methodsText(pr)).toContain('one-way ANOVA');
    expect(projectPs(pr).length).toBe(1);
  });
  it('gives R the table in wide and long format', () => {
    const t = tableForR(sampleTable('column'));
    expect(t.columns.length).toBeGreaterThan(1);
    expect(t.long!.group.length).toBe(t.long!.value.length);
  });
  it('keeps several graphs per table', () => {
    let s = newSheet('a', sampleTable('column'), 'Y');
    s = { ...s, ...addView(s) };
    s = { ...s, graph: { ...s.graph, type: 'box' } };
    s = { ...s, ...switchView(s, 0) };
    expect(s.graph.type).not.toBe('box');
    expect(viewList(s)[1].graph.type).toBe('box');
    s = { ...s, ...removeView(s) };
    expect(viewList(s).length).toBe(1);
  });
  it('copies formatting without titles', () => {
    const a = newSheet('a', sampleTable('column'), 'Y');
    const f = formatOf({ ...a.graph, title: 'X', palette: 'okabe_ito' });
    expect(f.title).toBeUndefined();
    const g = newSheet('b', sampleTable('grouped'), 'Y');
    expect(pasteFormat(g, { ...f, type: 'violin' }).type).toBe(g.graph.type);
  });
  it('analyses mean/SD/N tables from synthetic values', () => {
    const s = newSheet('s', { kind: 'column', groups: ['A', 'B'], values: [[5.5], [6.9]], summary: { error: 'sd', err: [0.6, 0.35], n: [5, 5] } }, 'Y');
    s.analysis = { test: 'unpaired_t', columns: [0, 1] } as never;
    const job = analysisArgs(s)!;
    const g = (job.args as any).groups;
    const vals = g[0].values as number[];
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / (vals.length - 1));
    expect(m).toBeCloseTo(5.5); expect(sd).toBeCloseTo(0.6); expect(vals.length).toBe(5);
    expect((job.args as any).from_summary).toBe(true);
  });
  it('reads linked CSV with text columns as labels', () => {
    const csv = 'Mouse,Group,Score\nm1,Ctrl,3\nm2,Drug,5\n';
    const d = tableFromLinked(btoa(csv), { path: 'x.csv', sheet: 'Sheet1', target: 'multivar', header: true });
    expect(d.kind).toBe('multivar');
    if (d.kind === 'multivar') { expect(d.vars).toEqual(['Score']); expect(d.labels?.map((l) => l.name)).toEqual(['Mouse', 'Group']); }
  });
});
