// Starting points on the home screen: each template is a ready-made experiment (table, analyses and graph).
import type { Sheet, TableData } from '../types';
import { newSheet, sampleTable, uid } from './defaults';
import { journalStyle } from '../components/FormatPanel';

export interface Template { id: string; title: string; blurb: string; make: () => Sheet }

const extra = (test: string, mu?: number, symbol = '#') => ({ id: uid(), analysis: { test, mu }, result: null, resultError: null, mark: { show: true, symbol } });

export const templates: Template[] = [
  {
    id: 'vs-zero', title: 'Groups vs 0 and each other', blurb: 'e.g. a discrimination or preference index: # each group vs 0, * between groups',
    make: () => {
      const s = newSheet('Preference index', { kind: 'column', groups: ['Control', 'Treated'], values: [[0.33, 0.21, 0.53, 0.22, 0.6, 0.32, 0.29, 0.26, 0.22, 0.52], [-0.12, 0.19, -0.18, -0.1, 0, 0.07, 0.14, 0.17, 0.07, -0.18]] },
        'Preference index', { analysis: { test: 'unpaired_t', columns: [0, 1] } });
      s.extra = [extra('one_sample', 0)];
      s.graph = { ...journalStyle(s.graph), type: 'bar' };
      return s;
    }
  },
  {
    id: 'two-by-two', title: '2 × 2 with a drug', blurb: 'Four groups paired by treatment, a “Drug − − + +” row and journal styling',
    make: () => {
      const s = newSheet('Grip strength', { kind: 'column', groups: ['WT', 'KO', 'WTd', 'KOd'], values: [
        [1.6, 1.51, 1.44, 1.52, 1.49, 1.4, 1.4, 1.48, 1.64, 1.49], [0.93, 1.12, 0.93, 1.09, 0.98, 0.75, 1.05, 0.78, 0.94, 0.98],
        [1.48, 1.57, 1.49, 1.37, 1.45, 1.52, 1.64, 1.55, 1.51, 1.45], [1.3, 1.3, 1.38, 1.21, 1.41, 1.14, 1.23, 1.06, 1.55, 1.41]] },
        'Grip strength (N)', { analysis: { test: 'anova1', posthoc: 'tukey' } });
      s.extra = [extra('one_sample', 0)];
      s.graph = { ...journalStyle(s.graph), type: 'bar', gapsAfter: [1], xRows: [{ label: 'Drug', values: { WT: '−', KO: '−', WTd: '+', KOd: '+' } }], palette: 'journal' };
      return s;
    }
  },
  { id: 'groups', title: 'Compare several groups', blurb: 'One-way ANOVA with Tukey’s multiple comparisons', make: () => { const s = newSheet('Groups', sampleTable('column'), 'Response', { analysis: { test: 'anova1', posthoc: 'tukey' } }); s.graph.type = 'dot'; return s; } },
  {
    id: 'paired', title: 'Before and after', blurb: 'The same subjects measured twice: paired t test, lines joining each subject',
    make: () => { const s = newSheet('Before and after', { kind: 'column', groups: ['Before', 'After'], values: [[12, 15, 11, 18, 14, 16, 13, 17], [16, 19, 13, 22, 15, 21, 18, 20]] }, 'Response', { analysis: { test: 'paired_t', columns: [0, 1] } }); s.graph.type = 'paired'; return s; }
  },
  { id: 'two-factor', title: 'Two factors', blurb: 'Genotype × treatment, two-way ANOVA', make: () => newSheet('Two factors', sampleTable('grouped'), 'Response', { analysis: { test: 'anova2', posthoc: 'sidak' } }) },
  {
    id: 'dose', title: 'Dose–response curve', blurb: 'Four-parameter logistic fit with EC50',
    make: () => { const s = newSheet('Dose response', sampleTable('xy'), 'Response (%)', { analysis: { test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true } }); s.graph.xLog = true; s.graph.xTitle = 'Agonist (M)'; return s; }
  },
  { id: 'survival', title: 'Survival', blurb: 'Kaplan–Meier curves with the log-rank test', make: () => newSheet('Survival', sampleTable('survival'), undefined, { analysis: { test: 'survival' } }) },
  {
    id: 'correlation', title: 'Correlation', blurb: 'Two measurements per subject: Pearson r and a regression line',
    make: () => {
      const x = [2.1, 3.4, 4.0, 5.2, 5.9, 6.8, 7.5, 8.9, 9.6, 10.8, 11.5, 12.9];
      const y = [10.2, 13.1, 12.4, 16.8, 15.9, 19.7, 21.3, 22.0, 25.6, 24.9, 28.7, 30.2];
      const s = newSheet('Correlation', { kind: 'xy', xName: 'Measure A', x, series: ['Subjects'], reps: 1, values: y.map((v) => [[v]]) }, 'Measure B', { analysis: { test: 'xy', analysis: 'linear' } });
      s.graph.xTitle = 'Measure A'; return s;
    }
  }
];

/** Same table structure with the values removed, for starting from scratch. */
export function emptied(s: Sheet): Sheet {
  // every number in a table is a data value except the replicate count
  const blank = (d: TableData): TableData => JSON.parse(JSON.stringify(d), (k, v) => (typeof v === 'number' && k !== 'reps' ? null : v));
  return { ...s, data: blank(s.data), result: null, resultError: null, extra: (s.extra ?? []).map((e) => ({ ...e, result: null })) };
}
