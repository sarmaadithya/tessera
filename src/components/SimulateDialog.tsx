// Simulate data (groups or a curve with noise) and Monte Carlo power analysis.
import { useEffect, useState } from 'react';
import type { TableData } from '../types';
import { rCall } from '../engine';
import { EQUATIONS } from '../model/equations';
import { EquationSelect } from './FitOptions';
import Tip from './Tip';
import NumInput from './NumInput';

type Group = { name: string; mean: number; sd: number; n: number };
type Kind = 'groups' | 'curve' | 'power';

const fmtPct = (v: number) => `${(100 * v).toFixed(1)}%`;

export default function SimulateDialog({ onCreate, onClose }: { onCreate: (name: string, data: TableData) => void; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('groups');
  const [groups, setGroups] = useState<Group[]>([{ name: 'Control', mean: 10, sd: 2, n: 8 }, { name: 'Treated', mean: 12, sd: 2, n: 8 }]);
  const [dist, setDist] = useState<'normal' | 'lognormal' | 'poisson'>('normal');
  const [seed, setSeed] = useState<string>('');
  // curve
  const [model, setModel] = useState('fpl');
  const eq = EQUATIONS.find((q) => q.v === model);
  const defaults: Record<string, Record<string, number>> = { fpl: { Bottom: 0, Top: 100, LogEC50: -7, HillSlope: 1 }, exp_decay: { Y0: 100, Plateau: 10, K: 0.3 }, michaelis: { Vmax: 100, Km: 2 }, line: { Intercept: 2, Slope: 1.5 } };
  const [params, setParams] = useState<Record<string, number>>(defaults.fpl);
  const [from, setFrom] = useState(1e-9), [to, setTo] = useState(1e-5), [npts, setNpts] = useState(9), [logSp, setLogSp] = useState(true);
  const [reps, setReps] = useState(3), [noise, setNoise] = useState(5), [noiseKind, setNoiseKind] = useState<'absolute' | 'relative'>('absolute');
  // Monte Carlo
  const [test, setTest] = useState('t'), [nsim, setNsim] = useState(1000), [alpha, setAlpha] = useState(0.05);
  const [mc, setMc] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isLogX = ['fpl', 'tpl', 'fpl_norm', 'fivepl', 'biphasic', 'inh_fpl', 'inh_tpl', 'inh_norm', 'comp_two_site', 'ec_anything', 'bell_shaped', 'comp_one_site_ki'].includes(model);
  const seedArg = seed.trim() ? Number(seed) : undefined;

  // the result of a simulation belongs to the settings it was run with
  useEffect(() => { setMc(null); }, [groups, dist, test, nsim, alpha, seed]);
  // the choice of test follows the number of groups
  useEffect(() => { if ((groups.length === 2) !== ['t', 'welch', 'mw'].includes(test)) setTest(groups.length === 2 ? 't' : 'anova'); }, [groups.length, test]);

  const pickModel = (v: string) => {
    setModel(v);
    const q = EQUATIONS.find((e) => e.v === v);
    setParams(defaults[v] ?? Object.fromEntries((q?.params ?? []).map((p) => [p, q?.constants?.[p] ?? 1])));
    const lx = ['fpl', 'tpl', 'fpl_norm', 'fivepl', 'biphasic', 'inh_fpl', 'inh_tpl', 'inh_norm', 'comp_two_site', 'ec_anything', 'bell_shaped', 'comp_one_site_ki'].includes(v);
    if (lx) { setFrom(1e-9); setTo(1e-5); setLogSp(true); } else { setFrom(0); setTo(10); setLogSp(false); }
  };

  const run = async () => {
    setErr(null); setBusy(true);
    try {
      if (kind === 'groups') {
        const r = await rCall<{ groups: { name: string; values: number[] }[] }>('simulate_column', { groups, dist, seed: seedArg });
        onCreate('Simulated groups', { kind: 'column', groups: r.groups.map((g) => g.name), values: r.groups.map((g) => [].concat(g.values as never)) });
        onClose();
      } else if (kind === 'curve') {
        const r = await rCall<{ x: number[]; sets: { name: string; values: number[][] }[] }>('simulate_xy', { model, from, to, n: npts, logSpacing: logSp, xLog: isLogX, reps, noise, noiseKind, seed: seedArg, sets: [{ name: 'Simulated', params }] });
        const x: number[] = [].concat(r.x as never);
        onCreate(`Simulated ${eq?.label.split(' (')[0] ?? 'curve'}`, { kind: 'xy', xName: 'X', x, series: r.sets.map((s) => s.name), reps, values: x.map((_, i) => r.sets.map((s) => [].concat((s.values as never[])[i] as never))) });
        onClose();
      } else {
        setMc(await rCall('monte_carlo', { groups, dist, test, nsim, alpha, seed: seedArg }));
      }
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const groupTable = (
    <table className="fo-params">
      <thead><tr><th>Group</th><th>Mean</th><th>{dist === 'poisson' ? '' : 'SD'}</th><th>N</th><th></th></tr></thead>
      <tbody>
        {groups.map((g, i) => (
          <tr key={i}>
            <td><input value={g.name} onChange={(e) => setGroups(groups.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} style={{ width: 110 }} /></td>
            <td><NumInput className="fo-num" value={g.mean} onChange={(e) => setGroups(groups.map((x, j) => (j === i ? { ...x, mean: Number(e.target.value) } : x)))} /></td>
            <td>{dist !== 'poisson' && <NumInput className="fo-num" value={g.sd} onChange={(e) => setGroups(groups.map((x, j) => (j === i ? { ...x, sd: Number(e.target.value) } : x)))} />}</td>
            <td><NumInput className="fo-num" min={1} value={g.n} onChange={(e) => setGroups(groups.map((x, j) => (j === i ? { ...x, n: Math.max(1, Math.round(Number(e.target.value))) } : x)))} /></td>
            <td>{groups.length > 2 && <button className="link" onClick={() => setGroups(groups.filter((_, j) => j !== i))}>✕</button>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640 }}>
        <h3>Simulate data</h3>
        <div className="seg" style={{ marginBottom: 10 }}>
          <button className={kind === 'groups' ? 'on' : ''} onClick={() => setKind('groups')}>Groups</button>
          <button className={kind === 'curve' ? 'on' : ''} onClick={() => setKind('curve')}>A curve</button>
          <button className={kind === 'power' ? 'on' : ''} onClick={() => setKind('power')}>Monte Carlo power</button>
        </div>
        {(kind === 'groups' || kind === 'power') && (<>
          {groupTable}
          <div className="fo-row" style={{ marginTop: 6 }}>
            <button className="link" onClick={() => setGroups([...groups, { name: `Group ${groups.length + 1}`, mean: groups[groups.length - 1].mean, sd: groups[groups.length - 1].sd, n: groups[groups.length - 1].n }])}>+ group</button>
            <label>Distribution <select value={dist} onChange={(e) => setDist(e.target.value as typeof dist)}><option value="normal">Normal</option><option value="lognormal">Lognormal (same mean and SD)</option><option value="poisson">Poisson counts</option></select></label>
          </div>
        </>)}
        {kind === 'curve' && (<>
          <div className="fo-row"><span className="fo-q">Equation</span><EquationSelect value={model} onChange={pickModel} /></div>
          <div className="fo-row"><span className="fo-q">Parameters</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(eq?.params ?? []).map((p) => <label key={p} className="small"><span className="mono">{p}</span> <NumInput className="fo-num" value={params[p] ?? 1} onChange={(e) => setParams({ ...params, [p]: Number(e.target.value) })} /></label>)}
            </div>
          </div>
          <div className="fo-row"><span className="fo-q">X values</span>
            <label>from <NumInput className="fo-num" value={from} onChange={(e) => setFrom(Number(e.target.value))} /></label>
            <label>to <NumInput className="fo-num" value={to} onChange={(e) => setTo(Number(e.target.value))} /></label>
            <label><NumInput aria-label="Number of points" className="fo-num" min={2} value={npts} onChange={(e) => setNpts(Math.max(2, Math.round(Number(e.target.value))))} style={{ width: 56 }} /> points</label>
            <label className="check"><input type="checkbox" checked={logSp} onChange={(e) => setLogSp(e.target.checked)} /> evenly spaced on a log scale</label>
          </div>
          {isLogX && <p className="muted small">This equation uses log(X): the curve is computed at log10 of these X values, as when you fit it with “fit against log(X)”.</p>}
          <div className="fo-row"><span className="fo-q">Noise</span>
            <label><NumInput aria-label="Noise" className="fo-num" value={noise} onChange={(e) => setNoise(Number(e.target.value))} /> </label>
            <select value={noiseKind} onChange={(e) => setNoiseKind(e.target.value as typeof noiseKind)}><option value="absolute">SD (in Y units)</option><option value="relative">% of Y</option></select>
            <label><NumInput className="fo-num" min={1} value={reps} onChange={(e) => setReps(Math.max(1, Math.round(Number(e.target.value))))} style={{ width: 56 }} /> replicates</label>
          </div>
        </>)}
        {kind === 'power' && (<>
          <div className="fo-row" style={{ marginTop: 6 }}>
            <label>Test <select value={test} onChange={(e) => setTest(e.target.value)}>
              {groups.length === 2 ? <><option value="t">Unpaired t test</option><option value="welch">Welch's t test</option><option value="mw">Mann-Whitney test</option></> : <><option value="anova">One-way ANOVA</option><option value="kw">Kruskal-Wallis test</option></>}
            </select></label>
            <label><NumInput className="fo-num" min={100} max={20000} step={100} value={nsim} onChange={(e) => setNsim(Number(e.target.value))} /> simulations</label>
            <label>α <NumInput className="fo-num" step={0.01} value={alpha} onChange={(e) => setAlpha(Number(e.target.value))} style={{ width: 60 }} /></label>
            <Tip line="Power = how often the test finds the effect">Tessera simulates the experiment many times with these means, SDs and sample sizes, runs the test each time and counts how often P is below α. Change N until the power is high enough (often 80%).</Tip>
          </div>
          {mc && (
            <div className="mc-result">
              <p className="plain">Power: <b>{fmtPct(mc.power)}</b> <span className="muted small">(95% CI {fmtPct(mc.power_ci[0])} to {fmtPct(mc.power_ci[1])}; {mc.nsim} simulations)</span>. Median P = {Number(mc.p_median).toPrecision(2)}.</p>
              <svg width={300} height={70} className="resid-svg">
                {(() => { const h: number[] = [].concat(mc.p_hist); const mx = Math.max(...h, 1); return h.map((c, i) => <rect key={i} x={4 + i * 14.6} width={12} y={66 - (60 * c) / mx} height={(60 * c) / mx} fill={i * 0.05 < mc.alpha ? '#d9472b' : '#9aa7b8'} />); })()}
              </svg>
              <p className="muted small">Distribution of P values (0 to 1); red bars are below α.</p>
            </div>
          )}
        </>)}
        <div className="fo-row" style={{ marginTop: 8 }}><label className="small muted">Random seed <input value={seed} placeholder="random" onChange={(e) => setSeed(e.target.value)} style={{ width: 80 }} /></label><span className="muted small">Use the same seed to get the same numbers again.</span></div>
        {err && <div className="error-box">{err}</div>}
        <div className="wbtns">
          <button onClick={onClose}>{kind === 'power' && mc ? 'Close' : 'Cancel'}</button>
          <button className="primary" disabled={busy} onClick={run}>{busy ? 'Working…' : kind === 'power' ? 'Run simulations' : 'Create table'}</button>
        </div>
      </div>
    </div>
  );
}
