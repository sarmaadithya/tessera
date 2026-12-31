// Guess which statistics a table most likely wants, from its shape, its names, its values and its graph.
// Nothing is run automatically: the guesses are offered as "Suggested" buttons, best guess first.
import type { AnalysisRequest, ColumnData, Sheet } from '../types';
import { groupedAsColumns } from './extract';

export interface Suggestion { label: string; a: AnalysisRequest; why?: string }

/** rows or groups that look like repeated measurements over time (Trial 1, Day 3, Pre/Post, 10 min, …) */
const TIME = /\b(trials?|trails?|days?|sessions?|weeks?|months?|hours?|time|blocks?|visits?|baseline|pre|post|before|after|habituation|training|test(ing)?|recall|retention|acquisition|extinction|probe)\b|^\s*[tdpwsb]?\d+(\.\d+)?\s*(h|hr|d|min|s|wk|days?|weeks?)?\s*$/i;
/** groups that are usually measured in the same animal or person (paired / within-subject) */
const WITHIN = /\b(objects?|arms?|sides?|left|right|stable|moving|novel|familiar|old|new|target|other|quadrants?|chambers?|pre|post|before|after|baseline|ipsi|contra|ipsilateral|contralateral|on|off|light|dark|morning|evening|sample|choice)\b/i;
/** measures that are compared with a fixed value (chance) rather than with each other */
const INDEX = /\b(di|d2|discrimination|index|preference|ratio|bias|score|fraction|proportion|alternation|chance)\b/i;
/** measures where chance is one half (or 50 %) */
const HALF = /\b(preference|ratio|fraction|proportion|alternation|choice|correct)\b/i;

/** names like "Trial 1, Trial 2, Trial 3" or "Week 1…": the same word with a running number = repeated measurements */
const numbered = (names: string[]) => {
  const m = names.map((x) => x.trim().match(/^(.*?)\s*(\d+)$/));
  if (names.length < 2 || m.some((x) => !x)) return false;
  return new Set(m.map((x) => x![1].toLowerCase())).size === 1;
};
const timeLike = (names: string[], factor = '') => numbered(names) || names.filter((x) => TIME.test(x)).length >= 2 || (names.length > 1 && TIME.test(factor));

const nums = (v: unknown[][]) => v.flat().filter((x): x is number => typeof x === 'number' && Number.isFinite(x));

/** value a one-sample test should compare with, when the measure looks like an index; null when it doesn't */
function chance(names: string, values: number[]): number | null {
  if (!values.length) return INDEX.test(names) ? 0 : null;
  const min = Math.min(...values), max = Math.max(...values);
  const halfName = HALF.test(names) && !/\b(di|d2|discrimination)\b/i.test(names);
  if (halfName && min >= 0 && max <= 1) return 0.5;
  if (halfName && min >= 0 && max <= 100 && max > 1) return 50;
  if (INDEX.test(names) && min >= -1 && max <= 1) return 0;
  if (min < 0 && min >= -1 && max <= 1 && max > 0) return 0; // e.g. an unnamed discrimination index
  return null;
}

function columnSuggestions(d: ColumnData, names: string, paired: boolean, overTime: boolean): Suggestion[] {
  const g = d.groups.length;
  const values = nums(d.values);
  const mu = chance(names, values);
  const vsChance: Suggestion = { label: mu === null ? 'Each vs 0 (one-sample t)' : `Each vs ${mu} (one-sample t)`, a: { test: 'one_sample', mu: mu ?? 0 }, why: mu === null ? undefined : `Looks like an index, so each group is tested against chance (${mu}).` };
  const normality: Suggestion = { label: 'Normality', a: { test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'] } };
  const pairedT: Suggestion = { label: 'Paired t test', a: { test: 'paired_t', columns: [0, 1] }, why: 'The two groups look like two measurements of the same subjects.' };
  const unpairedT: Suggestion = { label: 'Unpaired t test', a: { test: 'unpaired_t', columns: [0, 1] }, why: 'Two independent groups.' };
  const rm: Suggestion = { label: 'Repeated-measures ANOVA', a: { test: 'rm_anova', posthoc: 'tukey' }, why: overTime ? 'The groups look like repeated measurements over time.' : 'The groups look like measurements of the same subjects.' };
  const one: Suggestion = { label: 'One-way ANOVA', a: { test: 'anova1', posthoc: 'tukey' }, why: 'Three or more independent groups.' };
  let out: Suggestion[];
  if (g <= 1) out = mu === null ? [normality, vsChance] : [vsChance, normality];
  else if (g === 2) out = paired ? [pairedT, unpairedT, vsChance] : [unpairedT, pairedT, vsChance];
  else out = paired || overTime ? [rm, one, vsChance] : [one, rm, vsChance];
  // an index (e.g. a discrimination index) is usually tested against chance first
  if (mu !== null && g > 1) out = [vsChance, ...out.filter((s) => s !== vsChance)];
  return out;
}

/** Ranked guesses for this table: the first one is the best guess. */
export function suggestTests(sheet: Sheet): Suggestion[] {
  const d = sheet.data;
  const graphType = sheet.graph?.type;
  const pairedGraph = graphType === 'paired';
  if (d.kind === 'column') {
    const names = `${sheet.name} ${sheet.graph?.yTitle ?? ''} ${d.groups.join(' ')}`;
    return columnSuggestions(d, names, pairedGraph || !!sheet.repeated || d.groups.filter((x) => WITHIN.test(x)).length >= 2, timeLike(d.groups));
  }
  if (d.kind === 'grouped') {
    const names = `${sheet.name} ${sheet.graph?.yTitle ?? ''} ${d.rowFactor} ${d.colFactor}`;
    const gc = groupedAsColumns(d);
    if (gc) {
      const groups = gc.data.groups;
      const overTime = gc.along === 'rows' ? timeLike(groups, d.rowFactor) : timeLike(groups, d.colFactor);
      const within = pairedGraph || !!sheet.repeated || overTime || groups.filter((x) => WITHIN.test(x)).length >= 2;
      return columnSuggestions(gc.data, `${names} ${groups.join(' ')}`, within, overTime);
    }
    const rowsOverTime = timeLike(d.rows, d.rowFactor);
    const two: Suggestion = { label: 'Two-way ANOVA', a: { test: 'anova2', posthoc: 'sidak' }, why: 'Two factors: rows and columns.' };
    const twoRm: Suggestion = { label: 'Two-way RM ANOVA', a: { test: 'anova2', rm: true, posthoc: 'sidak' }, why: rowsOverTime ? 'The rows look like repeated measurements over time.' : 'The same subjects were measured in every row.' };
    const out = rowsOverTime || sheet.repeated ? [twoRm, two] : [two, twoRm];
    const pairs = autoPairs(d.cols);
    const matched = d.cols.filter((x) => WITHIN.test(x)).length >= 2;
    // paired tests only where the data sets look like measurements of the same subjects (Stable/Moving, …)
    if (pairs.length && (matched || d.cols.length === 2)) {
      const names = pairs.map(([i, j]) => `${d.cols[i]} vs ${d.cols[j]}`);
      const pairedRows: Suggestion = { label: pairs.length > 1 ? `Paired t tests per row (${pairs.length} pairs)` : 'Paired t test per row', a: { test: 'multiple_t', paired: true, correction: 'holm_sidak', pairs } as AnalysisRequest,
        why: `${names.join(', ')} look like two measurements of the same subjects, compared in each row.` };
      if (matched) out.unshift(pairedRows); else out.push(pairedRows);
    }
    const mu = chance(`${names} ${d.cols.join(' ')}`, nums(d.values.flat()));
    if (mu !== null) out.unshift({ label: `Each group vs ${mu} (one-sample t)`, a: { test: 'one_sample', mu }, why: `Looks like an index, so each group in each row is tested against chance (${mu}).` });
    out.push({ label: 'Aligned rank transform ANOVA (nonparametric)', a: { test: 'art', rm: rowsOverTime || sheet.repeated || undefined } });
    out.push({ label: 'Normality of each group', a: { test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'] } });
    return out;
  }
  if (d.kind === 'xy') return [{ label: 'Linear regression', a: { test: 'xy', analysis: 'linear' } }, { label: 'Correlation', a: { test: 'xy', analysis: 'correlation' } }];
  if (d.kind === 'multivar') return [{ label: 'Correlation matrix', a: { test: 'multivar', analysis: 'correlation_matrix' } }];
  if (d.kind === 'survival') return [{ label: 'Survival curves (log-rank)', a: { test: 'survival' } }];
  if (d.kind === 'contingency') return [{ label: "Fisher's exact test", a: { test: 'fisher' } }];
  if (d.kind === 'nested') return [{ label: 'Nested t test / ANOVA', a: { test: 'nested' } }];
  if (d.kind === 'parts') return [{ label: 'Fractions of total', a: { test: 'fraction' } }];
  return [];
}

/** Pairs of data sets measured in the same subjects, found from their names:
 *  "Stable Congruent" ↔ "Moving Congruent", "Novel day 1" ↔ "Familiar day 1", … Falls back to the first two. */
export function autoPairs(cols: string[]): [number, number][] {
  const key = (c: string) => c.toLowerCase().replace(WITHIN_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const groups = new Map<string, number[]>();
  cols.forEach((c, i) => { if (!WITHIN_WORDS_TEST.test(c)) return; const k = key(c); groups.set(k, [...(groups.get(k) ?? []), i]); });
  const pairs = [...groups.values()].filter((g) => g.length === 2).map((g) => [g[0], g[1]] as [number, number]);
  return pairs.length ? pairs : cols.length >= 2 ? [[0, 1]] : [];
}
const WITHIN_WORDS = /\b(stable|moving|novel|familiar|left|right|old|new|target|other|pre|post|before|after|baseline|ipsi|contra|ipsilateral|contralateral|on|off|sample|choice)\b/gi;
const WITHIN_WORDS_TEST = /\b(stable|moving|novel|familiar|left|right|old|new|target|other|pre|post|before|after|baseline|ipsi|contra|ipsilateral|contralateral|on|off|sample|choice)\b/i;
