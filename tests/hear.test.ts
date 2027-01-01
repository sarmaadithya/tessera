import { expect, test } from 'vitest'; import { hear } from '../src/voice/hear'; import { newSheet } from '../src/model/defaults'; import { parseIntents } from '../src/model/intent';
const sheet = newSheet('Doses', { kind: 'column', groups: ['Vehicle', 'Drug one', 'Drug five'], values: [[1, 2, 3], [2, 3, 4], [4, 5, 6]] } as any, 'Response', {}) as any;
const does = (t: string) => { const h = hear(t, sheet); return h.sure ? h.steps.map((s) => s.label).join(' + ') : 'asks: ' + h.maybe.map((m) => m.text).join(', '); };
test.each([
  ['Run a one way and over with two key', 'One-way ANOVA with Tukey’s test'], ['Man with me test.', 'Mann-Whitney test: Vehicle vs Drug one'], ['Protocol Wallace test.', 'Kruskal-Wallis test'], ['Bar graph with scm', 'Bars, Error bars: mean ± SEM'], ['Bar graph with same.', 'Bars, Error bars: mean ± SEM'],
  ['High the legend.', 'Hide the legend'], ['Make it a box dot and compare all groups', 'Box plot + One-way ANOVA with Tukey’s test'], ['Export yes video.', 'Export the graph as PDF'], ['And do.', 'Undo'], ['Why access from zero to one hundred and twenty', 'Y axis starts at 0, Y axis range: 0 to 120'],
  ['Unpaired t test', 'Unpaired t test: Vehicle vs Drug one'], ['On parity test', 'Unpaired t test: Vehicle vs Drug one'], ['Parity test', 'Paired t test: Vehicle vs Drug one'], ['t test', 'asks: unpaired t test, paired t test'], ['Use aerial.', 'Font: Arial']
])('%s', (said, want) => expect(does(said)).toBe(want));
test('typed: unpaired is not paired, and a drug is not a rug', () => { expect((parseIntents('unpaired t test', sheet)[0] as any).analysis.test).toBe('unpaired_t'); expect(parseIntents('compare vehicle and drug one', sheet).some((i) => i.label === 'Raster plot')).toBe(false); });
