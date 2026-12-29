// Curve fitting choices: equation library, the user's own equation, parameter rules, weighting and comparisons.
import type { AnalysisRequest, Sheet } from '../types';
import { EQUATIONS, customParams, eqGroups } from '../model/equations';
import Tip from './Tip';
import NumInput from './NumInput';

type Rule = NonNullable<AnalysisRequest['constraints']>[number];

export function EquationSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {eqGroups.map((g) => <optgroup key={g} label={g}>{EQUATIONS.filter((q) => q.group === g).map((q) => <option key={q.v} value={q.v}>{q.label}</option>)}</optgroup>)}
      <optgroup label="Your own"><option value="custom">Type your own equation…</option></optgroup>
    </select>
  );
}

/** the parameters an equation normally holds constant (hot ligand concentration, inhibitor concentration, F…) */
export function constantsOf(model: string): Rule[] {
  const c = EQUATIONS.find((q) => q.v === model)?.constants ?? {};
  return Object.entries(c).map(([param, value]) => ({ param, mode: 'constant' as const, value }));
}

export function paramsOf(a: AnalysisRequest): string[] {
  if (a.model === 'custom') return customParams(a.equation ?? '');
  return EQUATIONS.find((q) => q.v === (a.model ?? 'fpl'))?.params ?? [];
}

export default function FitOptions({ sheet, a, set }: { sheet: Sheet; a: AnalysisRequest; set: (p: Partial<AnalysisRequest>) => void }) {
  const params = paramsOf(a);
  const nSets = sheet.data.kind === 'xy' ? sheet.data.series.length : 1;
  const rule = (p: string): Rule => a.constraints?.find((c) => c.param === p) ?? { param: p, mode: 'fit' };
  const setRule = (r: Rule) => set({ constraints: [...(a.constraints ?? []).filter((c) => c.param !== r.param && params.includes(c.param)), ...(r.mode === 'fit' ? [] : [r])] });
  const eq = EQUATIONS.find((q) => q.v === a.model);
  const cmp = a.compare ?? { kind: 'none' };

  return (
    <div className="fit-options">
      <div className="fo-row">
        <span className="fo-q">Equation</span>
        <EquationSelect value={a.model ?? 'fpl'} onChange={(v) => set({ model: v, constraints: constantsOf(v), compare: a.compare?.kind === 'param' ? { kind: 'none' } : a.compare })} />
        {eq && <code className="fo-formula">{eq.formula}</code>}
      </div>
      {a.model === 'custom' && (
        <div className="fo-row">
          <span className="fo-q">Your equation</span>
          <input className="mono fo-eq" defaultValue={a.equation ?? 'Y = Plateau + (Y0 - Plateau) * exp(-K * X)'} key={a.equation ?? ''} placeholder="Y = A * exp(-K * X) + C"
            onBlur={(e) => set({ equation: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          <Tip line="Use X, any parameter names, and R functions">Write Y = … using X and your own parameter names (any word other than X). You can use +, −, *, /, ^ and functions like exp, log, log10, sqrt, sin, pnorm. Starting values below help hard fits converge.</Tip>
        </div>
      )}
      {params.length > 0 && (
        <div className="fo-row">
          <span className="fo-q">Parameters</span>
          <table className="fo-params">
            <tbody>
              {params.map((p, i) => {
                const r = rule(p);
                return (
                  <tr key={p}>
                    <td className="mono">{p}</td>
                    <td>
                      <select value={r.mode} onChange={(e) => setRule({ ...r, mode: e.target.value as Rule['mode'], value: r.value ?? 0 })}>
                        <option value="fit">Fit it</option>
                        <option value="constant">Hold constant at</option>
                        {nSets > 1 && <option value="shared">Same for all data sets</option>}
                        {nSets > 1 && <option value="setname">A known value: the number in each data set's name</option>}
                        <option value="gt">Must be greater than</option>
                        <option value="lt">Must be less than</option>
                      </select>
                    </td>
                    <td>{['constant', 'gt', 'lt'].includes(r.mode) && <NumInput className="fo-num" value={r.value ?? 0} onChange={(e) => setRule({ ...r, value: Number(e.target.value) })} />}</td>
                    {a.model === 'custom' && <td><span className="muted small">start</span> <NumInput className="fo-num" value={a.eqStarts?.[i] ?? 1} onChange={(e) => { const s = params.map((_, k) => a.eqStarts?.[k] ?? 1); s[i] = Number(e.target.value); set({ eqStarts: s }); }} /></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Tip line="Hold a parameter constant, or share it in a global fit">“Hold constant” fixes a value you already know (for example Bottom = 0). “The number in each data set's name” uses a known value that differs per data set — name data sets “0 µM”, “1 µM”, “3 µM” for an inhibitor series. “Same for all data sets” fits every data set together with one shared value (a global fit) — common for Hill slopes. Limits keep a parameter in a sensible range.</Tip>
        </div>
      )}
      <div className="fo-row">
        <span className="fo-q">Weighting</span>
        <select value={a.weighting ?? 'none'} onChange={(e) => set({ weighting: e.target.value as AnalysisRequest['weighting'] })}>
          <option value="none">None (least squares)</option>
          <option value="y2">Relative: 1/Y² (scatter grows with Y)</option>
          <option value="y">Poisson: 1/Y (counts)</option>
          <option value="x2">1/X²</option>
          <option value="sd">1/SD² of the replicates</option>
        </select>
      </div>
      <div className="fo-row">
        <span className="fo-q">Compare</span>
        <select value={cmp.kind === 'param' ? `p:${cmp.param}` : cmp.kind === 'model' ? 'model' : 'none'} onChange={(e) => {
          const v = e.target.value;
          set({ compare: v === 'none' ? { kind: 'none' } : v === 'model' ? { kind: 'model', model2: cmp.model2 ?? (a.model === 'fpl' ? 'tpl' : 'fpl') } : { kind: 'param', param: v.slice(2) } });
        }}>
          <option value="none">Nothing</option>
          {nSets > 1 && params.map((p) => <option key={p} value={`p:${p}`}>Does {p} differ between data sets?</option>)}
          <option value="model">Does another equation fit better?</option>
        </select>
        {cmp.kind === 'model' && <EquationSelect value={cmp.model2 ?? 'tpl'} onChange={(v) => set({ compare: { ...cmp, model2: v } })} />}
        {cmp.kind === 'model' && cmp.model2 === 'custom' && <input className="mono fo-eq" defaultValue={cmp.equation2 ?? ''} placeholder="Y = …" onBlur={(e) => set({ compare: { ...cmp, equation2: e.target.value } })} />}
      </div>
    </div>
  );
}

/** residuals against X for each data set: a quick check that the curve follows the data */
export function ResidualPlot({ series }: { series: any[] }) {
  const sets = series.filter((s) => s.residuals);
  if (!sets.length) return null;
  const xs = sets.flatMap((s) => [].concat(s.residuals.x)) as number[], ys = sets.flatMap((s) => [].concat(s.residuals.y)) as number[];
  const lx = xs.every((x) => x > 0) && Math.max(...xs) / Math.min(...xs) > 100;
  const tx = (x: number) => (lx ? Math.log10(x) : x);
  const x0 = Math.min(...xs.map(tx)), x1 = Math.max(...xs.map(tx)), ym = Math.max(...ys.map(Math.abs)) || 1;
  const W = 360, H = 120, P = 8;
  const X = (x: number) => P + ((tx(x) - x0) / (x1 - x0 || 1)) * (W - 2 * P), Y = (y: number) => H / 2 - (y / ym) * (H / 2 - P);
  const colors = ['#2a6fdb', '#d9472b', '#2b9a5a', '#8e44ad', '#e67e22'];
  return (
    <div className="residuals">
      <h4>Residuals <span className="muted small">(data − curve; should scatter randomly around 0)</span></h4>
      <svg width={W} height={H} className="resid-svg">
        <line x1={P} x2={W - P} y1={H / 2} y2={H / 2} stroke="#999" strokeDasharray="3 3" />
        {sets.map((s, k) => ([].concat(s.residuals.x) as number[]).map((x, i) => <circle key={`${k}-${i}`} cx={X(x)} cy={Y(([].concat(s.residuals.y) as number[])[i])} r={2.6} fill={colors[k % colors.length]} opacity={0.85} />))}
      </svg>
    </div>
  );
}
