// Code mode: the R code behind a result or a graph, editable and runnable.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Sheet } from '../types';
import { effectiveData } from '../model/extract';
import { rCall } from '../engine';
import { tableForR } from './Tools';
import Tip from './Tip';

/** Whether code mode is on (a switch in the top bar, remembered on this computer). */
export const CodeModeContext = createContext<{ on: boolean; set: (on: boolean) => void }>({ on: false, set: () => {} });
export const useCodeMode = () => useContext(CodeModeContext);
export function useCodeModeState() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem('tessera.codeMode') === '1'; } catch { return false; } });
  const set = (v: boolean) => { setOn(v); try { localStorage.setItem('tessera.codeMode', v ? '1' : '0'); } catch { /* ignore */ } };
  return { on, set };
}

export interface RRun { output: string; error: string | null; image: string | null; marks?: { group1: string; group2: string; p: number | null; row?: string | null; label?: string | null }[] | null; width?: number; height?: number }

export async function runR(sheet: Sheet, code: string, size?: { width: number; height: number; res?: number }): Promise<RRun> {
  try {
    const t = tableForR(effectiveData(sheet));
    const r: any = await rCall('run_r', { code, name: sheet.name, ...t, ...(size ?? {}) });
    return { output: r.output ?? '', error: r.error ?? null, image: r.image ?? null, marks: r.marks ?? null, width: r.width, height: r.height };
  } catch (e) { return { output: '', error: (e as Error).message, image: null }; }
}

/**
 * An R code editor: starts from Tessera's code (`original`), keeps the user's edits (`saved`), runs them with the table
 * as `d` (and `long`), and shows what R printed and drew.
 */
export default function CodeBox({ sheet, original, saved, onSave, onRun, title, help, size, runLabel = 'Run', extra, runSignal = 0 }: {
  sheet: Sheet; original: string; saved?: string; onSave: (code: string | undefined) => void; onRun?: (r: RRun, code: string) => void;
  title: string; help?: ReactNode; size?: { width: number; height: number; res?: number }; runLabel?: string; extra?: ReactNode;
  /** bump to run the code from outside (e.g. ticking "Draw this graph with R") */
  runSignal?: number;
}) {
  const [code, setCode] = useState(saved ?? original);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<RRun | null>(null);
  useEffect(() => { setCode(saved ?? original); }, [saved, original]);
  const edited = code !== original;
  const run = async () => {
    setBusy(true);
    const r = await runR(sheet, code, size);
    setOut(r); setBusy(false);
    onSave(edited ? code : undefined);
    onRun?.(r, code);
  };
  useEffect(() => { if (runSignal) run(); }, [runSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="codebox">
      <div className="cb-head">
        <b>{title}</b>{edited && <span className="cb-badge">edited</span>}
        {help && <Tip>{help}</Tip>}
        <span className="cb-sp" />
        {edited && <button className="link" onClick={() => { setCode(original); onSave(undefined); }}>Back to Tessera's code</button>}
        <button className="link" onClick={() => navigator.clipboard?.writeText(code)}>Copy</button>
      </div>
      <textarea className="cb-code" spellCheck={false} value={code} rows={Math.min(22, Math.max(5, code.split('\n').length + 1))}
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); run(); }
          if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget; const a = t.selectionStart, b = t.selectionEnd; const v = code.slice(0, a) + '  ' + code.slice(b); setCode(v); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + 2; }); }
        }} />
      <div className="cb-bar">
        <button className="primary" disabled={busy} onClick={run}>{busy ? 'Running…' : runLabel}</button>
        <span className="muted small">⌘↩</span>
        {extra}
      </div>
      {out && (
        <div className="cb-out">
          {out.output && <pre>{out.output}</pre>}
          {out.error && <pre className="error">Error: {out.error}</pre>}
          {out.marks && <p className="small">R gave {out.marks.length} bracket{out.marks.length === 1 ? '' : 's'} (<code>marks</code>); they are drawn on the graph.</p>}
          {out.image && !size && <img alt="R plot" src={`data:image/png;base64,${out.image}`} />}
        </div>
      )}
    </div>
  );
}
