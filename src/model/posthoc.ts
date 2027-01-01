// Post hoc tests: which ones are valid after a test, and which of them fits this experiment best.
// The advice looks at the design only (what is compared, how many values, repeated or not, how different the spread is), never at the P values:
// choosing a post hoc test by its result would make false positives more likely.
import type { AnalysisRequest, Sheet, TableData } from '../types';
import { effectiveData, groupedAsColumns } from './extract';

export interface PostHoc { v: string; label: string; note: string }
export interface Advice { v: string; why: string; /** another test that suits these values better */ better?: { test: string; posthoc: string; label: string; why: string } }

const SIDAK: PostHoc = { v: 'sidak', label: 'Šídák', note: 'Corrects for all comparisons together and gives confidence intervals.' };
const HOLM_SIDAK: PostHoc = { v: 'holm_sidak', label: 'Holm-Šídák', note: 'Corrects for all comparisons together and finds a little more than Šídák, but gives no confidence intervals.' };
const BONFERRONI: PostHoc = { v: 'bonferroni', label: 'Bonferroni', note: 'The simplest correction for all comparisons together. A little stricter than Šídák.' };
const LSD: PostHoc = { v: 'none', label: "Fisher's LSD", note: 'No correction: the more you compare, the more false positives you get.' };
const DUNNETT: PostHoc = { v: 'dunnett', label: 'Dunnett', note: 'Compares each group with one control group only, so it finds more than a test of every pair.' };
const TUKEY: PostHoc = { v: 'tukey', label: 'Tukey', note: 'Made for comparing every group with every other.' };
const NK: PostHoc = { v: 'newman_keuls', label: 'Newman-Keuls', note: 'Finds more than Tukey, but gives more false positives when there are more than three groups.' };

export const shortName: Record<string, string> = { sidak: 'Šídák', holm_sidak: 'Holm-Šídák', bonferroni: 'Bonferroni', none: "Fisher's LSD", dunnett: 'Dunnett', tukey: 'Tukey', newman_keuls: 'Newman-Keuls', games_howell: 'Games-Howell', tamhane: "Tamhane's T2", dunn: 'Dunn', holm: 'Dunn with Holm', paired_holm: 'Paired t tests with Holm', paired_bonferroni: 'Paired t tests with Bonferroni', paired_none: 'Paired t tests' };

/** What is compared: every pair, each group with a control, or chosen pairs. */
const scope = (a: AnalysisRequest): 'all' | 'control' | 'chosen' => (a.pairs?.length ? 'chosen' : a.family === 'control' ? 'control' : 'all');

/** The post hoc tests that are valid after this test, for what is compared now. Empty when the test has none. */
export function postHocsFor(a: AnalysisRequest | null | undefined): PostHoc[] {
  if (!a) return [];
  const s = scope(a);
  switch (a.test) {
    case 'anova1':
      if (s === 'control') return [DUNNETT, HOLM_SIDAK, SIDAK, BONFERRONI, LSD];
      if (s === 'chosen') return [SIDAK, HOLM_SIDAK, BONFERRONI, LSD];
      return [TUKEY, DUNNETT, NK, HOLM_SIDAK, SIDAK, BONFERRONI, LSD];
    case 'rm_anova': {
      const paired: PostHoc[] = [{ v: 'paired_holm', label: 'Paired t tests, Holm', note: 'A separate paired t test for each pair, with Holm’s correction.' }, { v: 'paired_bonferroni', label: 'Paired t tests, Bonferroni', note: 'A separate paired t test for each pair, with Bonferroni’s correction.' }];
      return s === 'control' ? [DUNNETT, HOLM_SIDAK, SIDAK, BONFERRONI, ...paired, LSD] : [TUKEY, DUNNETT, HOLM_SIDAK, SIDAK, BONFERRONI, ...paired, LSD];
    }
    case 'welch_anova':
      return [{ v: 'games_howell', label: 'Games-Howell', note: 'Like Tukey, but without assuming that the groups have the same spread.' }, { v: 'tamhane', label: "Tamhane's T2", note: 'Does not assume the same spread either, and is stricter. Safer with very small groups.' }];
    case 'kruskal':
      return [{ v: 'dunn', label: 'Dunn', note: 'Compares the ranks that Kruskal-Wallis used, with Bonferroni’s correction.' }, { v: 'holm', label: 'Dunn with Holm', note: 'The same test with Holm’s correction, which finds a little more.' }];
    case 'friedman':
      return [{ v: 'dunn', label: 'Dunn', note: 'Compares the ranks that Friedman’s test used, with Bonferroni’s correction.' }];
    case 'anova2': {
      const by = a.family === 'within_cols' ? 'group' : 'row';
      return [SIDAK, { ...TUKEY, note: `Compares every pair within each ${by}. It corrects for each ${by} on its own, not for all of them together.` }, HOLM_SIDAK, BONFERRONI, LSD];
    }
    default: return [];
  }
}

const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : []);
const sd = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)); };

/** Number of values and spread of each group, as far as the table tells. */
function spread(d: TableData, a: AnalysisRequest): { n: number; sd: number }[] {
  const col = d.kind === 'grouped' ? groupedAsColumns(d)?.data : d.kind === 'column' ? d : null;
  if (!col) return [];
  const use = a.columns?.length ? a.columns : col.groups.map((_, i) => i);
  return use.map((i) => {
    if (col.summary) { const n = col.summary.n[i] ?? 0, e = col.summary.err[i] ?? NaN; return { n, sd: col.summary.error === 'sem' ? e * Math.sqrt(n) : e }; }
    const v = nums(col.values[i]); return { n: v.length, sd: v.length > 1 ? sd(v) : NaN };
  }).filter((g) => g.n > 0);
}

/** The post hoc test that fits this experiment best, and why. */
export function advise(sheet: Pick<Sheet, 'data' | 'excluded'>, a: AnalysisRequest | null | undefined): Advice | null {
  const list = postHocsFor(a);
  if (!a || !list.length) return null;
  const s = scope(a), d = effectiveData(sheet as Sheet);
  if (a.test === 'anova1') {
    const g = spread(d, a), known = g.filter((x) => x.n >= 3 && x.sd > 0).map((x) => x.sd);
    const uneven = known.length > 1 && known.length === g.length && Math.max(...known) > 2 * Math.min(...known);
    const better = uneven && s === 'all' ? { test: 'welch_anova', posthoc: Math.min(...g.map((x) => x.n)) < 6 ? 'tamhane' : 'games_howell', label: "Use Welch's ANOVA", why: 'The spread (SD) of one group is more than twice that of another, and a one-way ANOVA assumes that they are about the same. Welch’s ANOVA does not.' } : undefined;
    if (s === 'control') return { v: 'dunnett', why: 'you compare each group with one control, which is what Dunnett’s test was made for.', better };
    if (s === 'chosen') return { v: 'sidak', why: 'it corrects only for the pairs you chose, and gives confidence intervals.', better };
    return { v: 'tukey', why: 'you compare every group with every other, which is what Tukey’s test was made for. If you only want to compare each group with a control, choose Dunnett.', better };
  }
  if (a.test === 'rm_anova') return s === 'control' ? { v: 'dunnett', why: 'you compare each group with one control, measured in the same subjects.' }
    : { v: 'tukey', why: 'you compare every group with every other. Each comparison uses the differences within the same subjects.' };
  if (a.test === 'welch_anova') {
    const n = Math.min(...spread(d, a).map((x) => x.n));
    return n < 6 ? { v: 'tamhane', why: 'the smallest group has fewer than 6 values, and Games-Howell can then find differences that are not there.' } : { v: 'games_howell', why: 'it does not assume the same spread, and every group has at least 6 values.' };
  }
  if (a.test === 'kruskal' || a.test === 'friedman') return { v: 'dunn', why: list.length > 1 ? 'it is the usual test after Kruskal-Wallis, and works on the same ranks.' : 'it works on the same ranks as Friedman’s test. It is the only one offered here.' };
  if (a.test === 'anova2') return { v: 'sidak', why: `it corrects for the comparisons in all ${a.family === 'within_cols' ? 'groups' : 'rows'} together, and gives confidence intervals.` };
  return null;
}

/** The request with another post hoc test. Dunnett needs a control group; leaving the control needs a test that is valid for every pair. */
export function withPostHoc(a: AnalysisRequest, v: string): AnalysisRequest {
  return v === 'dunnett' ? { ...a, posthoc: v, family: 'control', control: a.control ?? 0, pairs: undefined } : { ...a, posthoc: v };
}

/** After a change of test or of what is compared: keep the post hoc test when it is still valid, otherwise take the recommended one. */
export function fitPostHoc(sheet: Pick<Sheet, 'data' | 'excluded'>, a: AnalysisRequest): AnalysisRequest {
  const list = postHocsFor(a);
  if (!list.length) return a;
  const all = scope(a) === 'all' && a.test !== 'anova2' && a.posthoc === 'dunnett';
  return !all && list.some((p) => p.v === a.posthoc) ? a : { ...a, posthoc: advise(sheet, a)!.v };
}

/** The post hoc test named in a sentence ("… with Bonferroni", "use Holm-Šídák"), if any. */
export function namedPostHoc(t: string): string | null {
  const w = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bholm\W{0,3}sid+ac?k\b/.test(w)) return 'holm_sidak';
  if (/\bsid+ac?k\b/.test(w)) return 'sidak';
  if (/\bbonfer+oni\b/.test(w)) return 'bonferroni';
  if (/\bnewman\b/.test(w)) return 'newman_keuls';
  if (/\bgames\W{0,3}howell\b/.test(w)) return 'games_howell';
  if (/\btamhane/.test(w)) return 'tamhane';
  if (/\bdunn?et+s?\b/.test(w)) return 'dunnett';
  if (/\btuke?y/.test(w)) return 'tukey';
  if (/\blsd\b/.test(w)) return 'none';
  return null;
}
