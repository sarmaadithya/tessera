import { Fragment } from 'react';
// Results for the remaining analyses, plus small result charts (ROC, Bland-Altman, volcano, scree).
import type { AnalysisRequest, Sheet } from '../types';
import { fmt, formatP, stars } from '../model/stats';
import { defaultGraph } from '../model/defaults';
import { Frame, frameLayout, Marker, numAxis } from '../graph/frame';
import { RCode } from './ResultsOther';
import ModelBuilder from './ModelBuilder';
import { startModel } from '../model/modelSpec';
import NumInput from './NumInput';

const P = (p: number | null | undefined) => (p === null || p === undefined || !Number.isFinite(p) ? '—' : p < 0.0001 ? '<0.0001' : formatP(p));
/** '= 0.012' or '< 0.0001', to follow a 'P' */
const Peq = (p: number | null | undefined) => { const t = P(p); return t.startsWith('<') ? `< ${t.slice(1)}` : `= ${t}`; };
const arr = <T,>(x: T | T[] | null | undefined): T[] => (x === null || x === undefined ? [] : ([] as T[]).concat(x));

// ------------------------------------------------------------ small chart

interface ChartProps {
  xTitle: string; yTitle: string;
  lines?: { x: number[]; y: number[]; color?: string; dash?: string }[];
  points?: { x: number; y: number; color?: string }[];
  hlines?: { y: number; dash?: string; label?: string }[];
  xlim?: [number, number]; ylim?: [number, number];
}
/** Normal QQ plot: if the points follow the line, the values look normally distributed. */
export function QQPlot({ qq, title, yTitle = 'Sorted values' }: { qq: { x: number[]; y: number[]; slope: number; intercept: number } | null | undefined; title?: string; yTitle?: string }) {
  if (!qq || !Array.isArray(qq.x) || qq.x.length < 3) return null;
  const x0 = Math.min(...qq.x), x1 = Math.max(...qq.x);
  return (
    <div className="qq-wrap">
      {title && <div className="qq-title">{title}</div>}
      <SimpleChart xTitle="Normal quantiles" yTitle={yTitle} points={qq.x.map((x, i) => ({ x, y: qq.y[i] }))}
        lines={[{ x: [x0, x1], y: [qq.intercept + qq.slope * x0, qq.intercept + qq.slope * x1], color: '#D55E00', dash: '5 3' }]} />
    </div>
  );
}

export function SimpleChart({ xTitle, yTitle, lines = [], points = [], hlines = [], xlim, ylim }: ChartProps) {
  const g = { ...defaultGraph('xy'), widthCm: 8, heightCm: 6, xTitle, yTitle, fontSize: 11, axisStyle: 'standard' as const, showLegend: false };
  const xs = [...lines.flatMap((l) => l.x), ...points.map((p) => p.x)];
  const ys = [...lines.flatMap((l) => l.y), ...points.map((p) => p.y), ...hlines.map((h) => h.y)];
  const plotW = g.widthCm * 37.795, plotH = g.heightCm * 37.795;
  const xA = numAxis(xlim?.[0] ?? Math.min(...xs), xlim?.[1] ?? Math.max(...xs), 0, plotW, { min: xlim?.[0] ?? null, max: xlim?.[1] ?? null, zero: false });
  const yA = numAxis(ylim?.[0] ?? Math.min(...ys), ylim?.[1] ?? Math.max(...ys), plotH, 0, { min: ylim?.[0] ?? null, max: ylim?.[1] ?? null, zero: false });
  const L = frameLayout(g, yA, xA, []);
  return (
    <div className="result-chart">
      <Frame spec={g} yAxis={yA} xAxis={xA} legend={[]} L={L} forExport>
        {hlines.map((h, i) => <g key={i}><line x1={0} x2={plotW} y1={yA.scale(h.y)} y2={yA.scale(h.y)} stroke="#777" strokeDasharray={h.dash} />{h.label && <text x={plotW - 2} y={yA.scale(h.y) - 4} textAnchor="end" fontSize={10} fill="#555">{h.label}</text>}</g>)}
        {lines.map((l, i) => <path key={i} d={'M' + l.x.map((x, k) => `${xA.scale(x)},${yA.scale(l.y[k])}`).join('L')} fill="none" stroke={l.color ?? '#0072B2'} strokeWidth={1.8} strokeDasharray={l.dash} />)}
        {points.map((p, i) => <Marker key={i} x={xA.scale(p.x)} y={yA.scale(p.y)} size={5} shape="circle" fill={p.color ?? '#0072B2'} stroke="#333" />)}
      </Frame>
    </div>
  );
}

// ------------------------------------------------------------ special column results

export function SpecialColumnResults({ r }: { r: any }) {
  if (r.special === 'describe') {
    const rows = arr<any>(r.rows);
    const stat: [string, (x: any) => string][] = [
      ['Number of values', (x) => String(x.n)], ['Minimum', (x) => fmt(x.min)], ['10% percentile', (x) => fmt(x.p10)], ['25% percentile', (x) => fmt(x.q1)],
      ['Median', (x) => fmt(x.median)], ['75% percentile', (x) => fmt(x.q3)], ['90% percentile', (x) => fmt(x.p90)], ['Maximum', (x) => fmt(x.max)],
      ['Range', (x) => fmt(x.range)], ['Interquartile range', (x) => fmt(x.iqr)], ['Median absolute deviation', (x) => fmt(x.mad)],
      ['Mean', (x) => fmt(x.mean)], ['Std. deviation', (x) => fmt(x.sd)], ['Std. error of mean', (x) => fmt(x.sem)],
      ['Lower 95% CI of mean', (x) => fmt(x.ci_low)], ['Upper 95% CI of mean', (x) => fmt(x.ci_high)], ['Coefficient of variation', (x) => (x.cv_pct === null || x.cv_pct === undefined ? '—' : `${fmt(x.cv_pct)}%`)],
      ['Geometric mean', (x) => fmt(x.geomean)], ['Geometric SD factor', (x) => fmt(x.geosd)], ['Lower 95% CI of geo. mean', (x) => fmt(x.geo_ci_low)], ['Upper 95% CI of geo. mean', (x) => fmt(x.geo_ci_high)],
      ['Harmonic mean', (x) => fmt(x.harmonic)], ['Quadratic mean', (x) => fmt(x.quadratic)], ['Skewness', (x) => fmt(x.skewness)], ['Kurtosis', (x) => fmt(x.kurtosis)], ['Sum', (x) => fmt(x.sum)]
    ];
    return (
      <table className="results compact">
        <thead><tr><th></th>{rows.map((x) => <th key={x.name}>{x.name}</th>)}</tr></thead>
        <tbody>{stat.map(([label, f]) => <tr key={label}><td className="muted">{label}</td>{rows.map((x) => <td key={x.name}>{x.n ? f(x) : '—'}</td>)}</tr>)}</tbody>
      </table>
    );
  }
  if (r.special === 'frequency') {
    const rows = arr<any>(r.rows); const bins = arr<any>(r.bins);
    return (
      <>
        <p className="plain">Bin width <b>{fmt(r.bin)}</b>, first bin starts at <b>{fmt(r.start)}</b>. Each bin includes its lower edge.</p>
        <table className="results compact">
          <thead><tr><th>Bin</th>{rows.map((x) => <th key={x.name} colSpan={2}>{x.name}</th>)}</tr>
            <tr><th></th>{rows.map((x) => [<th key={x.name + 'n'}>Count</th>, <th key={x.name + 'c'}>Cumulative %</th>])}</tr></thead>
          <tbody>{bins.map((b, k) => <tr key={k}><td>{fmt(b.from)} to &lt;{fmt(b.to)}</td>{rows.map((x) => [<td key={x.name + 'n'}>{arr<number>(x.counts)[k]}</td>, <td key={x.name + 'c'}>{fmt(arr<number>(x.cumulative)[k])}</td>])}</tr>)}</tbody>
        </table>
      </>
    );
  }
  if (r.special === 'ks2') {
    return (
      <table className="results">
        <tbody>
          <tr><td>Columns</td><td>{r.a} (n = {r.n_a}) vs {r.b} (n = {r.n_b})</td></tr>
          <tr><td>Kolmogorov-Smirnov D</td><td>{fmt(r.D)}</td></tr>
          <tr><td>P value</td><td>{P(r.p)}{r.exact ? ' (exact)' : ' (approximate)'}</td></tr>
          <tr><td>Do the cumulative distributions differ (P &lt; 0.05)?</td><td className={r.p < 0.05 ? 'sig' : 'ns'}>{r.p < 0.05 ? 'Yes' : 'No'}</td></tr>
        </tbody>
      </table>
    );
  }
  if (r.special === 'one_sample') {
    return (
      <>
        <p className="plain">Hypothetical value: <b>{r.mu}</b></p>
        <table className="results">
          <thead><tr><th>Column</th><th>N</th><th>{r.test === 'one_sample' ? 'Mean' : 'Median'}</th><th>Discrepancy</th><th>95% CI</th><th>{r.test === 'one_sample' ? 't (df)' : 'W'}</th><th>P</th><th></th></tr></thead>
          <tbody>{arr(r.rows).map((x: any) => x.error ? <tr key={x.name}><td>{x.name}</td><td colSpan={7}>{x.error}</td></tr> : (
            <tr key={x.name}><td>{x.name}</td><td>{x.n}</td><td>{fmt(x.mean)}</td><td>{fmt(x.diff)}</td><td>{x.ci_low === null ? '—' : `${fmt(x.ci_low)} to ${fmt(x.ci_high)}`}</td>
              <td>{fmt(x.stat)}{x.df ? ` (${fmt(x.df)})` : ''}</td><td>{P(x.p)}</td><td className={x.p < 0.05 ? 'sig' : 'ns'}>{stars(x.p)}</td></tr>))}</tbody>
        </table>
      </>
    );
  }
  if (r.special === 'normality') {
    const names: Record<string, [string, string]> = { dagostino: ["D'Agostino-Pearson omnibus", 'K2'], anderson: ['Anderson-Darling', 'A2'], shapiro: ['Shapiro-Wilk', 'W'], ks: ['Kolmogorov-Smirnov', 'distance'] };
    const tests = arr<string>(r.tests);
    const rows = arr<any>(r.rows);
    const block = (which: 'normal' | 'lognormal') => (
      <table className="results">
        <thead><tr><th>Test</th>{rows.map((x) => <th key={x.name}>{x.name}</th>)}</tr></thead>
        <tbody>
          {tests.map((t) => (
            <Fragment key={t}>
              <tr><td>{names[t][0]}, {names[t][1] === 'distance' ? 'KS distance' : names[t][1]}</td>{rows.map((x) => { const q = x[which]?.[t]; return <td key={x.name}>{x[which]?.error ?? q?.error ?? fmt(q?.[names[t][1]], 4)}</td>; })}</tr>
              <tr><td className="muted">P value</td>{rows.map((x) => { const q = x[which]?.[t]; return <td key={x.name}>{q?.p === undefined ? '' : q.p_gt ? '> 0.10' : P(q.p)}</td>; })}</tr>
              <tr><td className="muted">Passed (α = 0.05)?</td>{rows.map((x) => { const q = x[which]?.[t]; return <td key={x.name} className={q?.p === undefined ? '' : q.p >= 0.05 ? 'ns' : 'sig'}>{q?.p === undefined ? '' : q.p >= 0.05 ? 'Yes' : 'No'}</td>; })}</tr>
            </Fragment>
          ))}
          <tr><td>N</td>{rows.map((x) => <td key={x.name}>{x.normal?.n}</td>)}</tr>
        </tbody>
      </table>
    );
    return (
      <>
        <p className="plain">Do the values look as if they were sampled from a Gaussian {r.lognormal ? 'or a lognormal ' : ''}distribution? A small P value (&lt; 0.05) means the data deviate significantly from {r.lognormal ? 'that' : 'a Gaussian'} distribution.</p>
        <h4>Normal (Gaussian) distribution</h4>{block('normal')}
        {rows.some((x) => x.qq) && (
          <details className="qq-details" open={rows.length <= 6}>
            <summary>QQ plots ({rows.filter((x) => x.qq).length}) — points on the line look normally distributed</summary>
            <div className="qq-grid">{rows.map((x) => <QQPlot key={x.name} qq={x.qq} title={x.name} />)}</div>
          </details>
        )}
        {r.lognormal && <><h4>Lognormal distribution (tests on log-transformed values)</h4>{block('lognormal')}</>}
      </>
    );
  }
  if (r.special === 'roc') {
    return (
      <>
        <p className="plain">Area under the ROC curve: <b>{fmt(r.auc, 4)}</b> (SE {fmt(r.se, 3)}, 95% CI {fmt(r.ci_low, 3)} to {fmt(r.ci_high, 3)}), P {Peq(r.p)} vs. chance (AUC = 0.5). Controls: {r.controls} (n = {r.n_controls}); patients: {r.patients} (n = {r.n_patients}).</p>
        <p className="small">Best cut-off (Youden): ≥ {fmt(r.best.threshold)} — sensitivity {fmt(r.best.sensitivity, 3)}%, specificity {fmt(r.best.specificity, 3)}%.</p>
        <SimpleChart xTitle="100% − Specificity (%)" yTitle="Sensitivity (%)" xlim={[0, 100]} ylim={[0, 100]}
          lines={[{ x: arr(r.curve.fpr).slice().reverse(), y: arr(r.curve.tpr).slice().reverse() }, { x: [0, 100], y: [0, 100], color: '#aaa', dash: '4 3' }]} />
      </>
    );
  }
  if (r.special === 'bland_altman') {
    const m = arr<number>(r.points.mean), d = arr<number>(r.points.diff);
    return (
      <>
        <p className="plain">Bias ({r.a} − {r.b}): <b>{fmt(r.bias)}</b> (SD of differences {fmt(r.sd)}). 95% limits of agreement: <b>{fmt(r.loa_low)} to {fmt(r.loa_high)}</b>. n = {r.n} pairs.</p>
        <SimpleChart xTitle="Average of the two methods" yTitle={`Difference (${r.a} − ${r.b})`} points={m.map((x, i) => ({ x, y: d[i] }))}
          hlines={[{ y: r.bias, label: 'bias' }, { y: r.loa_low, dash: '4 3', label: '−1.96 SD' }, { y: r.loa_high, dash: '4 3', label: '+1.96 SD' }]} />
      </>
    );
  }
  return null;
}

export function MultipleTResults({ r }: { r: any }) {
  const rows = arr(r.rows).filter((x: any) => !x.error);
  const many = (r.npairs ?? 1) > 1;
  return (
    <>
      <p className="plain">{rows.filter((x: any) => x.discovery).length} of {rows.length} tests are discoveries (adjusted P &lt; 0.05, {r.correction === 'fdr' ? 'false discovery rate, Benjamini-Hochberg' : r.correction === 'none' ? 'no correction' : 'Holm-Šídák'}{many ? ', corrected across the rows within each comparison' : ''}). The symbols on the graph use the adjusted P.</p>
      <table className="results compact">
        <thead><tr>{many && <th>Comparison</th>}<th>Row</th><th>{r.nonparametric ? 'Median A' : 'Mean A'}</th><th>{r.nonparametric ? 'Median B' : 'Mean B'}</th><th>Difference</th>{!r.nonparametric && <th>95% CI</th>}<th>{r.nonparametric ? 'W' : 't (df)'}</th><th>P</th><th>{r.correction === 'fdr' ? 'q' : 'Adjusted P'}</th><th></th><th>Discovery?</th></tr></thead>
        <tbody>{arr(r.rows).map((x: any, i: number) => x.error ? <tr key={i}>{many && <td>{x.pair}</td>}<td>{x.row}</td><td colSpan={9}>{x.error}</td></tr> : (
          <tr key={i}>{many && <td>{x.pair}</td>}<td>{x.row}</td><td>{fmt(x.mean_a)}</td><td>{fmt(x.mean_b)}</td><td>{fmt(x.diff)}</td>{!r.nonparametric && <td>{fmt(x.ci_low)} to {fmt(x.ci_high)}</td>}<td>{r.nonparametric ? fmt(x.t) : `${fmt(x.t)} (${fmt(x.df, 3)})`}</td><td>{P(x.p)}</td><td>{P(x.p_adj)}</td><td className={x.discovery ? 'sig' : 'ns'}>{stars(x.p_adj)}</td><td className={x.discovery ? 'sig' : 'ns'}>{x.discovery ? 'Yes' : 'No'}</td></tr>))}</tbody>
      </table>
      {rows.length >= 3 && <SimpleChart xTitle="Difference (A − B)" yTitle="−log10(P)" points={rows.map((x: any) => ({ x: x.diff, y: -Math.log10(x.p), color: x.discovery ? '#D55E00' : '#999' }))} hlines={[{ y: -Math.log10(0.05), dash: '4 3', label: 'P = 0.05' }]} />}
    </>
  );
}

// ------------------------------------------------------------ nested

export function NestedResults({ r }: { r: any }) {
  const s = r.summary;
  return (
    <>
      <p className="plain">{r.test_label}: <b>F({fmt(s.df1)}, {fmt(s.df2, 3)}) = {fmt(s.stat)}, P {Peq(s.p)}</b> ({stars(s.p)}). The groups <span className={s.p < 0.05 ? 'sig' : 'ns'}>{s.p < 0.05 ? 'differ significantly' : 'do not differ significantly'}</span>, treating subcolumns (experimental units) as the replicates.</p>
      <p className="small muted">{r.method}{r.icc !== undefined && r.icc !== null ? `. Intraclass correlation (share of variation between subcolumns) = ${fmt(r.icc, 3)}` : ''}</p>
      {arr(r.comparisons).length > 0 && (
        <table className="results compact"><thead><tr><th>Comparison</th><th>Mean difference</th><th>95% CI</th><th>P</th><th></th></tr></thead>
          <tbody>{arr(r.comparisons).map((c: any, i: number) => <tr key={i}><td>{c.a} vs. {c.b}</td><td>{fmt(c.diff)}</td><td>{fmt(c.ci_low)} to {fmt(c.ci_high)}</td><td>{P(c.p_adj)}</td><td className={c.p_adj < 0.05 ? 'sig' : 'ns'}>{stars(c.p_adj)}</td></tr>)}</tbody></table>
      )}
      <h4>Subcolumn means</h4>
      <table className="results compact"><thead><tr><th>Subcolumn</th><th>Group</th><th>Mean</th></tr></thead>
        <tbody>{arr(r.unit_means).map((u: any) => <tr key={u.unit}><td>{u.unit.split(':').slice(1).join(':')}</td><td>{u.group}</td><td>{fmt(u.mean)}</td></tr>)}</tbody></table>
    </>
  );
}

// ------------------------------------------------------------ multiple variables

export function MultivarPicker({ sheet, a, set }: { sheet: Sheet; a: AnalysisRequest | null; set: (p: Partial<AnalysisRequest>) => void }) {
  const md = sheet.data.kind === 'multivar' ? sheet.data : null;
  const vars = md ? md.vars : [];
  const an = a?.analysis ?? 'correlation_matrix';
  const xs = a?.x ?? vars.map((_, i) => i);
  if (an === 'mixed') {
    return (
      <>
        <label>Analysis
          <select value={an} onChange={(e) => set({ test: 'multivar', analysis: e.target.value })}>
            <option value="mixed">Linear / mixed model (LM, GLM, LMM, GLMM)</option>
            <option value="correlation_matrix">Correlation matrix (Pearson)</option>
            <option value="multiple_regression">Multiple linear regression</option>
          </select>
        </label>
        <ModelBuilder sheet={sheet} a={a} set={(p) => set({ ...p, test: 'multivar', analysis: 'mixed' })} />
      </>
    );
  }
  return (
    <>
      <label>Analysis
        <select value={an} onChange={(e) => e.target.value === 'mixed' ? set({ ...startModel(sheet), test: 'multivar', analysis: 'mixed' }) : set({ test: 'multivar', analysis: e.target.value, ...(e.target.value === 'multiple_regression' || e.target.value === 'logistic' ? { y: a?.y ?? vars.length - 1 } : {}) })}>
          <option value="correlation_matrix">Correlation matrix (Pearson)</option>
          <option value="correlation_matrix_s">Correlation matrix (Spearman)</option>
          <option value="multiple_regression">Multiple linear regression</option>
          <option value="logistic">Multiple logistic regression (Y = 0/1)</option>
          <option value="pca">Principal component analysis</option>
          <option value="kmeans">K-means clustering</option>
          <option value="hclust">Hierarchical clustering</option>
          <option value="mixed">Linear / mixed model (LM, GLM, LMM, GLMM)…</option>
        </select>
      </label>
      {(an === 'multiple_regression' || an === 'logistic') && (
        <label>Dependent (Y)<select value={a?.y ?? vars.length - 1} onChange={(e) => set({ y: Number(e.target.value) })}>{vars.map((v, i) => <option key={i} value={i}>{v}</option>)}</select></label>
      )}
      {(an === 'kmeans' || an === 'hclust') && <label>Clusters<NumInput min={2} max={10} value={a?.k ?? 3} onChange={(e) => set({ k: Number(e.target.value) })} /></label>}
      <div className="varpick">
        <span>Variables:</span>
        {vars.map((v, i) => (an === 'multiple_regression' || an === 'logistic') && i === (a?.y ?? vars.length - 1) ? null : (
          <label key={i} className="check"><input type="checkbox" checked={xs.includes(i)} onChange={(e) => set({ x: e.target.checked ? [...xs, i].sort((p, q) => p - q) : xs.filter((j) => j !== i) })} /> {v}</label>
        ))}
      </div>
    </>
  );
}

export function MixedResults({ r }: { r: any }) {
  const re = arr(r.random); const terms = arr(r.terms); const pw = arr(r.pairwise);
  return (
    <>
      <ModelHeadline r={r} />
      <p className="small muted"><code>{r.formula}</code>, n = {r.n} observations{arr(r.groups).map((g: any) => `, ${g.n} ${g.group}`).join('')}, AIC {fmt(r.aic)}</p>
      {arr(r.notes).map((t: any, i: number) => <p key={i} className="warn small">{t}</p>)}
      {r.singular && <p className="warn small">The random-effect variance is estimated as (nearly) zero — the model is “singular”. A simpler random-effects structure may fit as well.</p>}
      {terms.length > 0 && (<>
        <h4>Fixed effects{r.family === 'gaussian' ? ' (type III ANOVA, Satterthwaite df)' : ' (likelihood-ratio tests)'}</h4>
        <table className="results compact"><thead><tr><th>Term</th><th>{r.family === 'gaussian' ? 'F (DFn, DFd)' : 'χ² (df)'}</th><th>P</th><th></th></tr></thead>
          <tbody>{terms.map((t: any) => <tr key={t.term}><td>{t.term}</td><td>{r.family === 'gaussian' ? `F(${fmt(t.df1, 3)}, ${fmt(t.df2, 3)}) = ${fmt(t.F)}` : `χ²(${t.df1}) = ${fmt(t.chisq)}`}</td><td>{P(t.p)}</td><td className={t.p < 0.05 ? 'sig' : 'ns'}>{stars(t.p)}</td></tr>)}</tbody></table>
      </>)}
      <h4>Coefficients</h4>
      <table className="results compact"><thead><tr><th>Parameter</th><th>Estimate</th><th>SE</th><th>Statistic</th>{arr(r.coefficients).some((c: any) => c.df !== undefined && c.df !== null) && <th>df</th>}<th>P</th></tr></thead>
        <tbody>{arr(r.coefficients).map((c: any) => <tr key={c.name}><td>{c.name}</td><td>{fmt(c.estimate)}</td><td>{fmt(c.se)}</td><td>{fmt(c.stat)}</td>{c.df !== undefined && c.df !== null && <td>{fmt(c.df, 3)}</td>}<td>{c.p === undefined || c.p === null ? '—' : P(c.p)}</td></tr>)}</tbody></table>
      {re.length > 0 && (<>
        <h4>Random effects</h4>
        <table className="results compact"><thead><tr><th>Group</th><th>Term</th><th>Variance</th><th>SD</th></tr></thead>
          <tbody>{re.map((x: any, i: number) => <tr key={i}><td>{x.group}</td><td>{x.var2 ? `${x.term} × ${x.var2} (correlation)` : x.term ?? ''}</td><td>{x.var2 ? '' : fmt(x.variance)}</td><td>{fmt(x.sd)}</td></tr>)}</tbody></table>
      </>)}
      {pw.length > 0 && (<>
        <h4>Comparisons of {r.pairwise_factor}{r.pairwise_by ? ` within each ${r.pairwise_by}` : ''} (estimated marginal means{r.adjust && r.adjust !== 'none' ? `, ${r.adjust} correction` : ''})</h4>
        <table className="results compact"><thead><tr>{r.pairwise_by && <th>{r.pairwise_by}</th>}<th>Comparison</th><th>{r.ratio ? 'Ratio' : 'Difference'}</th><th>95% CI</th><th>P</th><th></th></tr></thead>
          <tbody>{pw.map((c: any, i: number) => <tr key={i}>{r.pairwise_by && <td>{c.by}</td>}<td>{c.a.replace(' / ', ' ÷ ')}</td><td>{fmt(c.diff)}</td><td>{fmt(c.ci_low)} to {fmt(c.ci_high)}</td><td>{P(c.p)}</td><td className={c.p < 0.05 ? 'sig' : 'ns'}>{stars(c.p)}</td></tr>)}</tbody></table>
      </>)}
    </>
  );
}

function ModelHeadline({ r }: { r: any }) {
  const terms = arr(r.terms).filter((t: any) => typeof t.p === 'number');
  const sig = terms.filter((t: any) => t.p < 0.05).map((t: any) => t.term.replace(/:/g, ' × '));
  const means = arr(r.means);
  return (
    <>
      <p className="plain">{terms.length ? (sig.length
        ? <>There is a significant effect of <b>{sig.join(', ')}</b>{terms.length > sig.length ? <> (not of {terms.filter((t: any) => t.p >= 0.05).map((t: any) => t.term.replace(/:/g, ' × ')).join(', ')})</> : null}.</>
        : <>None of the explanatory variables has a significant effect (all P ≥ 0.05).</>) : <>The model was fitted; see the coefficients below.</>}
        {r.ratio && arr(r.pairwise).length > 0 && ' Comparisons are shown as ratios (odds ratios for yes/no outcomes): 1 means no difference.'}</p>
      {means.length > 0 && (
        <table className="results compact"><thead><tr>{r.pairwise_by && <th>{r.pairwise_by}</th>}<th>{r.pairwise_factor}</th><th>{r.family === 'binomial' ? 'Estimated probability' : 'Estimated mean'}</th><th>95% CI</th></tr></thead>
          <tbody>{means.map((x: any, i: number) => <tr key={i}>{r.pairwise_by && <td>{x.by}</td>}<td>{x.level}</td><td>{fmt(x.mean)}</td><td>{fmt(x.ci_low)} to {fmt(x.ci_high)}</td></tr>)}</tbody></table>
      )}
    </>
  );
}

export function MultivarResults({ r }: { r: any }) {
  if (r.analysis === 'mixed') return <MixedResults r={r} />;
  if (r.analysis === 'correlation_matrix') {
    const vars = arr<string>(r.vars);
    return (
      <>
        <p className="small">Correlation coefficients (r); P values below. The graph shows the matrix as a heatmap (* P &lt; 0.05).</p>
        <table className="results compact"><thead><tr><th></th>{vars.map((v) => <th key={v}>{v}</th>)}</tr></thead>
          <tbody>{vars.map((v, i) => <tr key={v}><td><b>{v}</b></td>{vars.map((_, j) => { const rr = arr<number>(r.r[i])[j]; const p = arr<number | null>(r.p[i])[j];
            return <td key={j}>{fmt(rr, 3)}{i !== j && <div className={`small ${p !== null && p < 0.05 ? 'sig' : 'muted'}`}>P {P(p)}</div>}</td>; })}</tr>)}</tbody></table>
      </>
    );
  }
  if (r.analysis === 'multiple_regression' || r.analysis === 'logistic') {
    const lg = r.analysis === 'logistic';
    return (
      <>
        {lg ? <p className="plain">Likelihood-ratio test vs. intercept-only model: χ²({r.lr.df}) = {fmt(r.lr.chisq)}, P {Peq(r.lr.p)}. Area under ROC curve = {fmt(r.auc, 3)}; Tjur R² = {fmt(r.tjur_r2, 3)}; n = {r.n}.</p>
          : <p className="plain">R² = <b>{fmt(r.r2, 4)}</b> (adjusted {fmt(r.adj_r2, 4)}), F({r.df1}, {r.df2}) = {fmt(r.F)}, P {Peq(r.p)}. Sy.x = {fmt(r.syx)}; n = {r.n}. Dependent variable: {r.y}.</p>}
        <table className="results compact">
          <thead><tr><th>Parameter</th><th>{lg ? 'β' : 'Estimate'}</th><th>SE</th>{lg && <th>Odds ratio</th>}<th>95% CI{lg ? ' (odds ratio)' : ''}</th><th>{lg ? 'z' : 't'}</th><th>P</th><th></th></tr></thead>
          <tbody>{arr(r.coefficients).map((c: any) => <tr key={c.name}><td>{c.name}</td><td>{fmt(c.estimate)}</td><td>{fmt(c.se)}</td>{lg && <td>{fmt(c.odds_ratio)}</td>}<td>{fmt(c.ci_low)} to {fmt(c.ci_high)}</td><td>{fmt(lg ? c.z : c.t)}</td><td>{P(c.p)}</td><td className={c.p < 0.05 ? 'sig' : 'ns'}>{stars(c.p)}</td></tr>)}</tbody>
        </table>
        {!lg && <SimpleChart xTitle={`Predicted ${r.y}`} yTitle={`Actual ${r.y}`} points={arr<number>(r.fitted).map((x, i) => ({ x, y: arr<number>(r.actual)[i] }))} lines={[{ x: [Math.min(...arr<number>(r.fitted)), Math.max(...arr<number>(r.fitted))], y: [Math.min(...arr<number>(r.fitted)), Math.max(...arr<number>(r.fitted))], color: '#aaa', dash: '4 3' }]} />}
      </>
    );
  }
  if (r.analysis === 'pca') {
    const vars = arr<string>(r.vars); const pct = arr<number>(r.pct);
    return (
      <>
        <p className="plain">{pct.length} components; {r.kaiser} with eigenvalue &gt; 1 (Kaiser rule). PC1 explains {fmt(pct[0], 3)}% and PC2 {fmt(pct[1], 3)}% of the variance. The graph shows the PC1 × PC2 scores.</p>
        <table className="results compact"><thead><tr><th>Component</th><th>Eigenvalue</th><th>% variance</th><th>Cumulative %</th></tr></thead>
          <tbody>{pct.map((p, i) => <tr key={i}><td>PC{i + 1}</td><td>{fmt(arr<number>(r.eigenvalues)[i])}</td><td>{fmt(p, 3)}</td><td>{fmt(arr<number>(r.cum_pct)[i], 3)}</td></tr>)}</tbody></table>
        <h4>Loadings</h4>
        <table className="results compact"><thead><tr><th>Variable</th>{pct.map((_, i) => <th key={i}>PC{i + 1}</th>)}</tr></thead>
          <tbody>{vars.map((v, i) => <tr key={v}><td>{v}</td>{arr<number>(r.loadings[i]).map((l, j) => <td key={j}>{fmt(l, 3)}</td>)}</tr>)}</tbody></table>
        <SimpleChart xTitle="Principal component" yTitle="Eigenvalue" lines={[{ x: pct.map((_, i) => i + 1), y: arr<number>(r.eigenvalues) }]} points={pct.map((_, i) => ({ x: i + 1, y: arr<number>(r.eigenvalues)[i] }))} hlines={[{ y: 1, dash: '4 3', label: 'eigenvalue 1' }]} />
      </>
    );
  }
  if (r.analysis === 'kmeans' || r.analysis === 'hclust') {
    const vars = arr<string>(r.vars);
    return (
      <>
        <p className="plain">Cluster sizes: {arr(r.sizes).map((s, i) => `cluster ${i + 1}: ${s}`).join(', ')}. The scatter plot on the graph is coloured by cluster.</p>
        <table className="results compact"><thead><tr><th>Cluster</th>{vars.map((v) => <th key={v}>{v} (mean)</th>)}</tr></thead>
          <tbody>{arr(r.centers).map((c: any, i: number) => <tr key={i}><td>{i + 1}</td>{arr<number>(c).map((x, j) => <td key={j}>{fmt(x)}</td>)}</tr>)}</tbody></table>
        <h4>Row assignments</h4>
        <p className="small">{arr<number>(r.rows).map((row, i) => `row ${row + 1} → ${arr<number>(r.cluster)[i]}`).join(', ')}</p>
      </>
    );
  }
  return null;
}

// ------------------------------------------------------------ parts of whole (computed without R)

export function partsResult(sheet: Sheet) {
  if (sheet.data.kind !== 'parts') return null;
  const d = sheet.data;
  const vals = d.values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
  const tot = vals.reduce((a, b) => a + b, 0);
  return { kind: 'parts', test_label: 'Fraction of total', total: tot, rows: d.categories.map((c, i) => ({ name: c, value: vals[i], pct: tot ? (100 * vals[i]) / tot : NaN })), rcode: 'x <- setNames(d$value, d$category)\nprop.table(x) * 100\n' };
}

export function PartsResults({ r }: { r: any }) {
  return (
    <table className="results compact"><thead><tr><th>Category</th><th>Value</th><th>% of total</th></tr></thead>
      <tbody>{r.rows.map((x: any) => <tr key={x.name}><td>{x.name}</td><td>{fmt(x.value)}</td><td>{fmt(x.pct, 4)}%</td></tr>)}<tr><td><b>Total</b></td><td><b>{fmt(r.total)}</b></td><td>100%</td></tr></tbody></table>
  );
}

// ------------------------------------------------------------ XY extras

export function XYExtraResults({ r }: { r: any }) {
  const ser = arr(r.series);
  if (r.analysis === 'auc') {
    return (
      <table className="results compact"><thead><tr><th>Data set</th><th>Total area</th><th>Positive area</th><th>Negative area</th><th>Peak X</th><th>Peak Y</th></tr></thead>
        <tbody>{ser.map((s: any) => s.error ? <tr key={s.name}><td>{s.name}</td><td colSpan={5}>{s.error}</td></tr> : <tr key={s.name}><td>{s.name}</td><td>{fmt(s.total)}</td><td>{fmt(s.positive)}</td><td>{fmt(s.negative)}</td><td>{fmt(s.peak_x)}</td><td>{fmt(s.peak_y)}</td></tr>)}</tbody></table>
    );
  }
  if (r.analysis === 'lowess') return <p className="plain">LOWESS curves are drawn on the graph for {ser.filter((s: any) => !s.error).length} data set(s).</p>;
  return (
    <table className="results compact"><thead><tr><th>Data set</th><th>Parameter</th><th>Estimate</th><th>95% CI</th></tr></thead>
      <tbody>{ser.flatMap((s: any) => s.error ? [<tr key={s.name}><td>{s.name}</td><td colSpan={3}>{s.error}</td></tr>] : arr(s.params).map((p: any, i: number) => <tr key={`${s.name}${i}`}><td>{i === 0 ? s.name : ''}</td><td>{p.name}</td><td>{fmt(p.estimate)}</td><td>{p.ci_low === null ? '—' : `${fmt(p.ci_low)} to ${fmt(p.ci_high)}`}</td></tr>))}</tbody></table>
  );
}

export function InterpolatedTable({ r }: { r: any }) {
  const ser = arr(r.series).filter((s: any) => s.interpolated);
  if (!ser.length) return null;
  return (
    <>
      <h4>Interpolated X values (unknowns)</h4>
      <table className="results compact"><thead><tr><th>Unknown Y</th>{ser.map((s: any) => <th key={s.name}>{s.name}: X</th>)}</tr></thead>
        <tbody>{arr<number>(ser[0].interpolated.y).map((y, i) => <tr key={i}><td>{fmt(y)}</td>{ser.map((s: any) => <td key={s.name}>{(() => { const v = arr<number | null>(s.interpolated.x)[i]; return v === null ? 'out of range' : fmt(v); })()}</td>)}</tr>)}</tbody></table>
    </>
  );
}

export { RCode };
