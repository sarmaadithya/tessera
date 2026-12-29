// The R console: a panel along the bottom of the window, like the console in RStudio. It runs in its own R
// process, so what people type never slows down the analyses. The experiments are there as data frames, and the
// tessera_*() functions change the app itself.
import { useEffect, useRef, useState } from 'react';
import { consoleCall } from '../engine';

export interface ConsoleEntry {
  id: number;
  kind: 'input' | 'output' | 'error' | 'image' | 'note';
  text: string;
  /** who typed it: you, or a connected agent */
  by?: 'you' | 'agent';
}

const EXAMPLES: { label: string; code: string }[] = [
  { label: 'What can I do here?', code: 'tessera_help()' },
  { label: 'Look at the data on screen', code: 'str(d)\nsummary(d)' },
  { label: 'List the experiments', code: 'tessera_experiments()' },
  { label: 'Read the results', code: 'tessera_results()' },
  { label: 'Linear model', code: 'fit <- lm(value ~ group, data = long)\nsummary(fit)\nanova(fit)' },
  { label: 'Mixed model', code: 'library(lmerTest)\n# long has columns group, value and row\nfit <- lmer(value ~ group + (1 | row), data = long)\nanova(fit)' },
  { label: 'Change the graph', code: 'tessera_do("box plot, show the points")\ntessera_graph(yTitle = "Weight (g)")' },
  { label: 'Make a new experiment', code: 'sim <- data.frame(Control = rnorm(8, 10, 2), Treated = rnorm(8, 13, 2))\ntessera_new(sim, "Simulated")' },
  { label: 'Save the graph as a PDF', code: 'tessera_export("~/Desktop/graph.pdf")' }
];

export default function ConsolePanel({ entries, busy, sheetName, onRun, onStop, onRestart, onClear, onClose, agent, onAgent, height }: {
  entries: ConsoleEntry[]; busy: boolean; sheetName: string;
  /** runs the code; resolves with { incomplete: true } when R wants more lines */
  onRun: (code: string) => Promise<{ incomplete?: boolean }>;
  onStop: () => void; onRestart: () => void; onClear: () => void; onClose: () => void;
  agent: { on: boolean; clients: number }; onAgent: () => void; height: number;
}) {
  const [code, setCode] = useState('');
  const [more, setMore] = useState(false);
  const [hint, setHint] = useState<string[] | null>(null);
  const history = useRef<string[]>((() => { try { return JSON.parse(localStorage.getItem('tessera.consoleHistory') ?? '[]'); } catch { return []; } })());
  const hpos = useRef<number>(-1);
  const draft = useRef('');
  const outRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const o = outRef.current; if (o) o.scrollTop = o.scrollHeight; }, [entries.length, busy]);
  useEffect(() => { inRef.current?.focus(); }, []);

  const remember = (c: string) => {
    const h = history.current.filter((x) => x !== c); h.push(c);
    history.current = h.slice(-300); hpos.current = -1;
    try { localStorage.setItem('tessera.consoleHistory', JSON.stringify(history.current)); } catch { /* ignore */ }
  };
  const submit = async () => {
    if (busy) return;
    const c = code;
    if (!c.trim()) return;
    setHint(null);
    const r = await onRun(c);
    if (r.incomplete) { setMore(true); setCode(c + '\n'); return; }
    remember(c.replace(/\s+$/, ''));
    setMore(false); setCode('');
  };
  const complete = async () => {
    const t = inRef.current!; const at = t.selectionStart;
    const before = code.slice(0, at);
    const line = before.split('\n').pop() ?? '';
    try {
      const r = await consoleCall<{ token: string; completions: string[] }>('console_complete', { line });
      const list = (r.completions ?? []).filter(Boolean);
      if (!list.length) return;
      // what all the choices share is filled in straight away; the choices are shown if there are several
      let common = list[0];
      for (const x of list) while (!x.startsWith(common)) common = common.slice(0, -1);
      const add = common.slice(r.token.length);
      if (add) { const v = before + add + code.slice(at); setCode(v); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = at + add.length; }); }
      setHint(list.length > 1 ? list : null);
    } catch { /* completion is a nicety */ }
  };
  const lines = code.split('\n').length;

  return (
    <section className="console" style={{ height }} data-tour="console" onClick={(e) => { if (!(e.target as HTMLElement).closest('button,select,a,img,pre') && !window.getSelection()?.toString()) inRef.current?.focus(); }}>
      <div className="con-head">
        <b>R console</b>
        <span className="muted small con-what"><code>d</code> is “{sheetName}”. Type <code>tessera_help()</code> to see what you can do.</span>
        <select value="" onChange={(e) => { const ex = EXAMPLES.find((x) => x.label === e.target.value); if (ex) { setCode(ex.code); inRef.current?.focus(); } }} title="Examples to try">
          <option value="">Examples…</option>{EXAMPLES.map((x) => <option key={x.label}>{x.label}</option>)}
        </select>
        <button className={`con-agent${agent.on ? ' on' : ''}`} onClick={onAgent} title={agent.on ? 'An AI agent on this computer can use Tessera. Click to see or change this.' : 'Let an AI agent on this computer use Tessera (off)'}>
          <i />{agent.on ? (agent.clients ? 'Agent connected' : 'Agent connection on') : 'Connect an agent'}
        </button>
        <button onClick={onClear} title="Clear the console (your variables stay)">Clear</button>
        <button onClick={onRestart} title="Start the console's R again. Your variables are removed; your experiments are not touched.">Restart R</button>
        <button className="x" onClick={onClose} title="Close the console (⇧⌘R)">×</button>
      </div>
      <div className="con-out" ref={outRef}>
        {entries.length === 0 && <div className="con-empty">
          <p>Type R code and press Return. Your experiments are here as data frames, so you can try anything R can do, for example <code>summary(d)</code> or <code>t.test(d[[1]], d[[2]])</code>.</p>
          <p>Commands like <code>tessera_do("bar graph, SEM")</code> or <code>tessera_analyse("anova1")</code> change Tessera itself, and ⌘Z undoes them.</p>
        </div>}
        {entries.map((e) => e.kind === 'input'
          ? <pre key={e.id} className={`con-in${e.by === 'agent' ? ' agent' : ''}`}>{e.by === 'agent' && <span className="con-by">Agent</span>}{e.text.split('\n').map((l, i) => <span key={i}><span className="con-prompt">{i ? '+' : '>'}</span>{l}{'\n'}</span>)}</pre>
          : e.kind === 'image' ? <img key={e.id} alt="R plot" src={`data:image/png;base64,${e.text}`} />
          : <pre key={e.id} className={`con-${e.kind}`}>{e.text}</pre>)}
        {busy && <div className="con-busy"><span className="spinner" />Running… <button className="link" onClick={onStop}>Stop</button></div>}
      </div>
      {hint && <div className="con-hint">{hint.slice(0, 40).map((h) => <code key={h} onClick={() => { const t = inRef.current!; const at = t.selectionStart; const before = code.slice(0, at); const tok = (before.match(/[\w.$:@]*$/) ?? [''])[0]; const v = before.slice(0, before.length - tok.length) + h + code.slice(at); setCode(v); setHint(null); t.focus(); }}>{h}</code>)}{hint.length > 40 && <span className="muted">and {hint.length - 40} more</span>}</div>}
      <div className="con-input">
        <span className="con-prompt">{more ? '+' : '>'}</span>
        <textarea ref={inRef} spellCheck={false} value={code} rows={Math.min(10, lines)} placeholder={busy ? '' : 'Type R code here, then press Return'}
          onChange={(e) => { setCode(e.target.value); setHint(null); }}
          onKeyDown={(e) => {
            const t = e.currentTarget;
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); return; }
            if (e.key === 'Tab') { e.preventDefault(); complete(); return; }
            if (e.key === 'Escape') { if (hint) setHint(null); else if (more) { setMore(false); setCode(''); } return; }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); onClear(); return; }
            if ((e.key === 'ArrowUp' && !code.slice(0, t.selectionStart).includes('\n')) || (e.key === 'ArrowDown' && !code.slice(t.selectionEnd).includes('\n'))) {
              const h = history.current; if (!h.length) return;
              e.preventDefault();
              if (hpos.current === -1) draft.current = code;
              let p = hpos.current === -1 ? h.length : hpos.current;
              p += e.key === 'ArrowUp' ? -1 : 1;
              if (p < 0) p = 0;
              if (p >= h.length) { hpos.current = -1; setCode(draft.current); return; }
              hpos.current = p; setCode(h[p]);
            }
          }} />
      </div>
    </section>
  );
}
