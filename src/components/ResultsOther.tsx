// Results views for XY, contingency and survival tables.
import FitOptions, { ResidualPlot } from './FitOptions';
import Tip from './Tip';
import { useState } from 'react';
import type { AnalysisRequest, Sheet } from '../types';
import { fmt, formatP, stars } from '../model/stats';
import { InterpolatedTable, XYExtraResults } from './ResultsMore';
import CodeBox, { useCodeMode } from './CodeBox';
import { marksToComparisons } from '../model/rcode';
import NumInput from './NumInput';

interface Props {
  sheet: Sheet;
  running: boolean;
  onChangeAnalysis: (a: AnalysisRequest | null) => void;
  onRun: () => void;
}

const P = (p: number | null | undefined) => (p === null || p === undefined ? '—' : p < 0.0001 ? '<0.0001' : formatP(p));
/** '= 0.012' or '< 0.0001', to follow a 'P' */
const Peq = (p: number | null | undefined) => { const t = P(p); return t.startsWith('<') ? `< ${t.slice(1)}` : `= ${t}`; };
const Verdict = ({ p, yes, no }: { p: number; yes: string; no: string }) => (p < 0.05 ? <span className="sig">{yes}</span> : <span className="ns">{no}</span>);

export function RCode({ code, sheet, analysis, onChange }: { code: string; sheet?: Sheet; analysis?: AnalysisRequest | null; onChange?: (a: AnalysisRequest | null) => void }) {
  const [copied, setCopied] = useState(false);
  const cm = useCodeMode();
  if (cm.on && sheet && analysis && onChange) {
    return (
      <CodeBox sheet={sheet} title="R code for this analysis" original={code || '# Tessera ran this analysis without R code\n'} saved={analysis.code}
        onSave={(c) => { if (c !== analysis.code) onChange({ ...analysis, code: c, ...(c ? {} : { codeMarks: undefined }) }); }}
        onRun={(r, c) => { if (r.marks) onChange({ ...analysis, code: c !== code ? c : undefined, codeMarks: marksToComparisons(sheet, r.marks) }); }}
        help={<>Your table is in <code>d</code>{['column', 'grouped', 'nested'].includes(sheet.data.kind) ? <> (and in long format in <code>long</code>: group, value, row)</> : null}. Change anything and press Run. To change the brackets on Tessera's graph, make a data frame <code>marks</code> with columns <code>group1</code>, <code>group2</code> and <code>p</code> (optional <code>row</code> for Two factors tables and <code>label</code> for your own text).</>}
        extra={analysis.codeMarks ? <button className="link" onClick={() => onChange({ ...analysis, codeMarks: undefined })}>Use Tessera's brackets again</button> : undefined} />
    );
  }
  if (!code) return null;
  return (
    <>
      <h4>R code <button className="link" onClick={() => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy'}</button></h4>
      <pre className="rcode">{code}</pre>
    </>
  );
}


function XYPicker({ a, set }: { a: AnalysisRequest | null; set: (p: Partial<AnalysisRequest>) => void }) {
  return (
    <>
      <label>Analysis
        <select value={a?.analysis ?? ''} onChange={(e) => set({ test: 'xy', analysis: e.target.value, model: e.target.value === 'nonlinear' ? a?.model ?? 'fpl' : undefined, constraints: undefined, compare: undefined })}>
          <option value="" disabled>Choose an analysis…</option>
          <option value="linear">Simple linear regression</option>
          <option value="nonlinear">Nonlinear regression (curve fit)</option>
          <option value="correlation">Correlation (Pearson and Spearman)</option>
          <option value="deming">Deming (Model II) linear regression</option>
          <option value="logistic">Simple logistic regression (Y = 0 or 1)</option>
          <option value="lowess">Fit LOWESS smoothing curve</option>
          <option value="auc">Area under the curve</option>
        </select>
      </label>
      {(a?.analysis === 'linear' || a?.analysis === 'nonlinear') && (
        <label>Interpolate unknown Y values
          <input placeholder="e.g. 25, 50, 75" defaultValue={(a.unknowns ?? []).join(', ')} key={(a.unknowns ?? []).join(',')}
            onBlur={(e) => set({ unknowns: e.target.value.split(/[,;\s]+/).map(Number).filter((v) => e.target.value.trim() !== '' && Number.isFinite(v)) })} />
        </label>
      )}
      {a?.analysis === 'auc' && <label>Baseline Y<NumInput value={a.baseline ?? 0} onChange={(e) => set({ baseline: Number(e.target.value) })} /></label>}
      {a?.analysis && ['linear', 'nonlinear', 'logistic', 'deming'].includes(a.analysis) && (
        <label className="check"><input type="checkbox" checked={!!a.xLog} onChange={(e) => set({ xLog: e.target.checked })} /> X values are concentrations: fit against log(X)</label>
      )}
    </>
  );
}

function XYResults({ r }: { r: any }) {
  const ok = (r.series ?? []).filter((s: any) => !s.error);
  const bad = (r.series ?? []).filter((s: any) => s.error);
  if (r.analysis === 'correlation') {
    return (
      <>
        <table className="results">
          <thead><tr><th>Data set</th><th>N</th><th>Pearson r</th><th>95% CI</th><th>R²</th><th>P (two-tailed)</th><th>Spearman r</th><th>P</th></tr></thead>
          <tbody>{ok.map((s: any) => (
            <tr key={s.name}><td>{s.name}</td><td>{s.n}</td><td>{fmt(s.pearson.r)}</td><td>{s.pearson.ci_low === null ? '—' : `${fmt(s.pearson.ci_low)} to ${fmt(s.pearson.ci_high)}`}</td><td>{fmt(s.pearson.r2)}</td>
              <td className={s.pearson.p < 0.05 ? 'sig' : 'ns'}>{P(s.pearson.p)} {stars(s.pearson.p)}</td><td>{fmt(s.spearman.r)}</td><td>{P(s.spearman.p)}</td></tr>
          ))}</tbody>
        </table>
        {bad.map((s: any) => <div key={s.name} className="warn-box">⚠ {s.name}: {s.error}</div>)}
      </>
    );
  }
  return (
    <>
      {r.formula && <p className="small mono">{r.formula}{r.xLog ? '   (X = log10 of the entered values)' : ''}</p>}
      {ok.length > 0 && (
        <table className="results">
          <thead>
            <tr><th>Best-fit values</th>{ok.map((s: any) => <th key={s.name}>{s.name}</th>)}</tr>
          </thead>
          <tbody>
            {ok[0].params.map((p0: any, i: number) => (
              <tr key={p0.name}>
                <td><b>{p0.name}</b></td>
                {ok.map((s: any) => { const p = s.params[i]; return (
                  <td key={s.name} className={p?.derived ? 'derived' : ''}>{fmt(p?.estimate)}{p?.se !== null && p?.se !== undefined ? <span className="muted"> ± {fmt(p.se, 3)}</span> : null}{p?.constant && <span className="tag">constant</span>}{p?.shared && <span className="tag">shared</span>}
                    {p?.ci_low !== null && p?.ci_low !== undefined && <div className="muted small">95% CI {fmt(p.ci_low)} to {fmt(p.ci_high)}</div>}</td>); })}
              </tr>
            ))}
            <tr><td>R squared</td>{ok.map((s: any) => <td key={s.name}>{fmt(s.r2, 4)}</td>)}</tr>
            <tr><td>Sy.x</td>{ok.map((s: any) => <td key={s.name}>{fmt(s.syx)}</td>)}</tr>
            <tr><td>Degrees of freedom</td>{ok.map((s: any) => <td key={s.name}>{s.df}</td>)}</tr>
            {r.analysis === 'linear' && <tr><td>Slope ≠ 0?</td>{ok.map((s: any) => <td key={s.name} className={s.p < 0.05 ? 'sig' : 'ns'}>F = {fmt(s.F)}, P {Peq(s.p)}</td>)}</tr>}
            {ok.some((s: any) => s.runs) && <tr><td>Runs test <Tip line="Does the curve deviate systematically?">Counts runs of points on the same side of the curve. Too few runs (small P) means the data systematically deviate from the curve, so another equation may fit better.</Tip></td>{ok.map((s: any) => <td key={s.name} className={s.runs?.p < 0.05 ? 'sig' : ''}>{s.runs ? `${s.runs.runs} runs, P = ${s.runs.p === null || s.runs.p === undefined ? '—' : P(s.runs.p)}` : '—'}</td>)}</tr>}
            <tr><td>Number of points</td>{ok.map((s: any) => <td key={s.name}>{s.n}</td>)}</tr>
          </tbody>
        </table>
      )}
      {bad.map((s: any) => <div key={s.name} className="warn-box">⚠ {s.name}: {s.error}</div>)}
      {r.comparison?.slopes && (
        <p className="plain">Are the slopes equal? F({fmt(r.comparison.slopes.df1)}, {fmt(r.comparison.slopes.df2)}) = {fmt(r.comparison.slopes.F)}, P {Peq(r.comparison.slopes.p)} — <Verdict p={r.comparison.slopes.p} yes="the slopes differ significantly" no="no significant difference between slopes" />.
          {r.comparison.slopes.p >= 0.05 && r.comparison.intercepts && <> Are the intercepts equal? P {Peq(r.comparison.intercepts.p)} — <Verdict p={r.comparison.intercepts.p} yes="the lines are significantly offset" no="the intercepts do not differ" />.</>}
        </p>
      )}
      {r.comparison?.curves && (
        <p className="plain">Does one curve fit all data sets? Extra sum-of-squares F test: F({fmt(r.comparison.curves.df1)}, {fmt(r.comparison.curves.df2)}) = {fmt(r.comparison.curves.F)}, P {Peq(r.comparison.curves.p)} — <Verdict p={r.comparison.curves.p} yes="the curves differ significantly" no="one curve fits all data sets" />.</p>
      )}
    </>
  );
}

function FitExtras({ r }: { r: any }) {
  const pt = r.param_test, mt: any[] = Array.isArray(r.model_test) ? r.model_test : r.model_test ? [r.model_test] : [];
  const ok = (r.series ?? []).filter((s: any) => !s.error);
  return (
    <>
      {r.global && <p className="small muted">Global fit: all data sets were fitted together, sharing the parameters marked “shared”.{r.weighting !== 'none' ? ' Weighted fit.' : ''}</p>}
      {ok.some((s: any) => s.ambiguous) && <p className="warn small">The fit is ambiguous: some parameters cannot be determined from these data (no standard errors). Hold one constant or use a simpler equation.</p>}
      {pt && (
        <p className="plain">Is {pt.param} the same for all data sets? Extra sum-of-squares F test: F({fmt(pt.df1)}, {fmt(pt.df2)}) = {fmt(pt.F)}, P {Peq(pt.p)} — <Verdict p={pt.p} yes={`${pt.param} differs between the data sets`} no={`one ${pt.param} fits all data sets`} />.
          <span className="muted small"> (AICc difference {fmt(pt.aicc_diff)}; positive favours different values.)</span></p>
      )}
      {mt.length > 0 && (<>
        <h4>Which equation fits better? <span className="muted small">(A is this equation, B is {r.model2_label})</span></h4>
        <table className="results compact"><thead><tr><th>Data set</th><th>AICc: chance A is correct</th><th>Extra sum-of-squares F test</th><th>Preferred</th></tr></thead>
          <tbody>{mt.map((m: any) => m.error ? <tr key={m.name}><td>{m.name}</td><td colSpan={3}>{m.error}</td></tr> : (
            <tr key={m.name}><td>{m.name}</td><td>{fmt(100 * m.prob_a, 3)}%</td>
              <td>{m.ftest ? `F(${fmt(m.ftest.df1)}, ${fmt(m.ftest.df2)}) = ${fmt(m.ftest.F)}, P ${Peq(m.ftest.p)}` : <span className="muted">not nested</span>}</td>
              <td><b>{m.ftest ? (m.ftest.p < 0.05 ? (m.ftest.simpler === 'A' ? 'B' : 'A') : m.ftest.simpler) : (m.prob_a >= 0.5 ? 'A' : 'B')}</b></td></tr>))}</tbody></table>
        <p className="small muted">The F test is valid only when the simpler equation is a special case of the other (for example a Hill slope of 1); AICc works for any pair.</p>
      </>)}
      <ResidualPlot series={ok} />
    </>
  );
}

function ContingencyResults({ r }: { r: any }) {
  return (
    <>
      <p className="plain">{r.test_label}: <b>{r.summary.stat_name ? `${r.summary.stat_name} = ${fmt(r.summary.stat)}${r.summary.df1 ? `, df = ${r.summary.df1}` : ''}, ` : ''}P {Peq(r.summary.p)}</b> ({stars(r.summary.p)}). The outcome <Verdict p={r.summary.p} yes="depends significantly on the group" no="does not differ significantly between groups" />.</p>
      {r.warnings?.length > 0 && <div className="warn-box">{r.warnings.map((w: string, i: number) => <div key={i}>⚠ {w}</div>)}</div>}
      {r.effects && (
        <table className="results compact">
          <thead><tr><th>Effect size ({r.rows[0]} vs. {r.rows[1]}, outcome “{r.cols[0]}”)</th><th>Value</th><th>95% CI</th></tr></thead>
          <tbody>{r.effects.map((e: any) => <tr key={e.name}><td>{e.name}</td><td>{fmt(e.estimate)}</td><td>{e.ci_low === null ? '—' : `${fmt(e.ci_low)} to ${fmt(e.ci_high)}`}</td></tr>)}</tbody>
        </table>
      )}
      <h4>Observed counts (row %) and expected counts</h4>
      <table className="results compact">
        <thead><tr><th></th>{r.cols.map((c: string) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{r.rows.map((row: string, i: number) => (
          <tr key={row}><td><b>{row}</b></td>{r.cols.map((_: string, j: number) => <td key={j}>{[].concat(r.counts[i])[j]} <span className="muted">({fmt([].concat(r.row_pct[i])[j], 3)}%), expected {fmt([].concat(r.expected[i])[j], 3)}</span></td>)}</tr>
        ))}</tbody>
      </table>
    </>
  );
}

function SurvivalResults({ r }: { r: any }) {
  const meds = [].concat(r.medians ?? []) as any[];
  return (
    <>
      {r.logrank && (
        <p className="plain">Log-rank (Mantel-Cox) test: <b>χ²({r.logrank.df}) = {fmt(r.logrank.chisq)}, P {Peq(r.logrank.p)}</b> ({stars(r.logrank.p)}). The survival curves <Verdict p={r.logrank.p} yes="differ significantly" no="do not differ significantly" />.
          {' '}Peto-Peto-Wilcoxon (weights early deaths more): P {Peq(r.wilcoxon.p)}.</p>
      )}
      {r.hazard_ratio && <p className="plain">Hazard ratio ({r.hazard_ratio.label}, Cox model): <b>{fmt(r.hazard_ratio.estimate)}</b>, 95% CI {fmt(r.hazard_ratio.ci_low)} to {fmt(r.hazard_ratio.ci_high)}.</p>}
      <table className="results compact">
        <thead><tr><th>Group</th><th>Subjects</th><th>Events</th><th>Median survival</th><th>95% CI</th></tr></thead>
        <tbody>{meds.map((m) => <tr key={m.name}><td>{m.name}</td><td>{m.n}</td><td>{m.events}</td><td>{m.median === null ? 'Undefined (>50% survive)' : fmt(m.median)}</td><td>{m.ci_low === null ? '—' : `${fmt(m.ci_low)} to ${m.ci_high === null ? '∞' : fmt(m.ci_high)}`}</td></tr>)}</tbody>
      </table>
    </>
  );
}

export default function OtherResults({ sheet, running, onChangeAnalysis, onRun }: Props) {
  const a = sheet.analysis;
  const r = sheet.result;
  const kind = sheet.data.kind;
  const set = (p: Partial<AnalysisRequest>) => onChangeAnalysis({ ...(a ?? { test: kind === 'xy' ? 'xy' : kind === 'contingency' ? 'fisher' : 'survival' }), ...p });
  return (
    <div className="results-view">
      <div className="analysis-bar">
        {kind === 'xy' && <XYPicker a={a} set={set} />}
        {kind === 'xy' && a?.analysis === 'nonlinear' && <FitOptions sheet={sheet} a={a} set={set} />}
        {kind === 'contingency' && (
          <>
            <label>Test
              <select value={a?.test ?? 'fisher'} onChange={(e) => set({ test: e.target.value })}>
                <option value="fisher">Fisher's exact test</option>
                <option value="chisq">Chi-square test</option>
              </select>
            </label>
            {a?.test === 'chisq' && <label className="check"><input type="checkbox" checked={!!a.yates} onChange={(e) => set({ yates: e.target.checked })} /> Yates' continuity correction (2×2)</label>}
          </>
        )}
        {kind === 'survival' && <label>Analysis<select value="survival" onChange={() => set({ test: 'survival' })}><option value="survival">Kaplan-Meier survival analysis</option></select></label>}
        <button className="primary" onClick={() => (a ? onRun() : set({}))} disabled={running || (kind === 'xy' && !a?.analysis)}>{running ? 'Running…' : a ? 'Re-run' : 'Analyze'}</button>
        {a && <button className="link" onClick={() => onChangeAnalysis(null)}>Remove analysis</button>}
      </div>
      {sheet.resultError && <div className="error-box"><b>R could not run this analysis.</b> {sheet.resultError}</div>}
      {!a && <div className="empty">Choose an analysis above. Results update automatically whenever you change the data.</div>}
      {r && !sheet.resultError && r.kind === kind && (
        <div className="results-body">
          <h3>{r.test_label}</h3>
          {kind === 'xy' && (['auc', 'deming', 'logistic', 'lowess'].includes(r.analysis) ? <XYExtraResults r={r} /> : <XYResults r={r} />)}
          {kind === 'xy' && r.analysis === 'nonlinear' && <FitExtras r={r} />}
          {kind === 'xy' && <InterpolatedTable r={r} />}
          {kind === 'contingency' && <ContingencyResults r={r} />}
          {kind === 'survival' && <SurvivalResults r={r} />}
          <RCode code={r.rcode} sheet={sheet} analysis={sheet.analysis} onChange={onChangeAnalysis} />
        </div>
      )}
    </div>
  );
}
