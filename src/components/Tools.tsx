// Tools that work across the project: power and sample size, correction across analyses,
// a methods paragraph, and an R console that runs the user's own code on the current table.
import { useMemo, useState } from 'react';
import type { Project, Sheet, TableData } from '../types';
import { rCall } from '../engine';
import { allSlots, slotSheet } from '../model/slots';
import { effectiveData } from '../model/extract';
import Tip from './Tip';

const f = (x: number | null | undefined, d = 3) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : Number(x.toPrecision(d)).toString());
const P = (p: number | null | undefined) => (p === null || p === undefined ? '—' : p < 0.0001 ? '< 0.0001' : p.toFixed(4));
const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x as T]);

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className={`modal ${wide ? 'wide-modal' : 'small-modal'} tool-modal`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>{title}</h3><button className="x" onClick={onClose} title="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ power and sample size

type Design = 'two_sample' | 'paired' | 'one_sample' | 'anova' | 'proportions';

export function PowerDialog({ onClose }: { onClose: () => void }) {
  const [design, setDesign] = useState<Design>('two_sample');
  const [solve, setSolve] = useState<'n' | 'power' | 'd'>('n');
  const [d, setD] = useState(0.8);
  const [n, setN] = useState(10);
  const [power, setPower] = useState(0.8);
  const [alpha, setAlpha] = useState(0.05);
  const [groups, setGroups] = useState(3);
  const [p1, setP1] = useState(0.6);
  const [p2, setP2] = useState(0.3);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setErr(null);
    try {
      const r = await rCall('power', { design, solve: design === 'proportions' && solve === 'd' ? 'n' : solve, d, n, power, alpha, groups, p1, p2 });
      setRes(r);
    } catch (e) { setErr((e as Error).message); setRes(null); }
  };
  const esName = design === 'anova' ? "Cohen's f" : design === 'paired' ? "Cohen's d (of the differences)" : "Cohen's d";
  const curve = arr<{ n: number; power: number }>(res?.curve);
  const W = 360, H = 150, maxN = Math.max(1, ...curve.map((c) => c.n));
  return (
    <Modal title="Power and sample size" onClose={onClose}>
      <div className="tool-form">
        <label>Design
          <select value={design} onChange={(e) => { setDesign(e.target.value as Design); setRes(null); }}>
            <option value="two_sample">Two groups (unpaired t test)</option>
            <option value="paired">Before and after (paired t test)</option>
            <option value="one_sample">One group against a value (one sample t test)</option>
            <option value="anova">Several groups (one-way ANOVA)</option>
            <option value="proportions">Two proportions (e.g. % responders)</option>
          </select>
        </label>
        <label>Work out
          <select value={solve} onChange={(e) => setSolve(e.target.value as 'n')}>
            <option value="n">how many animals / samples I need</option>
            <option value="power">the power I have</option>
            {design !== 'proportions' && <option value="d">the smallest effect I can detect</option>}
          </select>
        </label>
        {design === 'anova' && <label>Number of groups<input type="number" min={2} max={20} value={groups} onChange={(e) => setGroups(Number(e.target.value))} /></label>}
        {design === 'proportions' ? (
          <>
            <label>Proportion in group 1<input type="number" step={0.05} min={0} max={1} value={p1} onChange={(e) => setP1(Number(e.target.value))} /></label>
            <label>Proportion in group 2<input type="number" step={0.05} min={0} max={1} value={p2} onChange={(e) => setP2(Number(e.target.value))} /></label>
          </>
        ) : solve !== 'd' && (
          <label>{esName}<input type="number" step={0.1} min={0.01} value={d} onChange={(e) => setD(Number(e.target.value))} />
            <span className="muted small">{design === 'anova' ? 'small 0.1, medium 0.25, large 0.4' : 'small 0.2, medium 0.5, large 0.8'} — or the difference divided by the SD you expect</span></label>
        )}
        {solve !== 'n' && <label>N {design === 'two_sample' || design === 'anova' || design === 'proportions' ? 'per group' : design === 'paired' ? '(pairs)' : ''}<input type="number" min={2} value={n} onChange={(e) => setN(Number(e.target.value))} /></label>}
        {solve !== 'power' && <label>Power<input type="number" step={0.05} min={0.1} max={0.99} value={power} onChange={(e) => setPower(Number(e.target.value))} /></label>}
        <label>α (significance level)<input type="number" step={0.01} min={0.001} max={0.5} value={alpha} onChange={(e) => setAlpha(Number(e.target.value))} /></label>
        <div className="tool-actions"><button className="primary" onClick={run}>Calculate</button></div>
      </div>
      {err && <p className="error">{err}</p>}
      {res && (
        <div className="tool-result">
          <p className="plain big">
            {solve === 'n' && <>You need <b>{Math.ceil(res.n)}</b> {res.n_label} ({f(res.n, 4)} before rounding up).</>}
            {solve === 'power' && <>With {n} {res.n_label} the power is <b>{Math.round(res.power * 100)}%</b>.</>}
            {solve === 'd' && <>With {n} {res.n_label} you can detect {esName} ≥ <b>{f(res.d)}</b>.</>}
          </p>
          <p className="muted small">Two-sided, α = {alpha}. {design === 'proportions' ? `p₁ = ${res.p1}, p₂ = ${res.p2}.` : `${esName} = ${f(res.d)}.`} Power = {Math.round(res.power * 100)}%.</p>
          {curve.length > 1 && (
            <svg width={W} height={H + 24} className="power-curve">
              <line x1={30} y1={H} x2={W - 6} y2={H} stroke="currentColor" opacity={0.4} />
              <line x1={30} y1={6} x2={30} y2={H} stroke="currentColor" opacity={0.4} />
              {[0, 0.5, 0.8, 1].map((t) => <g key={t}><line x1={30} x2={W - 6} y1={H - t * (H - 6)} y2={H - t * (H - 6)} stroke="currentColor" opacity={t === 0.8 ? 0.35 : 0.08} strokeDasharray={t === 0.8 ? '3 3' : undefined} /><text x={26} y={H - t * (H - 6) + 3} fontSize={9} textAnchor="end" fill="currentColor">{t}</text></g>)}
              <polyline fill="none" stroke="var(--accent)" strokeWidth={2} points={curve.map((c) => `${30 + (c.n / maxN) * (W - 36)},${H - c.power * (H - 6)}`).join(' ')} />
              <text x={(W + 30) / 2} y={H + 18} fontSize={10} textAnchor="middle" fill="currentColor">N {res.n_label}</text>
              {[Math.round(maxN / 2), maxN].map((t) => <text key={t} x={30 + (t / maxN) * (W - 36)} y={H + 10} fontSize={9} textAnchor="middle" fill="currentColor">{t}</text>)}
            </svg>
          )}
          <details><summary>R code</summary><pre className="rcode">{res.rcode}</pre></details>
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------ correction across analyses

export interface PEntry { key: string; label: string; p: number }

/** The main P value(s) of every analysis in the project, labelled by experiment and test. */
export function projectPs(project: Project): PEntry[] {
  const out: PEntry[] = [];
  project.sheets.forEach((s) => allSlots(s).forEach((slot) => {
    const r: any = slot.result;
    if (!r) return;
    const base = `${s.name} — ${r.test_label ?? slot.analysis?.test ?? 'analysis'}`;
    const push = (k: string, label: string, p: unknown) => { if (typeof p === 'number' && Number.isFinite(p)) out.push({ key: `${s.id}:${slot.id}:${k}`, label, p }); };
    if (r.summary?.p !== undefined) push('main', base, r.summary.p);
    else if (Array.isArray(r.rows) && r.rows.some((x: any) => typeof x?.p === 'number')) r.rows.forEach((x: any, i: number) => push(`row${i}`, `${base}: ${x.name ?? x.row ?? i + 1}`, x.p));
    else if (Array.isArray(r.anova_table)) r.anova_table.forEach((t: any, i: number) => t.term !== 'residual' && push(`t${i}`, `${base}: ${t.term}`, t.p));
    else if (Array.isArray(r.terms)) r.terms.forEach((t: any, i: number) => push(`t${i}`, `${base}: ${t.term}`, t.p));
    else if (typeof r.p === 'number') push('main', base, r.p);
  }));
  return out;
}

export function adjustP(p: number[], method: string): number[] {
  const m = p.length;
  const idx = p.map((_, i) => i);
  const out = new Array(m).fill(1);
  if (method === 'bonferroni') return p.map((x) => Math.min(1, x * m));
  if (method === 'holm') {
    idx.sort((a, b) => p[a] - p[b]);
    let run = 0;
    idx.forEach((i, k) => { run = Math.max(run, Math.min(1, (m - k) * p[i])); out[i] = run; });
    return out;
  }
  if (method === 'BH' || method === 'hochberg') {
    idx.sort((a, b) => p[b] - p[a]);
    let run = 1;
    idx.forEach((i, k) => { const rank = m - k; run = Math.min(run, method === 'BH' ? (m / rank) * p[i] : (m - rank + 1) * p[i]); out[i] = Math.min(1, run); });
    return out;
  }
  return p;
}

export function AdjustDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const all = useMemo(() => projectPs(project), [project]);
  const [on, setOn] = useState<Set<string>>(() => new Set(all.map((e) => e.key)));
  const [method, setMethod] = useState('holm');
  const chosen = all.filter((e) => on.has(e.key));
  const adj = adjustP(chosen.map((e) => e.p), method);
  const adjOf = new Map(chosen.map((e, i) => [e.key, adj[i]]));
  return (
    <Modal title="Correct for multiple analyses" onClose={onClose} wide>
      <Tip line="Tick the analyses in one family">When you report several separate analyses as one family of tests, correct their P values together. Tick the analyses that belong to the family.</Tip>
      <label className="inline">Method
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="holm">Holm–Bonferroni (controls the chance of any false positive)</option>
          <option value="bonferroni">Bonferroni (simplest, most conservative)</option>
          <option value="hochberg">Hochberg</option>
          <option value="BH">Benjamini–Hochberg (controls the false discovery rate)</option>
        </select>
      </label>
      {all.length === 0 ? <p>No analyses with P values yet. Run some analyses first.</p> : (
        <table className="results compact adjust-table">
          <thead><tr><th></th><th>Analysis</th><th>P</th><th>Adjusted P</th><th></th></tr></thead>
          <tbody>{all.map((e) => { const a = adjOf.get(e.key); return (
            <tr key={e.key} className={on.has(e.key) ? '' : 'muted'}>
              <td><input type="checkbox" checked={on.has(e.key)} onChange={() => setOn((s) => { const n = new Set(s); n.has(e.key) ? n.delete(e.key) : n.add(e.key); return n; })} /></td>
              <td>{e.label}</td><td>{P(e.p)}</td><td><b>{a === undefined ? '' : P(a)}</b></td><td className={a !== undefined && a < 0.05 ? 'sig' : 'ns'}>{a === undefined ? '' : a < 0.05 ? 'significant' : 'ns'}</td>
            </tr>); })}</tbody>
        </table>
      )}
      <div className="tool-actions"><button onClick={() => navigator.clipboard?.writeText(chosen.map((e, i) => `${e.label}\t${e.p}\t${adj[i]}`).join('\n'))}>Copy table</button></div>
    </Modal>
  );
}

// ------------------------------------------------------------ methods paragraph

const errName: Record<string, string> = { sd: 'mean ± SD', sem: 'mean ± SEM', ci95: 'mean with 95% confidence interval', range: 'median with range', iqr: 'median with interquartile range' };

export function methodsText(project: Project, rVersion?: string): string {
  const tests = new Map<string, string[]>();
  const posthocs = new Set<string>();
  const errs = new Set<string>();
  let effects = false;
  project.sheets.forEach((s) => {
    if (s.graph.errorBar && s.graph.errorBar !== 'none') errs.add(errName[s.graph.errorBar] ?? s.graph.errorBar);
    allSlots(s).forEach((slot) => {
      const r: any = slotSheet(s, slot.id).result;
      if (!r?.test_label) return;
      const label = String(r.test_label).replace(/\s*\(.*?\)\s*$/, (m) => (/(Pearson|Spearman|REML|Welch)/.test(m) ? m : ''));
      tests.set(label, [...(tests.get(label) ?? []), s.name]);
      if (r.posthoc_label) posthocs.add(String(r.posthoc_label));
      if (r.effects) effects = true;
    });
  });
  if (!tests.size) return 'Run an analysis first — the paragraph is written from the analyses in this project.';
  const lines: string[] = [];
  lines.push(`Statistical analyses were performed in Tessera (version 0.8) using R${rVersion ? ` (${rVersion.replace(/^R version /, 'version ').replace(/\s*\(.*\)$/, '')})` : ''}.`);
  const list = [...tests.entries()].map(([t, names]) => `${t.charAt(0).toLowerCase() + t.slice(1)} (${[...new Set(names)].join(', ')})`);
  lines.push(`Data were analysed with ${list.length > 1 ? list.slice(0, -1).join('; ') + '; and ' + list[list.length - 1] : list[0]}.`);
  if (posthocs.size) lines.push(`Where the overall test was significant, groups were compared with ${[...posthocs].join(' or ')} to correct for multiple comparisons.`);
  if ([...tests.keys()].some((t) => /mixed model/i.test(t))) lines.push('Mixed models were fitted with lme4, with P values for fixed effects from Satterthwaite’s approximation (lmerTest) and pairwise comparisons from estimated marginal means (emmeans).');
  if (effects) lines.push('Effect sizes are reported as Cohen’s d (t tests), rank-biserial r (rank tests) or η² (ANOVA).');
  if (errs.size) lines.push(`Data are shown as ${[...errs].join(' or ')}.`);
  lines.push('All tests were two-sided and P < 0.05 was considered significant.');
  return lines.join(' ');
}

export function MethodsDialog({ project, rVersion, onClose }: { project: Project; rVersion?: string; onClose: () => void }) {
  const [text, setText] = useState(() => methodsText(project, rVersion));
  return (
    <Modal title="Methods paragraph" onClose={onClose} wide>
      <p className="muted small">Written from the analyses in this project. Edit it here, then copy it into your manuscript.</p>
      <textarea className="methods-text" value={text} onChange={(e) => setText(e.target.value)} rows={9} />
      <div className="tool-actions">
        <button onClick={() => setText(methodsText(project, rVersion))}>Write again</button>
        <button className="primary" onClick={() => navigator.clipboard?.writeText(text)}>Copy</button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ R console

interface RCol { name: string; values: (number | string | null)[]; text?: boolean }

/** The current table as columns for R (`d`), plus long format (`long`: group, value, row) where that makes sense. */
export function tableForR(data: TableData): { columns: RCol[]; long?: { group: string[]; value: (number | null)[]; row?: string[] } } {
  switch (data.kind) {
    case 'column': {
      if (data.summary) return { columns: [{ name: 'group', values: data.groups, text: true }, { name: 'mean', values: data.values.map((v) => v[0] ?? null) }, { name: data.summary.error, values: data.summary.err }, { name: 'n', values: data.summary.n }] };
      const long = { group: [] as string[], value: [] as (number | null)[], row: [] as string[] };
      data.groups.forEach((g, i) => (data.values[i] ?? []).forEach((v, r) => { if (v !== null) { long.group.push(g); long.value.push(v); long.row.push(String(r + 1)); } }));
      return { columns: data.groups.map((g, i) => ({ name: g, values: data.values[i] ?? [] })), long };
    }
    case 'grouped': {
      const long = { group: [] as string[], value: [] as (number | null)[], row: [] as string[] };
      const columns: RCol[] = [];
      data.cols.forEach((c, ci) => { for (let k = 0; k < data.reps; k++) columns.push({ name: data.reps > 1 ? `${c}_${k + 1}` : c, values: data.rows.map((_, r) => data.values[r]?.[ci]?.[k] ?? null) }); });
      data.rows.forEach((rw, r) => data.cols.forEach((c, ci) => (data.values[r]?.[ci] ?? []).forEach((v) => { if (v !== null) { long.group.push(c); long.value.push(v); long.row.push(rw); } })));
      return { columns: [{ name: 'row', values: data.rows, text: true }, ...columns], long };
    }
    case 'xy': {
      const columns: RCol[] = [{ name: data.xName || 'x', values: data.x }];
      data.series.forEach((sname, si) => { for (let k = 0; k < data.reps; k++) columns.push({ name: data.reps > 1 ? `${sname}_${k + 1}` : sname, values: data.values.map((row) => row[si]?.[k] ?? null) }); });
      return { columns };
    }
    case 'multivar':
      return { columns: [...(data.labels ?? []).map((l) => ({ name: l.name, values: l.values, text: true })), ...data.vars.map((v, i) => ({ name: v, values: data.values[i] ?? [] }))] };
    case 'survival':
      return { columns: [{ name: data.timeName || 'time', values: data.time }, ...data.groups.map((g, gi) => ({ name: g, values: data.values.map((r) => r[gi] ?? null) }))] };
    case 'contingency':
      return { columns: [{ name: 'row', values: data.rows, text: true }, ...data.cols.map((c, ci) => ({ name: c, values: data.counts.map((r) => r[ci] ?? null) }))] };
    case 'parts':
      return { columns: [{ name: 'category', values: data.categories, text: true }, { name: 'value', values: data.values }] };
    case 'nested': {
      const long = { group: [] as string[], value: [] as (number | null)[], row: [] as string[] };
      data.groups.forEach((g, gi) => data.units[gi].forEach((u, ui) => (data.values[gi]?.[ui] ?? []).forEach((v) => { if (v !== null) { long.group.push(g); long.value.push(v); long.row.push(u); } })));
      return { columns: [{ name: 'group', values: long.group, text: true }, { name: 'unit', values: long.row, text: true }, { name: 'value', values: long.value }], long };
    }
  }
}

const EXAMPLES: { label: string; code: string }[] = [
  { label: 'Look at the table', code: 'str(d)\nsummary(d)' },
  { label: 'Linear model', code: 'fit <- lm(value ~ group, data = long)\nsummary(fit)\nanova(fit)' },
  { label: 'Mixed model', code: 'library(lmerTest)\n# long has columns group, value and row\nfit <- lmer(value ~ group + (1 | row), data = long)\nanova(fit)' },
  { label: 'Base R plot', code: 'boxplot(value ~ group, data = long, col = "lightblue")\nstripchart(value ~ group, data = long, vertical = TRUE, add = TRUE, pch = 19)' }
];

export function RConsole({ sheet, onClose }: { sheet: Sheet; onClose: () => void }) {
  const key = `tessera.rcode.${sheet.id}`;
  const [code, setCode] = useState(() => { try { return localStorage.getItem(key) ?? EXAMPLES[0].code; } catch { return EXAMPLES[0].code; } });
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ output: string; error: string | null; image: string | null } | null>(null);
  const run = async () => {
    setBusy(true);
    try { localStorage.setItem(key, code); } catch { /* storage may be unavailable */ }
    try {
      const t = tableForR(effectiveData(sheet));
      const r: any = await rCall('run_r', { code, ...t });
      setOut({ output: r.output ?? '', error: r.error ?? null, image: r.image ?? null });
    } catch (e) { setOut({ output: '', error: (e as Error).message, image: null }); }
    setBusy(false);
  };
  return (
    <div className="rconsole glass">
      <div className="rc-head">
        <b>R console</b><span className="muted small">“{sheet.name}” is in <code>d</code>{sheet.data.kind === 'column' || sheet.data.kind === 'grouped' || sheet.data.kind === 'nested' ? <> and in long format in <code>long</code></> : null}</span>
        <select value="" onChange={(e) => { const ex = EXAMPLES.find((x) => x.label === e.target.value); if (ex) setCode(ex.code); }}>
          <option value="">Examples…</option>{EXAMPLES.map((x) => <option key={x.label}>{x.label}</option>)}
        </select>
        <button className="x" onClick={onClose} title="Close">×</button>
      </div>
      <textarea className="rc-code" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); run(); } }} />
      <div className="rc-bar"><button className="primary" disabled={busy} onClick={run}>{busy ? 'Running…' : 'Run'}</button><span className="muted small">⌘↩ runs the code. Plots appear below.</span></div>
      {out && (
        <div className="rc-out">
          {out.output && <pre>{out.output}</pre>}
          {out.error && <pre className="error">Error: {out.error}</pre>}
          {out.image && <img alt="R plot" src={`data:image/png;base64,${out.image}`} />}
        </div>
      )}
    </div>
  );
}
