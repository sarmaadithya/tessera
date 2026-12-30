import type { AnalysisRequest, Comparison, Sheet } from '../types';
import { fmt, formatP, stars } from '../model/stats';
import { seriesNames } from '../model/extract';
import OtherResults, { RCode } from './ResultsOther';
import ModelBuilder from './ModelBuilder';
import { startModel } from '../model/modelSpec';
import { autoPairs } from '../model/suggest';
import { COLUMN_TESTS, groupedAsColumns } from '../model/extract';
import { MixedResults, MultipleTResults, MultivarPicker, MultivarResults, NestedResults, PartsResults, QQPlot, SpecialColumnResults } from './ResultsMore';
import Tip from './Tip';

interface Props {
  sheet: Sheet;
  running: boolean;
  onChangeAnalysis: (a: AnalysisRequest | null) => void;
  onRun: () => void;
}

const columnTests = [
  { group: 'Compare two columns', items: [
    { v: 'unpaired_t', label: 'Unpaired t test' },
    { v: 'welch_t', label: "Unpaired t test with Welch's correction" },
    { v: 'paired_t', label: 'Paired t test' },
    { v: 'mann_whitney', label: 'Mann-Whitney test (nonparametric)' },
    { v: 'wilcoxon', label: 'Wilcoxon matched-pairs test (nonparametric)' },
    { v: 'ks2', label: 'Kolmogorov-Smirnov test (compare distributions)' }
  ] },
  { group: 'Compare three or more columns', items: [
    { v: 'anova1', label: 'One-way ANOVA' },
    { v: 'welch_anova', label: "Welch's ANOVA (unequal SDs)" },
    { v: 'kruskal', label: 'Kruskal-Wallis test (nonparametric)' }
  ] },
  { group: 'Column statistics', items: [
    { v: 'describe', label: 'Descriptive statistics (all)' },
    { v: 'frequency', label: 'Frequency distribution' },
    { v: 'normality', label: 'Normality and lognormality tests' }
  ] },
  { group: 'One sample, diagnostic and method comparison', items: [
    { v: 'one_sample', label: 'One sample t test (vs. a hypothetical value)' },
    { v: 'one_sample_wilcoxon', label: 'Wilcoxon signed-rank test (one sample)' },
    { v: 'roc', label: 'ROC curve (A = controls, B = patients)' },
    { v: 'bland_altman', label: 'Bland-Altman method comparison (A vs. B)' }
  ] },
  { group: 'Matched / repeated measures (each row is a subject)', items: [
    { v: 'rm_anova', label: 'Repeated-measures one-way ANOVA' },
    { v: 'friedman', label: 'Friedman test (nonparametric)' }
  ] },
  { group: 'Models', items: [
    { v: 'mixed', label: 'Linear / mixed model (LMM, GLM, GLMM)…' }
  ] }
];
/** The everyday name of a test, e.g. "One-way ANOVA" for anova1. */
export function testTitle(test?: string): string {
  for (const g of columnTests) for (const it of g.items) if (it.v === test) return it.label;
  return test ? test.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Analysis';
}

const twoSample = ['unpaired_t', 'welch_t', 'paired_t', 'mann_whitney', 'wilcoxon', 'roc', 'bland_altman', 'ks2'];

const posthocs: Record<string, { v: string; label: string }[]> = {
  anova1: [
    { v: 'tukey', label: "Tukey (compare every mean with every other)" },
    { v: 'dunnett', label: 'Dunnett (each column vs. the control)' },
    { v: 'newman_keuls', label: 'Newman-Keuls' },
    { v: 'holm_sidak', label: 'Holm-Šídák' },
    { v: 'sidak', label: 'Šídák' },
    { v: 'bonferroni', label: 'Bonferroni' },
    { v: 'none', label: "Fisher's LSD (no correction)" }
  ],
  welch_anova: [{ v: 'games_howell', label: 'Games-Howell' }, { v: 'tamhane', label: "Tamhane's T2" }],
  kruskal: [{ v: 'dunn', label: "Dunn's test" }, { v: 'holm', label: "Dunn's test, Holm correction" }],
  rm_anova: [
    { v: 'tukey', label: 'Tukey' },
    { v: 'paired_holm', label: 'Separate paired t tests, Holm (no sphericity assumed)' },
    { v: 'paired_bonferroni', label: 'Separate paired t tests, Bonferroni' },
    { v: 'holm_sidak', label: 'Holm-Šídák' },
    { v: 'sidak', label: 'Šídák' },
    { v: 'bonferroni', label: 'Bonferroni' },
    { v: 'none', label: "Fisher's LSD (no correction)" }
  ],
  friedman: [{ v: 'dunn', label: "Dunn's test" }],
  anova2: [
    { v: 'sidak', label: 'Šídák' },
    { v: 'tukey', label: 'Tukey' },
    { v: 'holm_sidak', label: 'Holm-Šídák' },
    { v: 'bonferroni', label: 'Bonferroni' },
    { v: 'none', label: "Fisher's LSD (no correction)" }
  ]
};

function Plain({ r, names }: { r: any; names: string[] }) {
  if (!r) return null;
  if (r.kind === 'grouped') {
    return (
      <ul className="plain">
        {r.anova_table.filter((t: any) => t.term !== 'residual').map((t: any) => (
          <li key={t.term}>
            <b>{t.source}</b>: F({fmt(t.df)}, {fmt(t.df2 ?? r.df_resid, 4)}) = {fmt(t.F)}, P {t.p < 0.0001 ? '< 0.0001' : `= ${formatP(t.p)}`}
            {' — '}{t.p < 0.05 ? <span className="sig">significant</span> : <span className="ns">not significant</span>}
            {t.pct !== null && <span className="muted"> ({fmt(t.pct, 3)}% of total variation)</span>}
          </li>
        ))}
      </ul>
    );
  }
  const s = r.summary;
  const df = s.df1 === null || s.df1 === undefined ? '' : s.df2 === null || s.df2 === undefined ? `(${fmt(s.df1)})` : `(${fmt(s.df1)}, ${fmt(s.df2)})`;
  const pText = s.p < 0.0001 ? 'P < 0.0001' : `P = ${formatP(s.p)}`;
  const two = r.comparisons?.length === 1 && twoSample.includes(r.test);
  return (
    <p className="plain">
      {r.test_label}: <b>{s.stat_name}{df} = {fmt(s.stat)}, {pText}</b> ({stars(s.p)}).{' '}
      {two
        ? <>The difference between <b>{names[0]}</b> and <b>{names[1]}</b> is {s.p < 0.05 ? <span className="sig">statistically significant</span> : <span className="ns">not statistically significant</span>}.</>
        : <>The column {r.test === 'kruskal' ? 'distributions' : 'means'} {s.p < 0.05 ? <span className="sig">differ significantly</span> : <span className="ns">do not differ significantly</span>}.</>}
      {s.effect !== undefined && s.effect !== null && <> {s.effect_name} = {fmt(s.effect, 3)}.</>}
    </p>
  );
}

function ComparisonTable({ r }: { r: any }) {
  const cmp: Comparison[] = r.comparisons ?? [];
  if (!cmp.length) return null;
  const grouped = r.kind === 'grouped';
  const multi = cmp.length > 1 || grouped;
  return (
    <table className="results">
      <thead>
        <tr>
          {grouped && <th>{r.family === 'within_cols' ? 'Within column' : 'Within row'}</th>}
          <th>Comparison</th>
          <th>{r.diff_label ?? 'Difference'}</th>
          <th>95% CI of difference</th>
          <th>{multi ? 'Adjusted P' : 'P'}</th>
          <th>Summary</th>
        </tr>
      </thead>
      <tbody>
        {cmp.map((c, i) => {
          const p = c.p_adj ?? c.p;
          return (
            <tr key={i}>
              {grouped && <td>{c.within}</td>}
              <td>{c.a} vs. {c.b}</td>
              <td>{fmt(c.diff)}</td>
              <td>{c.ci_low === null || c.ci_low === undefined ? '—' : `${fmt(c.ci_low)} to ${fmt(c.ci_high)}`}</td>
              <td>{p !== null && p < 0.0001 ? '<0.0001' : formatP(p)}</td>
              <td className={stars(p) === 'ns' ? 'ns' : 'sig'}>{stars(p)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function AnovaTable({ r }: { r: any }) {
  if (!r.anova_table) return null;
  const grouped = r.kind === 'grouped';
  return (
    <table className="results">
      <thead><tr><th>Source of variation</th><th>SS</th><th>DF</th><th>MS</th><th>F</th><th>P</th>{grouped && <th>% of total</th>}</tr></thead>
      <tbody>
        {r.anova_table.map((t: any, i: number) => (
          <tr key={i}>
            <td>{t.source}</td><td>{fmt(t.ss)}</td><td>{fmt(t.df)}</td><td>{fmt(t.ms)}</td><td>{fmt(t.F)}</td>
            <td>{t.p === null || t.p === undefined ? '' : t.p < 0.0001 ? '<0.0001' : formatP(t.p)}</td>
            {grouped && <td>{t.pct === null || t.pct === undefined ? '' : fmt(t.pct, 3)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Descriptives({ r }: { r: any }) {
  const rows = r.kind === 'grouped' ? r.cells : r.descriptives;
  if (!rows?.length) return null;
  return (
    <table className="results compact">
      <thead><tr><th>{r.kind === 'grouped' ? 'Cell' : 'Column'}</th><th>N</th><th>Mean</th><th>SD</th><th>SEM</th><th>Median</th><th>Min</th><th>Max</th><th>95% CI of mean</th></tr></thead>
      <tbody>
        {rows.map((d: any, i: number) => (
          <tr key={i}>
            <td>{r.kind === 'grouped' ? `${d.row}, ${d.col}` : d.name}</td><td>{d.n}</td><td>{fmt(d.mean)}</td><td>{fmt(d.sd)}</td><td>{fmt(d.sem)}</td>
            <td>{fmt(d.median)}</td><td>{fmt(d.min)}</td><td>{fmt(d.max)}</td>
            <td>{d.ci_low === null || d.ci_low === undefined ? '—' : `${fmt(d.ci_low)} to ${fmt(d.ci_high)}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Effect sizes reported by the analysis (Cohen's d, Hedges' g, η², ω², partial η², rank-biserial r, …). */
function EffectSizes({ r }: { r: any }) {
  const e: any[] = Array.isArray(r?.effects) ? r.effects : r?.effects ? [r.effects] : [];
  if (!e.length) return null;
  return (
    <div className="effects">
      <h4>Effect size</h4>
      <table className="results compact"><tbody>
        {e.map((x, i) => <tr key={i}><td>{x.name}</td><td>{fmt(x.value)}</td><td>{x.ci_low !== undefined && x.ci_low !== null ? `95% CI ${fmt(x.ci_low)} to ${fmt(x.ci_high)}` : ''}</td></tr>)}
      </tbody></table>
    </div>
  );
}

export default function ResultsView(props: Props) {
  const k = props.sheet.data.kind;
  const inner = props.sheet.analysis?.test === 'mixed' && k !== 'multivar' ? <ModelPanel {...props} /> : k === 'column' || k === 'grouped' ? <ColumnResults {...props} /> : k === 'nested' || k === 'multivar' || k === 'parts' ? <MorePanel {...props} /> : <OtherResults {...props} />;
  return <div className="results-wrap">{inner}<EffectSizes r={props.sheet.result} /></div>;
}


/** Linear / generalized / mixed model on a column, grouped or nested table (one row per value). */
function ModelPanel({ sheet, running, onChangeAnalysis, onRun }: Props) {
  const a = sheet.analysis!, r = sheet.result, k = sheet.data.kind;
  const back = (): AnalysisRequest => (k === 'column' ? { test: 'anova1', posthoc: 'tukey' } : k === 'grouped' ? { test: 'anova2', posthoc: 'sidak' } : { test: 'nested' });
  return (
    <div className="results-view">
      <div className="analysis-bar">
        <label>Analysis<select value="mixed" onChange={() => onChangeAnalysis(back())}><option value="mixed">Linear / mixed model (LM, GLM, LMM, GLMM)</option><option value="back">← Back to {k === 'nested' ? 'the nested test' : 'the standard tests'}</option></select></label>
        <button className="primary" onClick={onRun} disabled={running}>{running ? 'Running…' : 'Re-run'}</button>
        <button className="link" onClick={() => onChangeAnalysis(null)}>Remove analysis</button>
      </div>
      <ModelBuilder sheet={sheet} a={a} set={(p) => onChangeAnalysis({ ...a, ...p, test: 'mixed' })} />
      {sheet.resultError && <div className="error-box"><b>R could not fit this model.</b> {sheet.resultError}</div>}
      {r && !sheet.resultError && r.analysis === 'mixed' && (
        <div className="results-body">
          <h3>{r.test_label}</h3>
          <MixedResults r={r} />
          <RCode code={r.rcode} sheet={sheet} analysis={sheet.analysis} onChange={onChangeAnalysis} />
        </div>
      )}
    </div>
  );
}

function MorePanel({ sheet, running, onChangeAnalysis, onRun }: Props) {
  const a = sheet.analysis, r = sheet.result, k = sheet.data.kind;
  const set = (p: Partial<AnalysisRequest>) => onChangeAnalysis({ ...(a ?? { test: k === 'multivar' ? 'multivar' : k === 'nested' ? 'nested' : 'fraction' }), ...p });
  return (
    <div className="results-view">
      <div className="analysis-bar">
        {k === 'multivar' && <MultivarPicker sheet={sheet} a={a} set={set} />}
        {k === 'nested' && <label>Analysis<select value="nested" onChange={(e) => (e.target.value === 'mixed' ? onChangeAnalysis(startModel(sheet)) : set({ test: 'nested' }))}><option value="nested">{sheet.data.kind === 'nested' && sheet.data.groups.length > 2 ? 'Nested one-way ANOVA' : 'Nested t test'} (mixed model)</option><option value="mixed">Linear / mixed model (LMM, GLM, GLMM)…</option></select></label>}
        {k === 'parts' && <label>Analysis<select value="fraction" onChange={() => set({ test: 'fraction' })}><option value="fraction">Fraction of total</option></select></label>}
        <button className="primary" onClick={() => (a ? onRun() : set({}))} disabled={running}>{running ? 'Running…' : a ? 'Re-run' : 'Analyze'}</button>
        {a && <button className="link" onClick={() => onChangeAnalysis(null)}>Remove analysis</button>}
      </div>
      {sheet.resultError && <div className="error-box"><b>R could not run this analysis.</b> {sheet.resultError}</div>}
      {!a && <div className="empty">Choose an analysis above.</div>}
      {r && !sheet.resultError && (
        <div className="results-body">
          <h3>{r.test_label}</h3>
          {k === 'nested' && <NestedResults r={r} />}
          {k === 'multivar' && <MultivarResults r={r} />}
          {k === 'parts' && <PartsResults r={r} />}
          <RCode code={r.rcode} sheet={sheet} analysis={sheet.analysis} onChange={onChangeAnalysis} />
        </div>
      )}
    </div>
  );
}

function ColumnResults({ sheet, running, onChangeAnalysis, onRun }: Props) {
  const a = sheet.analysis;
  const r = sheet.result;
  // a grouped table with one row or one data set offers the column tests (one-sample, paired, repeated measures…)
  const asCol = groupedAsColumns(sheet.data);
  const names = asCol ? asCol.data.groups : seriesNames(sheet.data);
  const columnLike = sheet.data.kind === 'column' || !!asCol;

  const setA = (patch: Partial<AnalysisRequest>) => {
    const next: AnalysisRequest = { ...(a ?? { test: columnLike ? (names.length === 1 ? 'one_sample' : names.length === 2 ? 'unpaired_t' : 'anova1') : 'anova2' }), ...patch };
    // switching tests: drop a multiple-comparisons choice the new test doesn't offer
    if (patch.test && next.posthoc && posthocs[next.test] && !posthocs[next.test].some((o) => o.v === next.posthoc)) next.posthoc = posthocs[next.test][0].v;
    onChangeAnalysis(next);
  };
  const pickTest = (test: string) => {
    if (test === 'mixed') { onChangeAnalysis(startModel(sheet)); return; }
    const ph = posthocs[test]?.[0]?.v;
    const patch: Partial<AnalysisRequest> = { test, posthoc: ph };
    if (test === 'normality' && !a?.tests) patch.tests = ['dagostino', 'anderson', 'shapiro', 'ks'];
    if (twoSample.includes(test) && (!a?.columns || a.columns.length !== 2)) patch.columns = [0, Math.min(1, names.length - 1)];
    if (!twoSample.includes(test)) patch.columns = undefined;
    setA(patch);
  };

  return (
    <div className="results-view">
      <div className="analysis-bar">
        {columnLike ? (
          <>
            <label>Test
              <select value={a && COLUMN_TESTS.includes(a.test) ? a.test : ''} onChange={(e) => pickTest(e.target.value)}>
                <option value="" disabled>Choose an analysis…</option>
                {columnTests.map((g) => <optgroup key={g.group} label={g.group}>{g.items.filter((t) => !asCol || t.v !== 'mixed').map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}</optgroup>)}
                {asCol && <optgroup label="Two factors table"><option value="mixed">Linear / mixed model (LMM, GLM, GLMM)…</option></optgroup>}
              </select>
            </label>
            {asCol && <Tip line={asCol.along === 'cols' ? 'Compares the data sets of this one row' : 'Compares the rows of this one data set'}>This Two factors table has {asCol.along === 'cols' ? 'one row' : 'one data set (column)'}, so it is analysed like a Groups table: each {asCol.along === 'cols' ? 'data set' : 'row'} is one group and the k-th subcolumn is the same subject everywhere — that pairing is what paired t tests and repeated-measures ANOVA use.</Tip>}
            {a && twoSample.includes(a.test) && (
              <>
                <label>Column A<select value={a.columns?.[0] ?? 0} onChange={(e) => setA({ columns: [Number(e.target.value), a.columns?.[1] ?? 1] })}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
                <label>Column B<select value={a.columns?.[1] ?? 1} onChange={(e) => setA({ columns: [a.columns?.[0] ?? 0, Number(e.target.value)] })}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
              </>
            )}
            {a && ['anova1', 'welch_anova', 'kruskal'].includes(a.test) && (
              <label>Compare
                <select value={a.pairs?.length ? 'chosen' : a.family ?? 'all'} onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'chosen') setA({ family: 'all', pairs: names.length > 1 ? [[0, 1]] : [], posthoc: a.test === 'kruskal' ? 'dunn' : 'sidak' });
                  else setA({ family: v, pairs: undefined, posthoc: a.test === 'kruskal' ? 'dunn' : v === 'control' ? (a.test === 'anova1' ? 'dunnett' : 'holm_sidak') : 'tukey' });
                }}>
                  <option value="all">every pair of columns</option>
                  {a.test === 'anova1' && <option value="control">each column with a control</option>}
                  <option value="chosen">only the pairs I choose</option>
                </select>
              </label>
            )}
            {a && a.pairs && a.pairs.length > 0 && (
              <div className="pairpick">
                <span>Pairs to compare</span>
                {names.flatMap((n1, i) => names.slice(i + 1).map((n2, k) => {
                  const j = i + 1 + k;
                  const on = a.pairs!.some(([x, y]) => (x === i && y === j) || (x === j && y === i));
                  return <label key={`${i}-${j}`} className={`check pair${on ? ' on' : ''}`}><input type="checkbox" checked={on} onChange={() => {
                    const next = on ? a.pairs!.filter(([x, y]) => !((x === i && y === j) || (x === j && y === i))) : [...a.pairs!, [i, j] as [number, number]];
                    if (next.length) setA({ pairs: next });
                  }} />{n1} vs {n2}</label>;
                }))}
                <Tip>The correction for multiple comparisons covers only these pairs, so each test keeps more power.</Tip>
              </div>
            )}
            {a?.family === 'control' && a.test === 'anova1' && (
              <label>Control<select value={a.control ?? 0} onChange={(e) => setA({ control: Number(e.target.value) })}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
            )}
          </>
        ) : (
          <>
            <label>Test
              <select value={a?.test === 'multiple_t' ? (a.nonparametric ? (a.paired ? 'multiple_wilcoxon' : 'multiple_mw') : a.paired ? 'multiple_t_paired' : 'multiple_t') : a?.test === 'anova3' ? 'anova3' : a?.test === 'one_sample' ? 'one_sample' : a?.test === 'one_sample_wilcoxon' ? 'one_sample_wilcoxon' : a?.test === 'normality' ? 'normality' : a?.test === 'art' ? (a.rm ? (a.rmBoth ? 'art_rm_both' : 'art_rm') : 'art') : a?.rm ? (a.rmBoth ? 'anova2_rm_both' : 'anova2_rm') : 'anova2'} onChange={(e) => {
                const v = e.target.value;
                if (v === 'mixed') return onChangeAnalysis(startModel(sheet));
                // whole new request, so settings of the previous test don't leak into this one
                if (v.startsWith('multiple_')) return onChangeAnalysis({ test: 'multiple_t', paired: v === 'multiple_t_paired' || v === 'multiple_wilcoxon', nonparametric: v === 'multiple_wilcoxon' || v === 'multiple_mw' || undefined, correction: 'holm_sidak', pairs: a?.test === 'multiple_t' && a.pairs?.length ? a.pairs : sheet.data.kind === 'grouped' ? autoPairs(sheet.data.cols) : undefined });
                if (v === 'one_sample' || v === 'one_sample_wilcoxon') return onChangeAnalysis({ test: v, mu: a?.mu ?? 0 });
                if (v === 'normality') return onChangeAnalysis({ test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'] });
                if (v === 'anova3') return onChangeAnalysis({ test: 'anova3' });
                if (v.startsWith('art')) return onChangeAnalysis({ test: 'art', rm: v !== 'art' || undefined, rmBoth: v === 'art_rm_both' || undefined });
                onChangeAnalysis({ test: 'anova2', rm: v.startsWith('anova2_rm'), rmBoth: v === 'anova2_rm_both' || undefined, posthoc: 'sidak' });
              }}>
                <option value="anova2">Two-way ANOVA</option>
                <option value="anova2_rm">Two-way repeated-measures ANOVA (subcolumns = same subjects across rows)</option>
                <option value="anova2_rm_both">Two-way RM ANOVA, both factors repeated (each subject in every row and data set)</option>
                <option value="multiple_t">Multiple t tests — one per row</option>
                <option value="multiple_t_paired">Multiple paired t tests — one per row (subcolumns = same subject)</option>
                <option value="art">Aligned rank transform ANOVA — nonparametric two-way</option>
                <option value="art_rm">Aligned rank transform ANOVA — nonparametric, repeated measures across rows</option>
                <option value="art_rm_both">Aligned rank transform ANOVA — nonparametric, both factors repeated</option>
                <option value="multiple_wilcoxon">Multiple Wilcoxon matched-pairs tests — one per row (nonparametric, paired)</option>
                <option value="multiple_mw">Multiple Mann-Whitney tests — one per row (nonparametric)</option>
                <option value="one_sample">One-sample t test — each group in each row vs a value</option>
                <option value="one_sample_wilcoxon">Wilcoxon signed-rank test — each group in each row vs a value (nonparametric)</option>
                <option value="normality">Normality — each group in each row</option>
                <option value="anova3">Three-way ANOVA (name groups “B level / C level”)</option>
                <option value="mixed">Linear / mixed model (LMM, GLM, GLMM)…</option>
              </select>
            </label>
            {a?.test === 'multiple_t' && sheet.data.kind === 'grouped' && sheet.data.cols.length > 2 && (() => {
              const cols = sheet.data.cols;
              const cur = a.pairs?.length ? a.pairs : [[0, 1] as [number, number]];
              return (
                <div className="pairpick">
                  <span>Compare</span>
                  {cur.map(([x, y], k) => (
                    <span key={k} className="pair-row">
                      <select value={x} onChange={(e) => setA({ pairs: cur.map((p, i) => (i === k ? [Number(e.target.value), p[1]] : p)) as [number, number][] })}>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select>
                      <span className="muted">vs</span>
                      <select value={y} onChange={(e) => setA({ pairs: cur.map((p, i) => (i === k ? [p[0], Number(e.target.value)] : p)) as [number, number][] })}>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select>
                      {cur.length > 1 && <button className="link" title="Remove this comparison" onClick={() => setA({ pairs: cur.filter((_, i) => i !== k) })}>✕</button>}
                    </span>
                  ))}
                  <span className="pair-actions">
                    <button className="link" onClick={() => setA({ pairs: [...cur, [0, 1]] })}>+ Add a comparison</button>
                    <button className="link" onClick={() => setA({ pairs: autoPairs(cols) })}>Pair by name</button>
                  </span>
                  <Tip line="Each comparison is corrected across the rows">Pick which two data sets each test compares, e.g. Stable vs Moving for every group. “Pair by name” matches data sets whose names differ only in Stable/Moving, Novel/Familiar, Left/Right, Pre/Post… Each comparison gets its own correction across the rows, as if you had run it on its own.</Tip>
                </div>
              );
            })()}
            {a?.test === 'multiple_t' && (
              <label>Correction
                <select value={a.correction ?? 'holm_sidak'} onChange={(e) => setA({ correction: e.target.value })}>
                  <option value="holm_sidak">Holm-Šídák</option><option value="fdr">False discovery rate (Benjamini-Hochberg)</option><option value="bonferroni">Bonferroni</option><option value="none">None</option>
                </select>
              </label>
            )}
            {a?.test !== 'multiple_t' && a?.test !== 'anova3' && a?.test !== 'art' && a?.test !== 'one_sample' && a?.test !== 'one_sample_wilcoxon' && a?.test !== 'normality' && <label>Compare
              <select value={a?.family ?? 'within_rows'} onChange={(e) => setA({ family: e.target.value })}>
                <option value="within_rows">groups within each row ({sheet.data.kind === 'grouped' ? sheet.data.rowFactor : ''})</option>
                <option value="within_cols">rows within each group</option>
              </select>
            </label>}
          </>
        )}
        {a?.test === 'normality' && (
          <div className="varpick">
            <span>Tests</span>
            {[['dagostino', "D'Agostino-Pearson"], ['anderson', 'Anderson-Darling'], ['shapiro', 'Shapiro-Wilk'], ['ks', 'Kolmogorov-Smirnov']].map(([v, l]) => {
              const on = (a.tests ?? ['dagostino', 'anderson', 'shapiro', 'ks']).includes(v);
              return <label key={v} className="check"><input type="checkbox" checked={on} onChange={() => { const cur = a.tests ?? ['dagostino', 'anderson', 'shapiro', 'ks']; const next = on ? cur.filter((x) => x !== v) : [...cur, v]; if (next.length) setA({ tests: next }); }} />{l}</label>;
            })}
            <label className="check"><input type="checkbox" checked={!!a.lognormal} onChange={(e) => setA({ lognormal: e.target.checked })} />Also test for lognormality</label>
          </div>
        )}
        {a && (a.test === 'one_sample' || a.test === 'one_sample_wilcoxon') && <label>Hypothetical value<input key={String(a.mu ?? 0)} defaultValue={a.mu ?? 0} onBlur={(e) => { const v = Number(e.target.value.replace(',', '.')); if (Number.isFinite(v)) setA({ mu: v }); else e.target.value = String(a.mu ?? 0); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} style={{ width: 90 }} /></label>}
        {a && posthocs[a.test] && !a.rm && (
          <label>Multiple comparisons
            <select value={a.posthoc ?? posthocs[a.test][0].v} onChange={(e) => setA({ posthoc: e.target.value })}>
              {posthocs[a.test].filter((p) => !(a.family === 'control' && (p.v === 'tukey' || p.v === 'newman_keuls')) && !(a.family !== 'control' && p.v === 'dunnett')).map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}
            </select>
          </label>
        )}
        <button className="primary" onClick={() => (a ? onRun() : setA({}))} disabled={running}>{running ? 'Running…' : a ? 'Re-run' : 'Analyze'}</button>
        {a && <button className="link" onClick={() => onChangeAnalysis(null)}>Remove analysis</button>}
      </div>

      {sheet.resultError && <div className="error-box"><b>R could not run this analysis.</b> {sheet.resultError}</div>}
      {!a && <div className="empty">Choose a test above. Results update automatically whenever you change the data.</div>}

      {r && !sheet.resultError && r.special && r.special !== 'rm2' && (
        <div className="results-body">
          <h3>{r.test_label}</h3>
          {r.special === 'multiple_t' ? <MultipleTResults r={r} /> : <SpecialColumnResults r={r} />}
          <RCode code={r.rcode} sheet={sheet} analysis={sheet.analysis} onChange={onChangeAnalysis} />
        </div>
      )}
      {r && !sheet.resultError && (!r.special || r.special === 'rm2') && (
        <div className="results-body">
          <h3>{r.test_label}{r.posthoc_label ? <span className="muted"> with {r.posthoc_label}</span> : null}</h3>
          {r.note && <p className="small muted">{r.note}</p>}
          {r.residual_normality && <ResidualNormality x={r.residual_normality} />}
          <Plain r={r} names={r.comparisons?.length === 1 ? [r.comparisons[0].a, r.comparisons[0].b] : names} />
          {r.warnings?.length > 0 && <div className="warn-box">{r.warnings.map((w: string, i: number) => <div key={i}>⚠ {w}</div>)}</div>}
          <AnovaTable r={r} />
          {r.comparisons?.length > 0 && <><h4>{r.comparisons.length > 1 || r.kind === 'grouped' ? 'Multiple comparisons' : 'Comparison'}</h4><ComparisonTable r={r} /></>}
          {r.variance_test && (
            <p className="small">{r.variance_test.name}: statistic = {fmt(r.variance_test.stat)}, P = {formatP(r.variance_test.p)}{r.variance_test.p < 0.05 ? ' — the spreads differ significantly' : ' — no significant difference in spread'}.</p>
          )}
          {r.trend && <p className="small">Test for linear trend ({r.trend.note.toLowerCase()}): slope = {fmt(r.trend.slope)} per column, F(1, {r.trend.df2}) = {fmt(r.trend.F)}, P = {formatP(r.trend.p)}, R² = {fmt(r.trend.r2)}.</p>}
          {r.bartlett && <p className="small">{r.bartlett.name}: χ²({r.bartlett.df}) = {fmt(r.bartlett.stat)}, P = {formatP(r.bartlett.p)}.</p>}
          {Array.isArray(r.cld) && r.cld.length > 0 && <p className="small">Compact letter display (groups sharing a letter do not differ): {r.cld.map((c: any) => `${c.name} ${c.letters}`).join(', ')}. Show it on the graph under Format → Significance → Letters.</p>}
          {r.epsilon !== undefined && r.epsilon !== null && (
            <p className="small">Geisser-Greenhouse ε = {fmt(r.epsilon, 4)}{r.sphericity_assumed ? ' (sphericity assumed; uncorrected P shown)' : ' (degrees of freedom and P are corrected for lack of sphericity, and each comparison uses only its own two groups)'}. Matching effective: F = {fmt(r.matching?.F)}, P = {formatP(r.matching?.p)}.</p>
          )}
          {(r.cells?.length || r.descriptives?.length) ? <h4>Descriptive statistics</h4> : null}
          <Descriptives r={r} />
          {r.normality && (
            <>
              <h4>Normality (Shapiro-Wilk)</h4>
              <table className="results compact">
                <thead><tr><th>Column</th><th>W</th><th>P</th><th>Passed (α = 0.05)?</th></tr></thead>
                <tbody>{r.normality.map((n: any, i: number) => <tr key={i}><td>{n.name}</td><td>{fmt(n.W)}</td><td>{formatP(n.p)}</td><td>{n.passed === null || n.passed === undefined ? n.note : n.passed ? 'Yes' : 'No'}</td></tr>)}</tbody>
              </table>
            </>
          )}
          <RCode code={r.rcode} sheet={sheet} analysis={sheet.analysis} onChange={onChangeAnalysis} />
        </div>
      )}
    </div>
  );
}


/** Shapiro-Wilk on the ANOVA's residuals: what the ANOVA assumes (not each group on its own). */
function ResidualNormality({ x }: { x: { n: number; W: number; p: number; skew: number; passed: boolean; qq?: any } }) {
  const mild = !x.passed && x.W >= 0.97 && Math.abs(x.skew) < 0.5;
  return (
    <div className={`resid-norm ${x.passed ? 'ok' : mild ? 'mild' : 'bad'}`}>
      <b>Normality of the residuals</b> (Shapiro-Wilk, {x.n} values): W = {fmt(x.W, 3)}, P {x.p < 0.0001 ? '< 0.0001' : `= ${formatP(x.p)}`}, skew = {fmt(x.skew, 2)}.{' '}
      {x.passed ? 'No sign that the residuals are not normal.'
        : mild ? 'Formally not normal, but the departure is small (W close to 1, little skew); a balanced ANOVA tolerates this. The aligned rank transform ANOVA is a rank-based check.'
        : 'The residuals are clearly not normal: check the result with the aligned rank transform ANOVA (Test menu) or transform the data.'}
      <Tip>An ANOVA assumes that the residuals (each value minus what the model predicts for it) are normal, not each group on its own. With many groups a few fail a normality test by chance.</Tip>
      {x.qq && <details className="qq-details"><summary>QQ plot of the residuals</summary><QQPlot qq={x.qq} yTitle="Residuals" /></details>}
    </div>
  );
}
