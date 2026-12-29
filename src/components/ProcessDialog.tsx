// Data processing dialogs: Transform, Normalize and Identify outliers.
import { useState } from 'react';
import type { Sheet, TableData } from '../types';
import { compileFormula, curveOp, formulaTransform, normalize, normalizeLabel, removeBaseline, transform, transformLabel, transformX, transpose, type BaselineKind, type CurveOp, type NormalizeKind, type TransformKind } from '../model/process';
import { seriesNames } from '../model/extract';
import { rCall } from '../engine';
import { cellKey, effectiveData } from '../model/extract';
import Tip from './Tip';
import NumInput from './NumInput';

export type ProcessKind = 'transform' | 'normalize' | 'outliers' | 'baseline' | 'curve' | 'transpose';

interface Props {
  kind: ProcessKind;
  sheet: Sheet;
  onCreate: (name: string, data: TableData) => void;
  onExclude: (keys: string[]) => void;
  onClose: () => void;
}

interface OutlierGroup { name: string; n: number; outliers: number[]; values: number[] }

export default function ProcessDialog({ kind, sheet, onCreate, onExclude, onClose }: Props) {
  const [t, setT] = useState<TransformKind | 'formula'>('log10');
  const [formula, setFormula] = useState('Y = Y * 100 / K');
  const [tx, setTx] = useState<'none' | 'log10' | 'ln' | 'times' | 'reciprocal'>('none');
  const [kx, setKx] = useState(1);
  const [bk, setBk] = useState<BaselineKind>('first');
  const [bhow, setBhow] = useState<'subtract' | 'ratio' | 'percent'>('subtract');
  const [bcol, setBcol] = useState(0);
  const [cop, setCop] = useState<CurveOp>('smooth');
  const names = seriesNames(sheet.data);
  const isXY = sheet.data.kind === 'xy';
  // the new table holds plain values: a calculated column would otherwise be calculated again, from the changed values
  const make = (name: string, f: () => TableData) => { try { const d = { ...f() } as TableData & { formulas?: unknown }; delete d.formulas; onCreate(name, d); onClose(); } catch (e) { setErr((e as Error).message); } };
  let formulaErr: string | null = null;
  if (t === 'formula') { try { compileFormula(formula); } catch (e) { formulaErr = (e as Error).message; } }
  const [k, setK] = useState(1);
  const [nk, setNk] = useState<NormalizeKind>('minmax');
  const [method, setMethod] = useState<'rout' | 'grubbs'>('rout');
  const [level, setLevel] = useState(1);
  const [found, setFound] = useState<OutlierGroup[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const isSummary = sheet.data.kind === 'column' && !!sheet.data.summary;
  const supported = !isSummary && ['column', 'grouped', 'xy', 'nested', 'multivar', 'parts'].includes(sheet.data.kind);

  const runOutliers = async () => {
    setErr(null);
    const d = effectiveData(sheet);
    if (d.kind !== 'column') { setErr('Outlier identification currently works on Groups tables.'); return; }
    try {
      const r = await rCall<{ groups: OutlierGroup[] }>('outliers', { method, level, groups: d.groups.map((name, i) => ({ name, values: d.values[i] ?? [] })) });
      setFound(r.groups.map((g) => ({ ...g, outliers: [].concat(g.outliers as never), values: [].concat(g.values as never) })));
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal small-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{({ transform: 'Transform', normalize: 'Normalize', outliers: 'Identify outliers', baseline: 'Remove baseline', curve: 'Smooth, differentiate or integrate', transpose: 'Transpose' } as Record<ProcessKind, string>)[kind]} — {sheet.name}</h3>
        {!supported && <p className="error-box">{isSummary ? 'This table holds means with their errors. Processing needs the single values.' : 'This table type cannot be processed.'}</p>}
        {kind === 'transform' && (
          <>
            {(Object.keys(transformLabel) as TransformKind[]).map((x) => (
              <label key={x} className="radio"><input type="radio" checked={t === x} onChange={() => setT(x)} /> {transformLabel[x]}</label>
            ))}
            <label className="radio"><input type="radio" checked={t === 'formula'} onChange={() => setT('formula')} /> Your own formula</label>
            {t === 'formula' && (<>
              <input className="mono" style={{ width: '100%' }} value={formula} onChange={(e) => setFormula(e.target.value)} />
              <p className={formulaErr ? 'warn small' : 'muted small'}>{formulaErr ?? `Use Y, ${isXY ? 'X (the X value)' : 'X (the row number)'}, K, numbers, + − × ÷ ^ and log, ln, exp, sqrt, abs, sin, min, max.`}</p>
            </>)}
            {(t === 'times' || t === 'plus' || t === 'formula') && <label className="radio">K = <NumInput value={k} onChange={(e) => setK(Number(e.target.value))} /></label>}
            {isXY && (
              <label className="radio">X values: <select value={tx} onChange={(e) => setTx(e.target.value as typeof tx)}>
                <option value="none">leave unchanged</option><option value="log10">X = log10(X)</option><option value="ln">X = ln(X)</option><option value="reciprocal">X = 1/X</option><option value="times">X = X × K</option>
              </select>{tx === 'times' && <> K = <NumInput value={kx} onChange={(e) => setKx(Number(e.target.value))} style={{ width: 70 }} /></>}</label>
            )}
            <Tip line="Makes a new table">The transformed values go into a new table; this one stays as it is.</Tip>
          </>
        )}
        {kind === 'normalize' && (
          <>
            {(Object.keys(normalizeLabel) as NormalizeKind[]).map((x) => (
              <label key={x} className="radio"><input type="radio" checked={nk === x} onChange={() => setNk(x)} /> {normalizeLabel[x]}</label>
            ))}
            <p className="muted small">Each data set (column, or Y data set in an Along an axis table) is normalized separately.</p>
          </>
        )}
        {kind === 'baseline' && (
          <>
            <label className="radio"><input type="radio" checked={bk === 'first'} onChange={() => setBk('first')} /> Baseline = the first value of each data set</label>
            <label className="radio"><input type="radio" checked={bk === 'firstK'} onChange={() => setBk('firstK')} /> Baseline = the mean of the first <NumInput min={1} value={k} onChange={(e) => setK(Number(e.target.value))} style={{ width: 56 }} /> rows</label>
            {names.length > 1 && <label className="radio"><input type="radio" checked={bk === 'column'} onChange={() => setBk('column')} /> Baseline = the data set <select value={bcol} onChange={(e) => setBcol(Number(e.target.value))}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select>, row by row</label>}
            <label className="radio">Result: <select value={bhow} onChange={(e) => setBhow(e.target.value as typeof bhow)}><option value="subtract">value − baseline</option><option value="ratio">value ÷ baseline</option><option value="percent">% of baseline</option></select></label>
          </>
        )}
        {kind === 'curve' && (
          <>
            {!isXY && <p className="error-box">This works on tables with X values (Along an axis).</p>}
            <label className="radio"><input type="radio" checked={cop === 'smooth'} onChange={() => setCop('smooth')} /> Smooth: average each point with <NumInput min={1} max={20} value={Math.max(1, Math.round(k))} onChange={(e) => setK(Number(e.target.value))} style={{ width: 52 }} /> neighbours on each side</label>
            <label className="radio"><input type="radio" checked={cop === 'derivative'} onChange={() => setCop('derivative')} /> Derivative (slope between neighbouring points)</label>
            <label className="radio"><input type="radio" checked={cop === 'integral'} onChange={() => setCop('integral')} /> Integral (cumulative area under the curve)</label>
            <p className="muted small">Uses the mean of the replicates at each X.</p>
          </>
        )}
        {kind === 'transpose' && <p className="small">{sheet.data.kind === 'grouped' ? 'Rows become data sets and data sets become rows (the two factors swap).' : 'Each row becomes a column, and each column a row.'}</p>}
        {kind === 'outliers' && (
          <>
            <label className="radio"><input type="radio" checked={method === 'rout'} onChange={() => { setMethod('rout'); setLevel(1); setFound(null); }} /> ROUT method (robust fit, false discovery rate Q)</label>
            <label className="radio"><input type="radio" checked={method === 'grubbs'} onChange={() => { setMethod('grubbs'); setLevel(5); setFound(null); }} /> Grubbs' method (iterative, alpha)</label>
            <label className="radio">{method === 'rout' ? 'Q (%)' : 'Alpha (%)'} <NumInput min={0.1} max={10} step={0.1} value={level} onChange={(e) => { setLevel(Number(e.target.value)); setFound(null); }} /></label>
            <button disabled={!supported} onClick={runOutliers}>Find outliers</button>
            {found && (
              <table className="results compact">
                <thead><tr><th>Column</th><th>N</th><th>Outliers</th></tr></thead>
                <tbody>{found.map((g) => <tr key={g.name}><td>{g.name}</td><td>{g.n}</td><td>{g.values.length ? g.values.join(', ') : 'none'}</td></tr>)}</tbody>
              </table>
            )}
          </>
        )}
        {err && <div className="error-box">{err}</div>}
        <div className="wbtns">
          <button onClick={onClose}>Cancel</button>
          {kind === 'transform' && supported && <button className="primary" disabled={!!formulaErr} onClick={() => make(`Transform of ${sheet.name}`, () => transformX(t === 'formula' ? formulaTransform(effectiveData(sheet), formula, k) : transform(effectiveData(sheet), t, k), tx, kx))}>Create table</button>}
          {kind === 'baseline' && supported && <button className="primary" onClick={() => make(`${sheet.name} minus baseline`, () => removeBaseline(effectiveData(sheet), bk, bhow, k, bcol))}>Create table</button>}
          {kind === 'curve' && supported && isXY && <button className="primary" onClick={() => make(`${cop === 'smooth' ? 'Smoothed' : cop === 'derivative' ? 'Derivative of' : 'Integral of'} ${sheet.name}`, () => curveOp(effectiveData(sheet), cop, Math.max(1, Math.round(k))))}>Create table</button>}
          {kind === 'transpose' && supported && <button className="primary" onClick={() => make(`Transpose of ${sheet.name}`, () => transpose(effectiveData(sheet)))}>Create table</button>}
          {kind === 'normalize' && supported && <button className="primary" onClick={() => make(`Normalized ${sheet.name}`, () => normalize(effectiveData(sheet), nk))}>Create table</button>}
          {kind === 'outliers' && found && (
            <button className="primary" disabled={!found.some((g) => g.outliers.length)} onClick={() => {
              // R reports row positions in the full column (blank cells included)
              const keys = found.flatMap((g, gi) => g.outliers.map((r) => cellKey(gi, r)));
              onExclude(keys); onClose();
            }}>Exclude outliers</button>
          )}
        </div>
      </div>
    </div>
  );
}
