// Several requests in one sentence, typed or spoken; later parts leave words out.
import { expect, test } from 'vitest'; import { parseIntents } from '../src/model/intent'; import { hear } from '../src/voice/hear'; import { templates } from '../src/model/templates';
const sheet = () => { const s = templates.map((t) => t.make()).find((x) => x.data.kind === 'column' && x.data.groups.length >= 3)!; if (s.data.kind === 'column') { s.data.groups = ['Saline', 'Low', 'High', 'KO'].slice(0, s.data.groups.length); } return s; };
test.each<[string, string[]]>([
  ['can you change the colour of the first bar to white, second to yellow, third to violet', ['Saline white, Low yellow, High violet']],
  ['Can you change the color of the first bar to green, second bar to white and third bar to violet?', ['Saline green, Low white, High violet']],
  ['make the first bar white and make the rest grey', ['Saline white, Low grey, High grey, KO grey']],
  ['hide the legend and the points', ['Hide the legend', 'Hide the individual points']], ['make the points black and bigger', ['Black points', 'Bigger points']], ['make the points bigger and the bars narrower', ['Bigger points', 'Narrower bars']],
  ['box plot, first box white, second yellow, hide the legend and run a one-way ANOVA', ['Box plot', 'Saline white, Low yellow', 'Hide the legend', 'One-way ANOVA']],
  ['use SEM, wider bars, black points and Arial', ['Error bars: mean ± SEM', 'Wider bars', 'Black points', 'Font: Arial']],
  ['Convert this into a bar graph and to a one-way unowa and also check for normalization.', ['Bars', 'One-way ANOVA', 'Normality tests']],
  ['make the bars blue and the points black', ['All data sets blue', 'Black points']], ['one-way ANOVA and Tukey', ['One-way ANOVA']], ['mean and SD', ['Error bars: mean ± SD']]
])('%s', (t, want) => {
  const typed = parseIntents(t, sheet()).map((i) => i.label), said = hear(t, sheet()).steps.map((s) => s.label).join(', ');
  if (!/unowa/.test(t)) expect([...typed].sort()).toEqual([...want].sort()); // a word heard wrongly is put right only when it was spoken
  for (const w of want) expect(said).toContain(w); if (!want.includes('Bars')) expect(said.split(', ')).not.toContain('Bars');
});
