// Understands short commands typed into the command bar, e.g. "one sample t test vs 0", "compare Control and KO",
// "bar graph", "SEM", "palette ocean", "title Grip strength". Rule-based (no network, no AI service needed).
import { askBrackets, spoken } from './brackets';
import { namedPostHoc, postHocsFor } from './posthoc';
import type { AnalysisRequest, GraphSpec, PointShape, Sheet, TableKind } from '../types';
import { allPalettes } from '../palettes';
import { seriesNames, groupedAsColumns } from './extract';
import { formulaOf, startModel } from './modelSpec';
import { askGroups, askItems, askNumber, COLOURS, ORDER, plainer, type ItemIntent } from './items';
import { askActions, askSettings } from './settings';

export type Intent =
  | { kind: 'analysis'; label: string; analysis: AnalysisRequest }
  | ItemIntent;

const num = (s: string) => { const m = s.match(/(-?\d+(?:[.,]\d+)?)/); return m ? Number(m[1].replace(',', '.')) : null; };

interface TestRule { re: RegExp; test: string; label: string; kinds: TableKind[]; needsPair?: boolean }
const TESTS: TestRule[] = [
  { re: /one[\s-]?sample.*wilcoxon|wilcoxon.*(vs|against|=|compared)|signed[\s-]?rank/, test: 'one_sample_wilcoxon', label: 'Wilcoxon signed-rank test vs a value', kinds: ['column'] },
  { re: /one[\s-]?sample|vs\.?\s*-?\d|against\s*-?\d|compared? (to|with)\s*-?\d|different from\s*-?\d|from zero|vs\.? ?zero|against zero/, test: 'one_sample', label: 'One sample t test', kinds: ['column'] },
  { re: /kolmogorov.*(two|2|compare|distribution)|compare distributions|\bks test\b/, test: 'ks2', label: 'Kolmogorov-Smirnov test (two columns)', kinds: ['column'], needsPair: true },
  { re: /descriptive|summary stat|skew|kurtosis|geometric mean|percentile|coefficient of variation|\bcv\b/, test: 'describe', label: 'Descriptive statistics', kinds: ['column'] },
  { re: /frequency|histogram|bins?\b|distribution of values/, test: 'frequency', label: 'Frequency distribution', kinds: ['column'] },
  { re: /normal|shapiro|gaussian|kolmogorov|d'?agostino|anderson/, test: 'normality', label: 'Normality tests', kinds: ['column'] },
  { re: /welch.*anova|anova.*welch|brown[\s-]?forsythe/, test: 'welch_anova', label: "Welch's ANOVA", kinds: ['column'] },
  { re: /repeated|rm[\s-]?anova|within[\s-]?subject/, test: 'rm_anova', label: 'Repeated-measures one-way ANOVA', kinds: ['column'] },
  { re: /friedman/, test: 'friedman', label: 'Friedman test', kinds: ['column'] },
  { re: /kruskal|\bdunn\b|dunn's/, test: 'kruskal', label: 'Kruskal-Wallis test', kinds: ['column'] },
  { re: /three[\s-]?way/, test: 'anova3', label: 'Three-way ANOVA', kinds: ['grouped'] },
  { re: /two[\s-]?way|2[\s-]?way|interaction/, test: 'anova2', label: 'Two-way ANOVA', kinds: ['grouped'] },
  { re: /multiple t|t tests? per row|row by row/, test: 'multiple_t', label: 'Multiple t tests (one per row)', kinds: ['grouped'] },
  { re: /one[\s-]?way|anova|tukey|dunnett|several groups|all groups/, test: 'anova1', label: 'One-way ANOVA', kinds: ['column'] },
  { re: /mann|whitney|\bu[\s-]?test|rank[\s-]?sum|unpaired.*non[\s-]?param|non[\s-]?param.*unpaired/, test: 'mann_whitney', label: 'Mann-Whitney test', kinds: ['column'], needsPair: true },
  { re: /wilcoxon|(?<!un)paired.*non[\s-]?param|non[\s-]?param.*(?<!un)paired/, test: 'wilcoxon', label: 'Wilcoxon matched-pairs test', kinds: ['column'], needsPair: true },
  { re: /(?<!un)(?<!un-)paired|before.*after|matched/, test: 'paired_t', label: 'Paired t test', kinds: ['column'], needsPair: true },
  { re: /welch|(unequal|different) (variances?|sds?)/, test: 'welch_t', label: "Welch's t test", kinds: ['column'], needsPair: true },
  { re: /\bt[\s-]?test|student|unpaired|compare|versus|\bvs\b/, test: 'unpaired_t', label: 'Unpaired t test', kinds: ['column'], needsPair: true },
  { re: /\broc\b|sensitivity|specificity|diagnostic/, test: 'roc', label: 'ROC curve', kinds: ['column'], needsPair: true },
  { re: /bland|altman|agreement/, test: 'bland_altman', label: 'Bland-Altman method comparison', kinds: ['column'], needsPair: true },
  { re: /fisher/, test: 'fisher', label: "Fisher's exact test", kinds: ['contingency'] },
  { re: /chi/, test: 'chisq', label: 'Chi-square test', kinds: ['contingency'] },
  { re: /log[\s-]?rank|kaplan|survival/, test: 'survival', label: 'Survival analysis', kinds: ['survival'] },
  { re: /nested|mixed/, test: 'nested', label: 'Nested analysis', kinds: ['nested'] },
  { re: /\bks\b.*two|two.*sample.*kolmogorov/, test: 'ks2', label: 'Kolmogorov-Smirnov test (two columns)', kinds: ['column'], needsPair: true },
  { re: /\bdescribe\b|summary statistics|descriptive|statistics of each/, test: 'describe', label: 'Descriptive statistics', kinds: ['column'] }
];

const twoWayPostHoc = (t: string) => { const ph = namedPostHoc(t); return ph && postHocsFor({ test: 'anova2' }).some((p) => p.v === ph) ? ph : 'sidak'; };
/** grouped tables with rows × data sets */
const GROUPED: { re: RegExp; a: (t: string, cols: string[]) => AnalysisRequest; label: string }[] = [
  { re: /(art|aligned rank|non[\s-]?parametric).*(two[\s-]?way|anova)|two[\s-]?way.*non[\s-]?parametric|\bart\b/, a: (t) => ({ test: 'art', rm: /repeated|rm\b|within|over time|same (mice|animals|subjects)/.test(t) || undefined }), label: 'Aligned rank transform ANOVA (nonparametric two-way)' },
  { re: /(two[\s-]?way|2[\s-]?way).*(repeated|rm\b|within)|(repeated|rm).*(two[\s-]?way|2[\s-]?way|anova)|mixed[\s-]?design|split[\s-]?plot/, a: (t) => ({ test: 'anova2', rm: true, rmBoth: /both/.test(t) || undefined, posthoc: twoWayPostHoc(t) }), label: 'Two-way repeated-measures ANOVA' },
  { re: /wilcoxon.*(per|each) row|multiple wilcoxon|(?<!un)paired.*non[\s-]?param.*row/, a: () => ({ test: 'multiple_t', paired: true, nonparametric: true, correction: 'holm_sidak' }), label: 'Multiple Wilcoxon tests (one per row)' },
  { re: /mann.*(per|each) row|multiple mann|unpaired.*non[\s-]?param.*row/, a: () => ({ test: 'multiple_t', nonparametric: true, correction: 'holm_sidak' }), label: 'Multiple Mann-Whitney tests (one per row)' },
  { re: /(?<!un)paired.*(per|each|every) row|(?<!un)paired t tests|multiple paired/, a: () => ({ test: 'multiple_t', paired: true, correction: 'holm_sidak' }), label: 'Paired t tests per row' },
  { re: /one[\s-]?sample.*wilcoxon|wilcoxon.*(vs|against)|signed[\s-]?rank/, a: (t) => ({ test: 'one_sample_wilcoxon', mu: num(t.replace(/one[\s-]?sample/, '')) ?? 0 }), label: 'Wilcoxon signed-rank test vs a value (each cell)' },
  { re: /one[\s-]?sample|vs\.?\s*-?\d|against\s*-?\d|from zero|chance|different from\s*-?\d/, a: (t) => ({ test: 'one_sample', mu: num(t.replace(/one[\s-]?sample/, '')) ?? 0 }), label: 'One sample t test (each cell)' },
  { re: /normal|shapiro|gaussian|qq/, a: () => ({ test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'] }), label: 'Normality of each group' }
];
const XY: { re: RegExp; analysis: string; model?: string; label: string }[] = [
  { re: /inhibit|ic50/, analysis: 'nonlinear', model: 'inh_fpl', label: 'log(inhibitor) vs. response (four parameters)' },
  { re: /two[\s-]?phase.*decay|biexponential/, analysis: 'nonlinear', model: 'two_phase_decay', label: 'Two-phase decay' },
  { re: /association|on[\s-]?rate|kon\b/, analysis: 'nonlinear', model: 'one_phase_assoc', label: 'One-phase association' },
  { re: /saturation|binding|bmax|\bkd\b/, analysis: 'nonlinear', model: 'one_site_specific', label: 'One site — specific binding' },
  { re: /gaussian|bell[\s-]?shaped|peak/, analysis: 'nonlinear', model: 'gaussian', label: 'Gaussian' },
  { re: /boltzmann|activation curve|v50/, analysis: 'nonlinear', model: 'boltzmann', label: 'Boltzmann sigmoid' },
  { re: /quadratic|polynomial|second order/, analysis: 'nonlinear', model: 'quadratic', label: 'Quadratic polynomial' },
  { re: /segment|broken[\s-]?stick|two lines|breakpoint/, analysis: 'nonlinear', model: 'segmental', label: 'Segmental linear regression' },
  { re: /exponential growth|doubling/, analysis: 'nonlinear', model: 'exp_growth', label: 'Exponential growth' },
  { re: /logistic growth|gompertz/, analysis: 'nonlinear', model: 'logistic_growth', label: 'Logistic growth' },
  { re: /sine|periodic|circadian|oscillat/, analysis: 'nonlinear', model: 'sine', label: 'Sine wave' },
  { re: /correlat|pearson|spearman/, analysis: 'correlation', label: 'Correlation' },
  { re: /linear|regression|slope/, analysis: 'linear', label: 'Simple linear regression' },
  { re: /dose|ec50|ic50|sigmoid|four[\s-]?param|4[\s-]?param|logistic/, analysis: 'nonlinear', model: 'fpl', label: 'Dose-response (four parameters)' },
  { re: /michaelis|enzyme|km\b|vmax/, analysis: 'nonlinear', model: 'michaelis', label: 'Michaelis-Menten' },
  { re: /decay|half[\s-]?life/, analysis: 'nonlinear', model: 'exp_decay', label: 'Exponential decay' },
  { re: /area under|\bauc\b/, analysis: 'auc', label: 'Area under the curve' }
];

/** Columns named in the text ("compare Control and KO"), in the order they appear. */
function namedColumns(text: string, names: string[]): number[] {
  const t = text.toLowerCase();
  return names.map((n, i) => ({ i, at: t.indexOf(n.toLowerCase()) })).filter((x) => x.at >= 0 && x.i >= 0).sort((a, b) => a.at - b.at).map((x) => x.i);
}

/** What somebody asks for in words, one request or several: "bar graph, first bar white, second yellow, hide the legend and run a one-way ANOVA".
 *  Later parts borrow the verb and the thing from the part before: "hide the legend and the points", "make the points black and bigger". */
export function parseIntents(asked: string, sheet: Sheet, experiments: string[] = []): Intent[] {
  // "make the points a bit bigger" → "bigger points"
  const free0 = /\b(?:titles?|titled|labell?ed|rename|call|name|note|write|text|prefix|suffix)\b/i.test(asked);
  const text = (free0 ? asked : spoken(asked)).replace(/\b(?:make )?(?:the |my |all )*(?<!error )(points?|dots?|bars?|boxes|lines|text|font|labels) (?:should be |to be |are )?(?:(?:a )?(?:bit|little|lot|much|even|slightly|way) )*(bigger|larger|smaller|wider|narrower|thicker|thinner)\b/gi, '$2 $1');
  // a title, a name or a note is free text: it is cut only where a new wish begins
  const free = /\b(?:titles?|titled|labell?ed|rename|call|name|note|write|add (?:the )?text|prefix|suffix)\b/i.test(text), whole = parseOne(text, sheet, experiments);
  // "the line between the first and the second group" is one wish, not two
  if (!free && /\bbetween\b[^,]*\band\b/i.test(text) && !/\b(?:and|then)\b\s+(?:then |also |please )*(?:hide|show|make|use|add|remove|turn|set|change|run|put|move|compare|delete)\b/i.test(text)) { const br = askBrackets(text, sheet); if (br.length) return br; }
  if (free && !/(?:,|\band\b|\bthen\b)\s+(?:then |also |please )*(?:hide|show|make|use|add|remove|turn|set|change|run|put|move|compare)\b/i.test(text)) return whole;
  const cut = (free ? text.split(/\s*(?:,|\band\b|\bthen\b)\s+(?:then |also |please )*(?=(?:hide|show|make|use|add|remove|turn|set|change|run|put|move|compare)\b)/i) : text.split(/\s*[,;]\s*(?:and\s+)?(?:(?:then|also|please)\s+)*|\s+and\s+(?:(?:then|also|please)\s+)*|\s+(?:then|also|plus)\s+/i)).filter((x) => x.trim()); if (cut.length < 2) return whole;
  const names = seriesNames(sheet.data), join: { t: string; colour: boolean }[] = [];
  for (const t of cut) { const colour = colourWords(t, names), last = join[join.length - 1]; if (colour && last?.colour) last.t += `, ${t}`; else join.push({ t, colour }); }
  const VERB = /^(?:(?:can|could|would|will) you |please |i(?:'d| would)? (?:want|like)(?: you)?(?: to)? |now )*(hide|show|remove|make|use|add|turn|set|change|delete|no|without|draw)\b/i, THINGS = /\b(points?|dots?|bars?|error bars?|text|font|lines?|legend|graph|symbols?|labels?)\b/i;
  let cur = sheet; // each part builds on the one before it
  const found: Intent[] = [], failed: string[] = []; let verb = '', thing = '';
  for (const { t } of join) {
    const v = VERB.exec(t)?.[1]; if (v) verb = v;
    const own = THINGS.exec(t)?.[1]; if (own) thing = own;
    const how = v || !verb ? [t] : /^(?:hide|remove|delete|no|without)$/i.test(verb) ? [`${verb} ${t}`, t] : [t, `${verb} ${t}`];
    if (!own && thing && /^(?:much |even |a (?:bit|little) )*[a-z]+(?:er)?$/i.test(t.trim()) && /er$|^(?:black|white)$/i.test(t.trim())) how.unshift(`${t} ${thing}`); else if (!own && thing) how.push(`${t} ${thing}`, `${thing} ${t}`);
    const its = how.map((x) => parseOne(x, cur, experiments)).find((x) => x.length); if (its) { found.push(...its); its.forEach((i) => { if (i.kind === 'graph') cur = { ...cur, graph: { ...cur.graph, ...i.patch } }; }); } else failed.push(t);
  }
  const list: Intent[] = []; const seen = new Set<string>(), sameTest = new Set<string>();
  for (const i of found) { if (i.kind === 'analysis') { const k = `${i.analysis.test}:${i.analysis.analysis ?? ''}`; if (sameTest.has(k)) continue; sameTest.add(k); } if (seen.has(i.label)) continue; seen.add(i.label); list.push(i); }
  return list.length > whole.length || (list.length && !failed.length && (list.length === whole.length || !STATS.test(plainer(text)))) ? list : whole;
}

/** Words that ask for a test: then groups are what is compared, not what is painted. */
const STATS = /\b(?:anova|t[\s-]?tests?|tests?|tukey|dunnett|sidak|bonferroni|kruskal|wallis|whitney|wilcoxon|friedman|compare|comparison|versus|vs|against|regression|correlat\w*|normality|model|statistics)\b/;
const free1 = (t: string) => /\b(?:titles?|titled|labell?ed|rename|call|name|note|write|prefix|suffix)\b/i.test(t);
/** One wish: first the items of the graph by name (items.ts, settings.ts), then the rules below for what is left. */
function parseOne(text: string, sheet: Sheet, experiments: string[] = []): Intent[] {
  const t = plainer(text); if (t.length < 2) return [];
  const act = askActions(text, sheet, experiments); if (act.length) return act;
  if (!free1(text)) { const br = askBrackets(text, sheet); if (br.length) return br; }
  if (!STATS.test(t) || /\b(?:hash|stars?|asterisks?|daggers?) for\b/.test(t)) {
    const groups = askGroups(text, sheet); if (groups.length) return groups;
    const items = askItems(text, sheet); if (items.out.length) { const left = items.rest.replace(/\b(?:please|can|could|would|will|you|i|we|want|like|to|the|a|an|my|this|that|these|those|them|it|its|of|in|into|on|at|for|and|with|as|be|is|are|also|now|just|only|then|make|turn|change|set|colou?rs?|paint|give|use|have|group|groups|each|by|from|same|keep|leave|put|do|let|lets|should|looks?|please|than|so|graph|plot|size|bit|little|show|me|convert)\b/g, ' ').trim(); return left.length > 2 ? [...rules(items.rest, sheet).filter((i) => i.kind === 'graph' && !('pointColor' in i.patch)), ...items.out] : items.out; }
    const chosen = askSettings(text, sheet), old = rules(text, sheet); if (chosen.length) return chosen;
    const n = askNumber(text, sheet); if (n.length && n[0].kind === 'graph') { const key = Object.keys(n[0].patch)[0]; return old.some((i) => i.kind === 'graph' && key in i.patch && !/brackets|stars/i.test(i.label)) ? old : n; }
    return old;
  }
  return rules(text, sheet);
}

function rules(text: string, sheet: Sheet): Intent[] {
  // "not paired", "non-paired", "unmatched" are all unpaired; "not repeated measures" is an ordinary ANOVA
  const t = text.toLowerCase().trim().replace(/\b(?:un|non|not)[\s-]*(?:paired|matched)\b/g, 'unpaired').replace(/\b(?:not|non|no|without)[\s-]*(?:repeated(?:[\s-]*measures?)?|rm)\b/g, ' ');
  if (t.trim().length < 2) return [];
  const out: Intent[] = [];
  const kind = sheet.data.kind;
  const names = seriesNames(sheet.data);
  // "compare Normal and Red light": the names of two groups are only names there. They are taken out before the rules look at the words,
  // so that a group called Normal, Paired or Star maze asks for nothing by itself
  const both = namedColumns(text, names);
  if (both.length >= 2 && /\b(compare|versus|vs|between|against|test|anova)\b/.test(t)) {
    const own = both.map((i) => names[i]).sort((a, b) => b.length - a.length), rest = own.reduce((x, n) => x.replace(n.toLowerCase(), ' '), t).replace(/\s+/g, ' ').trim();
    const its = rules(rest, { ...sheet, data: { ...sheet.data } }).filter((i) => i.kind !== 'graph' || !own.some((n) => i.label.includes(n)));
    const a = its.find((i) => i.kind === 'analysis');
    if (a && a.kind === 'analysis' && kind === 'column') {
      const rule = TESTS.find((x) => x.test === a.analysis.test);
      if (rule?.needsPair) { a.analysis = { ...a.analysis, columns: both.slice(0, 2) }; a.label = `${rule.label}: ${names[both[0]]} vs ${names[both[1]]}`; }
      else if (['anova1', 'kruskal', 'one_sample', 'normality'].includes(a.analysis.test)) a.analysis = { ...a.analysis, columns: both };
      return its;
    }
  }

  // ---- analyses
  if (/mixed[\s-]?model|\blmm\b|\bglmm?\b|linear model|generali[sz]ed linear|random effect|\blme4\b|negative binomial|poisson|logistic model/.test(t) && ['column', 'grouped', 'nested', 'multivar'].includes(kind)) {
    const a = startModel(sheet);
    if (/poisson/.test(t)) { a.glmFamily = 'poisson'; a.modelSpec = { ...a.modelSpec!, family: 'poisson' }; }
    if (/negative binomial/.test(t)) { a.glmFamily = 'negbin'; a.modelSpec = { ...a.modelSpec!, family: 'negbin' }; }
    if (/logistic/.test(t)) { a.glmFamily = 'binomial'; a.modelSpec = { ...a.modelSpec!, family: 'binomial' }; }
    if (a.modelSpec) a.formula = formulaOf(a.modelSpec);
    if (kind === 'multivar') { a.test = 'multivar'; a.analysis = 'mixed'; }
    out.push({ kind: 'analysis', label: 'Linear / mixed model', analysis: a });
  } else if (kind === 'xy') {
    for (const r of XY) if (r.re.test(t)) { out.push({ kind: 'analysis', label: r.label, analysis: { test: 'xy', analysis: r.analysis, model: r.model, xLog: sheet.graph.xLog } }); break; }
  } else if (kind === 'multivar') {
    if (/pca|principal/.test(t)) out.push({ kind: 'analysis', label: 'Principal component analysis', analysis: { test: 'multivar', analysis: 'pca' } });
    else if (/cluster|dendrogram|heat ?map/.test(t)) out.push({ kind: 'analysis', label: 'Hierarchical clustering', analysis: { test: 'multivar', analysis: 'cluster' } });
    else if (/correlat|pearson|spearman|matrix/.test(t)) out.push({ kind: 'analysis', label: 'Correlation matrix', analysis: { test: 'multivar', analysis: 'correlation_matrix' } });
    else if (/regress|predict/.test(t)) out.push({ kind: 'analysis', label: 'Multiple regression', analysis: { test: 'multivar', analysis: 'multiple_regression' } });
  } else if (kind === 'grouped' && !groupedAsColumns(sheet.data)) {
    const g = GROUPED.find((r) => r.re.test(t));
    if (g) { const a = g.a(t, names); out.push({ kind: 'analysis', label: a.mu !== undefined ? `${g.label} vs ${a.mu}` : g.label, analysis: a }); }
    else for (const r of TESTS) if (r.kinds.includes('grouped') && r.re.test(t)) { const a: AnalysisRequest = { test: r.test }; if (r.test === 'anova2') a.posthoc = twoWayPostHoc(t); if (r.test === 'multiple_t') a.correction = 'holm_sidak'; out.push({ kind: 'analysis', label: r.label, analysis: a }); break; }
  } else {
    // grouped tables with one row or one data set run the column tests
    for (const r of TESTS) {
      if (!(r.kinds.includes(kind) || (kind === 'grouped' && r.kinds.includes('column'))) || !r.re.test(t)) continue;
      const a: AnalysisRequest = { test: r.test };
      if (r.test.startsWith('one_sample')) { const v = num(t.replace(/one[\s-]?sample/, '')); a.mu = v ?? 0; }
      if (r.test === 'normality') { a.tests = ['dagostino', 'anderson', 'shapiro', 'ks']; a.lognormal = /log/.test(t); }
      if (r.test === 'anova1') { const ph = namedPostHoc(t); a.posthoc = ph && postHocsFor({ test: 'anova1' }).some((p) => p.v === ph) ? ph : /control/.test(t) ? 'dunnett' : 'tukey'; }
      if (r.test === 'anova2') a.posthoc = twoWayPostHoc(t);
      const cols = namedColumns(text, names);
      if (r.needsPair) a.columns = cols.length >= 2 ? cols.slice(0, 2) : [0, 1];
      else if (cols.length >= 2 && (r.test === 'anova1' || r.test === 'kruskal' || r.test === 'one_sample' || r.test === 'normality')) a.columns = cols;
      const what = r.test.startsWith('one_sample') ? `${r.label} vs ${a.mu}` : r.needsPair ? `${r.label}: ${names[a.columns![0]] ?? 'A'} vs ${names[a.columns![1]] ?? 'B'}` : r.label;
      out.push({ kind: 'analysis', label: what, analysis: a });
      break;
    }
  }

  // ---- graph: every rule is a plain regular expression tried on the few words typed, so this stays instant
  out.push(...graphIntents(t, text, sheet));
  return out;
}


// ------------------------------------------------------------------------------------------------ graph commands

type GKind = 'cat' | 'column' | 'grouped' | 'xy' | 'survival' | 'contingency' | 'parts' | 'multivar' | 'any';
interface GRule { re: RegExp; label: string; patch: Partial<GraphSpec> | ((g: GraphSpec, t: string) => Partial<GraphSpec> | null); kinds?: GKind[] }

/** "no legend", "hide the title", "remove grid lines", "without points", "turn off …" */
const NEG = '(?:no|hide|remove|without|turn off|switch off|get rid of|delete|don\'?t show|do not show|untick)\\s+(?:the\\s+)?';
const neg = (w: string) => new RegExp(`${NEG}(?:${w})`);
const SHAPES: [RegExp, PointShape][] = [
  [/open circles?|hollow circles?|empty circles?/, 'circle-open'], [/open squares?|hollow squares?/, 'square-open'], [/open triangles?|hollow triangles?/, 'triangle-open'], [/open diamonds?/, 'diamond-open'],
  [/circles?|round/, 'circle'], [/squares?/, 'square'], [/upside[\s-]?down triangles?|triangles? down|down triangles?/, 'triangle-down'], [/triangles?/, 'triangle'],
  [/diamonds?/, 'diamond'], [/hexagons?/, 'hexagon'], [/stars?/, 'star'], [/crosses|\bx\b/, 'cross'], [/plus/, 'plus']
];
const numIn = (t: string, re: RegExp) => { const m = t.match(re); return m ? Number(m[1].replace(',', '.')) : null; };
const scale = (v: number, up: boolean, f = 1.25) => +(up ? v * f : v / f).toFixed(2);
const FONTS: [RegExp, string][] = [[/arial|helvetica/, 'Arial, Helvetica, sans-serif'], [/times|serif\b/, '"Times New Roman", Times, serif'], [/calibri/, 'Calibri, Arial, sans-serif'], [/verdana/, 'Verdana, sans-serif'], [/myriad/, '"Myriad Pro", Arial, sans-serif']];

const G: GRule[] = [
  // ---- kinds of graph (column-like tables)
  { re: /(?<!\b(?:error|sem|sd|errors|scale|side|console) )\bbars?\b(?! (?:width|size))|\bbar ?(?:graph|chart|plot)|columns? graph|histogram of means/, label: 'Bars', patch: { type: 'bar' }, kinds: ['cat'] },
  { re: /scatter ?dot|dot ?plot|\bdots?\b(?! colou?r)|individual (points|values|animals|mice)|all (the )?points|show every (point|value)|strip ?(chart|plot)|beeswarm|bee ?swarm/, label: 'Dots', patch: { type: 'dot' }, kinds: ['cat'] },
  { re: /box(plot| plot| and whisker| ?& ?whisker)|^box(es)?$|box graph|whiskers? plot/, label: 'Box plot', patch: { type: 'box' }, kinds: ['cat'] },
  { re: /violin/, label: 'Violin plot', patch: { type: 'violin' }, kinds: ['cat'] },
  { re: /mean (with|and|±|\+-) ?(error|sem|sd)( bars)? only|mean.?error plot|just (the )?means?|means? only|averages? only/, label: 'Averages only', patch: { type: 'meanerr' }, kinds: ['column'] },
  { re: /before.?after|lines? between (points|pairs)|connect(ed)? (dots|points|pairs|subjects|animals)|spaghetti|paired (plot|graph|lines)/, label: 'Paired lines', patch: { type: 'paired' }, kinds: ['column'] },
  { re: /(before.?after|connect(ed)? (dots|points|pairs|subjects|animals)|spaghetti|paired (plot|graph|lines)).*(mean|sem\b|sd\b|error|average)|(mean|sem\b|sd\b|error|average).*(before.?after|connect(ed)? (dots|points|pairs|subjects|animals)|spaghetti|paired (plot|graph|lines))/, label: 'Paired lines and averages', patch: { type: 'paired', pairedMean: 'beside', pairedNudge: true }, kinds: ['column'] },
  { re: /estimation|gardner|altman plot|effect size plot|difference plot/, label: 'Estimation plot', patch: { type: 'estimation' }, kinds: ['column'] },
  { re: /histogram|frequency (distribution|plot|graph)/, label: 'Histogram', patch: { type: 'histogram' }, kinds: ['column'] },
  { re: /\bqq\b|q-q|quantile/, label: 'QQ plot', patch: { type: 'qq' }, kinds: ['column'] },
  { re: /raster|spike|event plot|\brug\b/, label: 'Raster plot', patch: { type: 'raster' }, kinds: ['column'] },
  { re: /heat ?map/, label: 'Heat map', patch: { type: 'heatmap' }, kinds: ['grouped'] },
  { re: /^lines?$|line (graph|plot|chart)|lines? (over|across) (time|days|rows)|time ?course|connect(ing)? (the )?means? across/, label: 'Lines', patch: { type: 'lines' }, kinds: ['grouped'] },
  { re: /\bpie\b/, label: 'Pie chart', patch: { donut: false }, kinds: ['parts'] },
  { re: /donut|doughnut|ring chart/, label: 'Donut chart', patch: { donut: true }, kinds: ['parts'] },
  { re: /volcano/, label: 'Volcano plot', patch: { mvPlot: 'volcano' }, kinds: ['multivar'] },
  { re: /bubble/, label: 'Bubble plot', patch: { mvPlot: 'bubble' }, kinds: ['multivar'] },
  { re: /biplot/, label: 'PCA biplot', patch: { pcaPlot: 'biplot' }, kinds: ['multivar'] },
  { re: /scree/, label: 'Scree plot', patch: { pcaPlot: 'scree' }, kinds: ['multivar'] },
  { re: /loadings?/, label: 'PCA loadings', patch: { pcaPlot: 'loadings' }, kinds: ['multivar'] },
  // ---- orientation, stacking
  { re: /horizontal|sideways|flip|rotate (the )?graph|bars? (going )?across/, label: 'Horizontal graph', patch: { horizontal: true }, kinds: ['cat'] },
  { re: /vertical|upright/, label: 'Vertical graph', patch: { horizontal: false }, kinds: ['cat'] },
  { re: /100 ?%|percent(age)? stack|stack(ed)? to 100/, label: 'Stacked to 100%', patch: { stack: 'percent', stacked: true, percent: true }, kinds: ['grouped', 'contingency'] },
  { re: /\bstack(ed)?\b(?!.*100)/, label: 'Stacked bars', patch: { stack: 'stacked', stacked: true }, kinds: ['grouped', 'contingency'] },
  { re: /side by side|unstack|grouped bars|next to each other/, label: 'Bars side by side', patch: { stack: 'none', stacked: false, percent: false }, kinds: ['grouped', 'contingency'] },
  // ---- error bars and centre
  { re: /\bsem\b|standard error|s\.e\.m/, label: 'Error bars: mean ± SEM', patch: { errorBar: 'sem' }, kinds: ['cat', 'xy'] },
  { re: /\bsd\b|standard deviation|s\.d\./, label: 'Error bars: mean ± SD', patch: { errorBar: 'sd' }, kinds: ['cat', 'xy'] },
  { re: /\bci\b|confidence interval|95 ?%/, label: 'Error bars: mean ± 95% CI', patch: { errorBar: 'ci95' }, kinds: ['cat', 'xy'] },
  { re: /\brange\b(?!.*\d)|min(imum)? (to|and) max(imum)?(?! whisk)/, label: 'Error bars: range', patch: { errorBar: 'range' }, kinds: ['cat', 'xy'] },
  { re: /median|iqr|interquartile|quartiles/, label: 'Median with interquartile range', patch: { errorBar: 'iqr' }, kinds: ['cat'] },
  { re: neg('error ?bars?|errors?|whiskers'), label: 'No error bars', patch: { errorBar: 'none' }, kinds: ['cat', 'xy'] },
  { re: /error bars? (up|above)( only)?|only (the )?(top|upper)|one[\s-]?sided error/, label: 'Error bars above only', patch: { errorDirection: 'up' }, kinds: ['cat'] },
  { re: /error bars? (both|up and down)|two[\s-]?sided error/, label: 'Error bars both ways', patch: { errorDirection: 'both' }, kinds: ['cat'] },
  { re: /tukey whiskers|1\.5 ?iqr|outliers? as points/, label: 'Whiskers: Tukey (1.5 × IQR)', patch: { whiskers: 'tukey' }, kinds: ['cat'] },
  { re: /whiskers? (to )?min.?max|min.?max whiskers/, label: 'Whiskers: min to max', patch: { whiskers: 'minmax' }, kinds: ['cat'] },
  // ---- points
  { re: neg('points|dots|symbols|individual values|data points'), label: 'Hide the individual points', patch: { showPoints: false }, kinds: ['cat'] },
  { re: /^(show|add|with|plot) (the )?(individual )?(points|dots|data points|values)|points on (the )?bars|dots on (the )?bars/, label: 'Show the individual points', patch: { showPoints: true }, kinds: ['cat'] },
  { re: /narrow|column scatter|\b(?:points|dots)\b.*\b(?:closer|nearer) together|points in a (line|column)|tidy points|aligned points/, label: 'Points in a narrow column', patch: { pointSpread: 'column' }, kinds: ['cat'] },
  { re: /swarm|no overlap|\b(?:points|dots)\b.*\b(?:spread|apart)\b|spread (out )?(the )?points|jitter/, label: 'Points spread without overlap', patch: { pointSpread: 'swarm' }, kinds: ['cat'] },
  { re: /black (points|dots|symbols)|points? (in )?black/, label: 'Black points', patch: { pointColor: 'black' }, kinds: ['cat', 'xy'] },
  { re: /white (points|dots)|points? (in )?white/, label: 'White points', patch: { pointColor: 'white' }, kinds: ['cat', 'xy'] },
  { re: /points? (the )?same colou?r|colou?red (points|dots)|points? match/, label: 'Points the colour of their data set', patch: { pointColor: 'match' }, kinds: ['cat', 'xy'] },
  { re: /darker points|points? darker/, label: 'Darker points', patch: { pointColor: 'darker' }, kinds: ['cat'] },
  { re: /(bigger|larger) (points|dots|symbols)|(points|dots|symbols) (bigger|larger)|increase point size/, label: 'Bigger points', patch: (g) => ({ pointSize: scale(g.pointSize, true) }), kinds: ['cat', 'xy', 'multivar'] },
  { re: /(smaller|tiny) (points|dots|symbols)|(points|dots|symbols) smaller|decrease point size/, label: 'Smaller points', patch: (g) => ({ pointSize: scale(g.pointSize, false) }), kinds: ['cat', 'xy', 'multivar'] },
  { re: /point size\s*(\d+(?:[.,]\d+)?)|(?:points|dots|symbols) (?:size )?(\d+(?:[.,]\d+)?)\s*(?:px|pt)?$/, label: 'Point size', patch: (_g, t) => { const v = numIn(t, /(\d+(?:[.,]\d+)?)/); return v ? { pointSize: v } : null; }, kinds: ['cat', 'xy', 'multivar'] },
  { re: /label (the )?points|point labels|number the points|show row numbers/, label: 'Label each point with its row number', patch: { pointLabels: 'row' }, kinds: ['column'] },
  { re: neg('point labels|labels on points'), label: 'No labels on points', patch: { pointLabels: 'none' }, kinds: ['column'] },
  // ---- bars
  { re: /outline|hollow|unfilled|empty bars|no fill|white bars/, label: 'Outlined bars', patch: { fillMode: 'outline' }, kinds: ['cat'] },
  { re: /\bfilled\b|solid bars|fill (the )?bars/, label: 'Filled bars', patch: { fillMode: 'filled' }, kinds: ['cat'] },
  { re: /transparent|see[\s-]?through|lighter bars|faded|pale bars/, label: 'Half-transparent fill', patch: { fillOpacity: 0.5 }, kinds: ['cat'] },
  { re: /opaque|full colou?r/, label: 'Opaque fill', patch: { fillOpacity: 1 }, kinds: ['cat'] },
  { re: /(wider|thicker|fatter) bars|bars? (wider|thicker|fatter)/, label: 'Wider bars', patch: (g) => ({ barWidth: Math.min(0.95, +(g.barWidth + 0.12).toFixed(2)) }), kinds: ['cat'] },
  { re: /(narrower|thinner|slimmer) bars|bars? (narrower|thinner|slimmer)/, label: 'Narrower bars', patch: (g) => ({ barWidth: Math.max(0.2, +(g.barWidth - 0.12).toFixed(2)) }), kinds: ['cat'] },
  { re: /black (border|outline)s?|borders? black/, label: 'Black borders', patch: { borderColor: 'black' }, kinds: ['cat'] },
  { re: /(colou?red|matching) (border|outline)s?|borders? (the )?same colou?r/, label: 'Borders the colour of the bars', patch: { borderColor: 'match' }, kinds: ['cat'] },
  { re: /bars? (start|from) (at )?(the )?(bottom|axis)/, label: 'Bars start at the bottom of the axis', patch: { barBase: 'axis' }, kinds: ['cat'] },
  { re: /bars? (start|from) (at )?(zero|0)/, label: 'Bars start at zero', patch: { barBase: 'zero' }, kinds: ['cat'] },
  // ---- lines
  { re: /(thicker|bolder|heavier) lines|lines? (thicker|bolder)/, label: 'Thicker lines', patch: (g) => ({ lineWidth: scale(g.lineWidth, true, 1.4) }) },
  { re: /(thinner|finer|lighter) lines|lines? (thinner|finer)|hairline/, label: 'Thinner lines', patch: (g) => ({ lineWidth: scale(g.lineWidth, false, 1.4) }) },
  { re: /connect (the )?means|join (the )?means|line through (the )?means|link (the )?means/, label: 'Connect the means', patch: { connectMeans: true, connectMeansChosen: true }, kinds: ['cat'] },
  { re: neg('connect(ing)? (means|lines?)|lines? between means'), label: 'Don’t connect the means', patch: { connectMeans: false, connectMeansChosen: true }, kinds: ['cat'] },
  { re: /connect (the )?points|join (the )?points|lines? between points/, label: 'Connect the points', patch: { connect: true }, kinds: ['xy'] },
  { re: /zero line|line at (y ?= ?)?0|line at zero|baseline at 0|horizontal line at 0/, label: 'Line at Y = 0', patch: { zeroLine: true }, kinds: ['cat'] },
  { re: neg('zero line|line at (y ?= ?)?0|line at zero'), label: 'No line at Y = 0', patch: { zeroLine: false }, kinds: ['cat'] },
  { re: /dotted (zero|0) line|dashed (zero|0) line/, label: 'Dotted line at Y = 0', patch: { zeroLine: true, zeroLineStyle: 'dotted' }, kinds: ['cat'] },
  // ---- significance
  { re: /p[\s-]?values?|exact p|numbers? instead of stars/, label: 'Show P values', patch: { sigStyle: 'p', showSig: true }, kinds: ['cat'] },
  { re: /stars? and p|both stars/, label: 'Show stars and P values', patch: { sigStyle: 'both', showSig: true }, kinds: ['cat'] },
  { re: /\bstars?\b|asterisks?/, label: 'Show stars', patch: { sigStyle: 'stars', showSig: true }, kinds: ['cat'] },
  { re: /letters|cld|compact letter|a b c labels/, label: 'Compact letters instead of brackets', patch: { sigMode: 'letters', showSig: true }, kinds: ['cat'] },
  { re: /brackets?|bars? for significance|significance lines/, label: 'Significance brackets', patch: { sigMode: 'brackets', showSig: true }, kinds: ['cat'] },
  { re: /show (the )?significance|show stats|add significance|significance on (the )?graph/, label: 'Show significance on the graph', patch: { showSig: true }, kinds: ['cat'] },
  { re: neg('significance|stats|stars|brackets|p values'), label: 'Hide significance', patch: { showSig: false }, kinds: ['cat'] },
  { re: /show ns|not significant|label ns/, label: 'Show “ns”', patch: { showNs: true }, kinds: ['cat'] },
  { re: neg('ns\\b|not significant'), label: 'Hide “ns”', patch: { showNs: false }, kinds: ['cat'] },
  // ---- labels on the graph
  { re: /show (the )?n\b|sample size|number of (animals|mice|subjects|values)|n ?= ?on/, label: 'Show n above each column', patch: { valueLabels: 'n' }, kinds: ['cat'] },
  { re: /show (the )?means? values|label (the )?means|mean values? (on|above)/, label: 'Show mean values', patch: { valueLabels: 'mean' }, kinds: ['cat'] },
  { re: /show (the )?medians?|label (the )?medians/, label: 'Show median values', patch: { valueLabels: 'median' }, kinds: ['cat'] },
  { re: neg('value labels|numbers above|n labels|means? labels'), label: 'No value labels', patch: { valueLabels: 'none' }, kinds: ['cat'] },
  // ---- legend
  { re: neg('legend|key'), label: 'Hide the legend', patch: { showLegend: false } },
  { re: /legend (at |in |to )?(the )?top[\s-]?left/, label: 'Legend top left', patch: { showLegend: true, legendPos: { x: 0.03, y: 0.02 } } },
  { re: /legend (at |in |to )?(the )?top[\s-]?right|legend inside/, label: 'Legend top right', patch: { showLegend: true, legendPos: { x: 0.62, y: 0.02 } } },
  { re: /legend (on |to )?(the )?right|legend outside/, label: 'Legend to the right of the graph', patch: { showLegend: true, legendPos: null } },
  { re: /legend (box|border|frame)|box (around|behind) (the )?legend/, label: 'Box around the legend', patch: { showLegend: true, legendBox: true } },
  { re: /(show|add) (a |the )?legend|^legend$/, label: 'Show the legend', patch: { showLegend: true } },
  // ---- axes
  { re: /log(?!.*\bx\b).*\b(y|axis|scale)\b|log scale|logarithmic|log10|log ?y/, label: 'Logarithmic Y axis', patch: { yLog: true } },
  { re: /linear (y|axis|scale)|no log|not log|normal scale/, label: 'Linear Y axis', patch: { yLog: false } },
  { re: /log ?x|log.*x[\s-]?axis|log(arithmic)? (dose|concentration)/, label: 'Logarithmic X axis', patch: { xLog: true }, kinds: ['xy'] },
  { re: /linear x|x[\s-]?axis linear/, label: 'Linear X axis', patch: { xLog: false }, kinds: ['xy'] },
  { re: /(start|begin)s? (the )?(y[\s-]?axis )?at (zero|0)|y (axis )?from (zero|0)|include zero/, label: 'Y axis starts at 0', patch: { yMin: 0 } },
  { re: /auto(matic)? (y )?(axis|range|scale)|reset (the )?axis|fit (the )?axis/, label: 'Automatic axis range', patch: { yMin: null, yMax: null, yTick: null } },
  { re: /y (?:axis )?(?:range|from)?\s*(-?\d+(?:[.,]\d+)?)\s*(?:to|-|–|until)\s*(-?\d+(?:[.,]\d+)?)/, label: 'Y axis range', patch: (_g, t) => { const m = t.match(/(-?\d+(?:[.,]\d+)?)\s*(?:to|-|–|until)\s*(-?\d+(?:[.,]\d+)?)/); return m ? { yMin: Number(m[1].replace(',', '.')), yMax: Number(m[2].replace(',', '.')) } : null; } },
  { re: /x (?:axis )?(?:range|from)\s*(-?\d+(?:[.,]\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:[.,]\d+)?)/, label: 'X axis range', patch: (_g, t) => { const m = t.match(/(-?\d+(?:[.,]\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:[.,]\d+)?)/); return m ? { xMin: Number(m[1]), xMax: Number(m[2]) } : null; }, kinds: ['xy'] },
  { re: /(?:y )?ticks? (?:every|each|at|of|spacing)\s*(\d+(?:[.,]\d+)?)|(?:y )?steps? of\s*(\d+(?:[.,]\d+)?)|interval\s*(\d+(?:[.,]\d+)?)/, label: 'Y ticks', patch: (_g, t) => { const v = numIn(t, /(\d+(?:[.,]\d+)?)/); return v ? { yTick: v } : null; } },
  { re: /(\d+(?:[.,]\d+)?)\s*decimals?|decimals?\s*(\d+)/, label: 'Decimals on the Y axis', patch: (_g, t) => { const v = numIn(t, /(\d+)/); return v !== null ? { yDecimals: v } : null; } },
  { re: /percent (sign|suffix)|add %|% (sign|on the axis)|y in percent/, label: 'Add % to the Y axis numbers', patch: { ySuffix: '%' } },
  { re: /minor ticks/, label: 'Minor ticks on the Y axis', patch: { yMinor: true } },
  { re: /(y )?(axis )?break|broken axis|cut (the )?axis/, label: 'Break in the Y axis', patch: (g, t) => { const m = t.match(/(-?\d+(?:[.,]\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:[.,]\d+)?)/); return m ? { yBreak: { from: Number(m[1]), to: Number(m[2]) } } : g.yMax ? { yBreak: { from: g.yMax * 0.4, to: g.yMax * 0.7 } } : null; }, kinds: ['cat'] },
  { re: neg('(y )?axis break|broken axis'), label: 'No break in the Y axis', patch: { yBreak: null }, kinds: ['cat'] },
  { re: /(rotate|tilt|angle|slant)(ed)? (the )?(x )?labels?|labels? (at )?45|diagonal labels/, label: 'X labels at 45°', patch: { xLabelAngle: 45 }, kinds: ['cat'] },
  { re: /labels? (at )?90|vertical labels/, label: 'X labels at 90°', patch: { xLabelAngle: 90 }, kinds: ['cat'] },
  { re: /straight labels|horizontal labels|labels? (at )?0\b/, label: 'X labels straight', patch: { xLabelAngle: 0 }, kinds: ['cat'] },
  { re: /grid ?lines?|gridlines|\bgrid\b/, label: 'Horizontal grid lines', patch: { grid: 'y' } },
  { re: neg('grid ?lines?|gridlines|grid'), label: 'No grid lines', patch: { grid: 'none' } },
  { re: /box around|frame|border around|closed axes|full box/, label: 'Frame around the plot', patch: { frame: true } },
  { re: neg('frame|box around|border around'), label: 'No frame around the plot', patch: { frame: false } },
  { re: /offset axes|separate(d)? axes|axes apart/, label: 'Offset axes', patch: { axisStyle: 'offset' } },
  { re: /standard axes|axes touching|joined axes/, label: 'Standard axes', patch: { axisStyle: 'standard' } },
  // ---- text and size
  { re: /(bigger|larger) (text|font|labels|writing)|(text|font) (bigger|larger)|increase (the )?font/, label: 'Bigger text', patch: (g) => ({ fontSize: Math.round(g.fontSize * 1.15) }) },
  { re: /(smaller) (text|font|labels|writing)|(text|font) smaller|decrease (the )?font/, label: 'Smaller text', patch: (g) => ({ fontSize: Math.max(6, Math.round(g.fontSize / 1.15)) }) },
  { re: /font(?: size)?\s*(\d+)|(\d+)\s*(?:pt|point) (?:font|text)/, label: 'Font size', patch: (_g, t) => { const v = numIn(t, /(\d+)/); return v ? { fontSize: +(v / 0.75).toFixed(3) } : null; /* asked in points; the graph counts in pixels */ } },
  { re: /bold (titles|axis titles|labels)|titles? bold/, label: 'Bold titles', patch: { boldTitles: true } },
  { re: /(plain|normal|not bold) titles|un-?bold/, label: 'Titles not bold', patch: { boldTitles: false } },
  { re: neg('title'), label: 'Remove the graph title', patch: { title: '' } },
  { re: /width\s*(\d+(?:[.,]\d+)?)\s*cm|(\d+(?:[.,]\d+)?)\s*cm wide/, label: 'Graph width', patch: (_g, t) => { const v = numIn(t, /(\d+(?:[.,]\d+)?)/); return v ? { widthCm: v } : null; } },
  { re: /height\s*(\d+(?:[.,]\d+)?)\s*cm|(\d+(?:[.,]\d+)?)\s*cm (tall|high)/, label: 'Graph height', patch: (_g, t) => { const v = numIn(t, /(\d+(?:[.,]\d+)?)/); return v ? { heightCm: v } : null; } },
  { re: /(\d+(?:[.,]\d+)?)\s*(?:x|×|by)\s*(\d+(?:[.,]\d+)?)\s*cm/, label: 'Graph size', patch: (_g, t) => { const m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:x|×|by)\s*(\d+(?:[.,]\d+)?)/); return m ? { widthCm: Number(m[1].replace(',', '.')), heightCm: Number(m[2].replace(',', '.')) } : null; } },
  { re: /(make it |graph )?(bigger|larger)$|enlarge|(bigger|larger) (graph|plot|figure)/, label: 'Bigger graph', patch: (g) => ({ widthCm: scale(g.widthCm, true, 1.2), heightCm: scale(g.heightCm, true, 1.2) }) },
  { re: /(make it |graph )?smaller$|shrink|smaller (graph|plot|figure)/, label: 'Smaller graph', patch: (g) => ({ widthCm: scale(g.widthCm, false, 1.2), heightCm: scale(g.heightCm, false, 1.2) }) },
  { re: /(make it |graph )?(wider)$|wider (graph|plot|figure)/, label: 'Wider graph', patch: (g) => ({ widthCm: scale(g.widthCm, true, 1.2) }) },
  { re: /(make it |graph )?(taller)$|(taller|higher) (graph|plot|figure)/, label: 'Taller graph', patch: (g) => ({ heightCm: scale(g.heightCm, true, 1.2) }) },
  { re: /square (graph|plot|shape)/, label: 'Square graph', patch: (g) => ({ heightCm: g.widthCm }) },
  // ---- colours
  { re: /black and white|b ?& ?w|grey ?scale|gray ?scale|no colou?r|monochrome/, label: 'Shades of grey', patch: { palette: 'greys', colorOverrides: {} } },
  { re: /colou?r[\s-]?blind|cvd|accessible colou?rs|okabe/, label: 'Colour-blind-safe colours (Okabe-Ito)', patch: { palette: 'okabe_ito', colorOverrides: {} } },
  { re: /reset colou?rs|default colou?rs|palette colou?rs/, label: 'Palette colours (remove custom colours)', patch: { colorOverrides: {}, barOverrides: undefined } },
  // ---- XY, survival, contingency
  { re: /all (the )?(replicates|points|values)/, label: 'Plot every replicate', patch: { xyPoints: 'all' }, kinds: ['xy'] },
  { re: /means? (only|and error)|mean of replicates|average (the )?replicates/, label: 'Plot the mean of replicates', patch: { xyPoints: 'mean' }, kinds: ['xy'] },
  { re: /show (the )?(fit|curve)|draw (the )?(fit|curve)|fitted (line|curve)/, label: 'Show the fitted curve', patch: { showFit: true }, kinds: ['xy'] },
  { re: neg('fit|curve|fitted line'), label: 'Hide the fitted curve', patch: { showFit: false }, kinds: ['xy'] },
  { re: /confidence band|ci band|shaded (band|area)/, label: '95% confidence band', patch: { fitBand: 'ci', showCIBand: true }, kinds: ['xy', 'survival'] },
  { re: /prediction band/, label: '95% prediction band', patch: { fitBand: 'pi' }, kinds: ['xy'] },
  { re: neg('band|shading'), label: 'No band', patch: { fitBand: 'none', showCIBand: false }, kinds: ['xy', 'survival'] },
  { re: /percent survival|survival in %|as percent/, label: 'Survival in percent', patch: { survPercent: true }, kinds: ['survival'] },
  { re: /fraction survival|as fraction|proportion/, label: 'Survival as a fraction', patch: { survPercent: false }, kinds: ['survival'] },
  { re: /censor(ed)? (marks|ticks)|show censor/, label: 'Show censored subjects', patch: { showCensor: true }, kinds: ['survival'] },
  { re: neg('censor(ed)?( marks| ticks)?'), label: 'Hide censored subjects', patch: { showCensor: false }, kinds: ['survival'] },
  { re: /at[\s-]?risk|number at risk|risk table/, label: 'Number at risk under the graph', patch: { showAtRisk: true }, kinds: ['survival'] },
  { re: /percent(ages)?|as %|show %/, label: 'Show percentages', patch: { percent: true, pieLabels: 'percent' }, kinds: ['contingency', 'parts'] },
  { re: /show (the )?values|counts/, label: 'Show values', patch: { pieLabels: 'value', percent: false }, kinds: ['contingency', 'parts'] }
];

function graphKind(sheet: Sheet): GKind[] {
  const k = sheet.data.kind;
  const cat = k === 'column' || k === 'grouped' || k === 'nested';
  return ['any', ...(cat ? ['cat' as GKind] : []), k === 'nested' ? 'column' : (k as GKind)];
}

/** Whether these words speak of a colour, a symbol or a group, so that they belong with such words next to them. */
export const colourWords = (t: string, names: string[]) => { const low = plainer(t); if (/^(?:please |then |also )*(?:hide|show|put|move|swap|switch|rename|call|leave|remove|drop|bring)\b/.test(low)) return false; return new RegExp(`\\b(?:${Object.keys(COLOURS).join('|')}|circles?|squares?|triangles?|diamonds?|hexagons?)\\b`).test(low.replace(/\b(?:black|white|grey|gray) (?:points?|dots?|borders?|outlines?)\b|\b(?:points?|dots?) (?:black|white)\b/, ' ')) || names.some((n) => n.trim() && low.includes(n.toLowerCase())) || new RegExp(`^(?:the )?(?:${ORDER.join('|')}|last|others?|rest)\\b`).test(low); };

function graphIntents(said: string, text: string, sheet: Sheet): Intent[] {
  const t = said;
  const out: Intent[] = [];
  const g = sheet.graph;
  const kinds = graphKind(sheet);
  // collect the matching rules; when a "no …/hide …" rule matches, its positive twin (same settings) is dropped
  const hits: { r: GRule; p: Partial<GraphSpec> }[] = [];
  for (const r of G) {
    if (r.kinds && !r.kinds.some((k) => kinds.includes(k))) continue;
    if (!r.re.test(t)) continue;
    const p = typeof r.patch === 'function' ? r.patch(g, t) : r.patch;
    if (p) hits.push({ r, p });
  }
  const isNeg = (r: GRule) => r.re.source.startsWith(NEG.slice(0, 8));
  const negKeys = new Set(hits.filter((h) => isNeg(h.r)).map((h) => Object.keys(h.p).sort().join(',')));
  const width = /(?:wider|narrower|thicker|thinner|fatter|slimmer) bars?|bars? (?:wider|narrower|thicker|thinner|fatter|slimmer)/.test(t);
  for (const { r, p } of hits) {
    if (width && ((r.label === 'Bars' && !/bar (?:graph|chart|plot)/.test(t)) || (r.label === 'Points in a narrow column' && !/narrow\b|column|tidy|aligned/.test(t)))) continue;
    if (!isNeg(r) && negKeys.has(Object.keys(p).sort().join(','))) continue;
    let label = r.label;
    if (/^(Point size|Font size|Graph width|Graph height|Y ticks|Decimals)/.test(label)) label += label === 'Font size' ? `: ${+(Number(p.fontSize) * 0.75).toFixed(1)} pt` : `: ${Object.values(p)[0]}`;
    if (label === 'Y axis range' || label === 'X axis range' || label === 'Graph size') label += `: ${Object.values(p).join(' to ')}`;
    out.push({ kind: 'graph', label, patch: p });
    if (out.length >= 8) break;
  }
  // symbol shape: "triangles", "open circles", "square points"
  if (/(point|dot|symbol|marker)s?|shape|^(use )?(open )?(circles?|squares?|triangles?|diamonds?|hexagons?|stars?)$/.test(t) && kinds.some((k) => k === 'cat' || k === 'xy')) {
    const sh = SHAPES.find(([re]) => re.test(t));
    if (sh) out.push({ kind: 'graph', label: `Points: ${sh[1].replace('-open', ' (open)').replace('-', ' ')}`, patch: { pointShape: sh[1] } });
  }
  const font = FONTS.find(([re]) => re.test(t));
  if (font && /font|text|typeface|arial|helvetica|times|calibri|verdana|myriad/.test(t)) out.push({ kind: 'graph', label: `Font: ${font[1].split(',')[0].replace(/"/g, '')}`, patch: { fontFamily: font[1] } });
  if (/journal|publication|paper style|nature style|clean look|neuroscience style/.test(t)) {
    if (g.beforeJournal) out.push({ kind: 'graph', label: 'Switch Journal style off', patch: { ...g.beforeJournal, beforeJournal: undefined } });
    else out.push({ kind: 'graph', label: 'Journal style (mean ± SEM, small black points, thin lines)', patch: { errorBar: 'sem', pointColor: 'black', pointSize: 4, pointSpread: 'column', borderColor: 'black', lineWidth: 1, fontSize: 11, zeroLine: true, barWidth: Math.min(g.barWidth, 0.6), showPoints: true, beforeJournal: { errorBar: g.errorBar, pointColor: g.pointColor, pointSize: g.pointSize, pointSpread: g.pointSpread, borderColor: g.borderColor, lineWidth: g.lineWidth, fontSize: g.fontSize, zeroLine: g.zeroLine, barWidth: g.barWidth, showPoints: g.showPoints } } });
  }
  // palettes by name: "palette ocean", "viridis", "use sunset colours"
  const pal = allPalettes().find((p) => t.includes(p.label.toLowerCase()) || t.includes(p.name.toLowerCase().replace(/_/g, ' ')) || (t.includes('palette') && t.includes(p.name.toLowerCase())));
  if (pal) out.push({ kind: 'graph', label: `Colours: ${pal.label}`, patch: { palette: pal.name, colorOverrides: {} } });
  // colour of one data set: "Control grey", "make KO red", "colour Stable blue"
  // titles: "title Grip strength", "y axis: Time (s)", "x label Day"
  const title = text.match(/^(?:graph\s+|main\s+)?title(?:\s+is|\s+to)?[:\s]+(.+)$/i); if (title) out.push({ kind: 'graph', label: `Graph title “${title[1]}”`, patch: { title: title[1] } });
  const yt = text.match(/^(?:y[\s-]?(?:axis)?\s*(?:title|label|name)?|y label)(?:\s+is|\s+to)?[:\s]+(.+)$/i); if (yt && !/^\s*(-?\d|range|from|log|axis)/i.test(yt[1])) out.push({ kind: 'graph', label: `Y axis title “${yt[1]}”`, patch: { yTitle: yt[1] } });
  const xt = text.match(/^(?:x[\s-]?(?:axis)?\s*(?:title|label|name)?|x label)(?:\s+is|\s+to)?[:\s]+(.+)$/i); if (xt && !/^\s*(-?\d|range|from|log|axis)/i.test(xt[1])) out.push({ kind: 'graph', label: `X axis title “${xt[1]}”`, patch: { xTitle: xt[1] } });
  const ymax = text.match(/y\s*(?:max|maximum|up to|to)\s*(-?\d+(?:[.,]\d+)?)/i); if (ymax && !/\d\s*(to|-)\s*\d/.test(t)) out.push({ kind: 'graph', label: `Y axis up to ${ymax[1]}`, patch: { yMax: Number(ymax[1].replace(',', '.')) } });
  const ymin = text.match(/y\s*(?:min|minimum|from)\s*(-?\d+(?:[.,]\d+)?)/i); if (ymin && !/\d\s*(to|-)\s*\d/.test(t)) out.push({ kind: 'graph', label: `Y axis from ${ymin[1]}`, patch: { yMin: Number(ymin[1].replace(',', '.')) } });
  return out;
}
