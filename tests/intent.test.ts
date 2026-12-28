import { describe, it, expect } from 'vitest';
import { parseIntents } from '../src/model/intent';
import { sampleProject } from '../src/model/defaults';

const p = { sheets: sampleProject() };
const col = p.sheets.find((s) => s.data.kind === 'column')!;
const grp = p.sheets.find((s) => s.data.kind === 'grouped' && (s.data as { rows: string[]; cols: string[] }).rows.length > 1 && (s.data as { cols: string[] }).cols.length > 1)!;
const labels = (q: string, s = col) => parseIntents(q, s).map((i) => i.label);

describe('command bar', () => {
  const cases: [string, RegExp][] = [
    ['bar graph', /Bar graph/], ['show individual points', /Scatter dot|Show the individual points/], ['violin', /Violin/], ['box and whiskers', /Box/],
    ['make it horizontal', /Horizontal/], ['mean and sem', /SEM/], ['median with iqr', /interquartile/], ['no error bars', /No error bars/],
    ['hide the points', /Hide the individual points/], ['triangles', /Points: triangle/], ['open circles', /open/], ['bigger points', /Bigger points/],
    ['log scale', /Logarithmic Y/], ['y axis 0 to 100', /Y axis range: 0 to 100/], ['ticks every 20', /Y ticks: 20/], ['rotate labels', /45/],
    ['no legend', /Hide the legend/], ['legend top left', /top left/], ['grid lines', /grid/], ['no grid', /No grid/], ['font size 12', /Font size: 12/],
    ['arial font', /Font: Arial/], ['black and white', /grey/], ['colour blind', /Okabe/], ['journal style', /Journal style/], ['show p values', /P values/],
    ['letters instead of brackets', /letters/], ['hide significance', /Hide significance/], ['show n', /Show n/], ['8 x 6 cm', /Graph size: 8 to 6/],
    ['connect means', /Connect the means/], ['transparent bars', /transparent/], ['wider bars', /Wider bars/], ['title Social memory', /Graph title/],
    ['y label Time (s)', /Y axis title “Time \(s\)”/], ['remove title', /Remove the graph title/], ['one sample t test vs 0.5', /One sample t test vs 0.5/],
    ['normality', /Normality/], ['estimation plot', /Estimation/], ['thicker lines', /Thicker lines/], ['zero line', /Line at Y = 0/]
  ];
  it.each(cases)('“%s”', (q, re) => expect(labels(q).join(' | ')).toMatch(re));
  it('grouped tables', () => {
    expect(labels('two way rm anova', grp).join(' | ')).toMatch(/repeated-measures/);
    expect(labels('stacked', grp).join(' | ')).toMatch(/Stacked/);
    expect(labels('heat map', grp).join(' | ')).toMatch(/Heat map/);
    expect(labels('art anova', grp).join(' | ')).toMatch(/Aligned rank/);
  });
  it('no false friends', () => {
    expect(labels('y axis 0 to 100').join(' | ')).not.toMatch(/range$|Error bars: range/);
    expect(labels('hide the points').join(' | ')).not.toMatch(/Show the individual points/);
    expect(labels('no legend').join(' | ')).not.toMatch(/Show the legend/);
  });
  it('is fast', () => {
    const qs = cases.map((c) => c[0]);
    const t0 = performance.now();
    for (let k = 0; k < 50; k++) for (const q of qs) parseIntents(q, col);
    const per = (performance.now() - t0) / (50 * qs.length);
    expect(per).toBeLessThan(2); // milliseconds per keystroke
    console.log(`parseIntents: ${per.toFixed(3)} ms per keystroke`);
  });
});
