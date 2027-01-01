// Speak to Tessera (trial): a capsule at the bottom that listens, shows what it heard and what was done, and offers Undo.
// Everything happens on this computer: electron/voice.cjs writes the words down, hear.ts turns them into commands.
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Sheet } from '../types';
import { hear, type Before, type Step } from './hear';
import { controls, findNamed, namesOf, onScreen, topLayer } from './screen';

interface Props { sheet: Sheet; experiments: { id: string; name: string }[]; /** does one step; `later`: it belongs to the same sentence as the step before, so one Undo takes both back and a second test is added below the first */ run: (s: Step, later: boolean) => Promise<void> | void; undo: () => void; /** where the button goes: beside the command field; without a place it floats in the corner */ place: HTMLElement | null; /** switched off in the ⋯ menu: no button and no shortcut */ hidden?: boolean }
type State = 'off' | 'starting' | 'on';
const d = () => (window as any).tessera;
const BARS = 13, isMac = /Mac/.test(navigator.platform);

export default function VoiceBar({ sheet, experiments, run, undo, place, hidden }: Props) {
  const [here, setHere] = useState(false), [state, setState] = useState<State>('off'), [problem, setProblem] = useState('');
  const [part, setPart] = useState(''), [said, setSaid] = useState(''), [done, setDone] = useState<string[]>([]), [undoable, setUndoable] = useState(0);
  const [ask, setAsk] = useState<{ text: string; steps: Step[] }[] | null>(null);
  const bars = useRef<HTMLDivElement>(null), audio = useRef<{ ctx: AudioContext; stream: MediaStream } | null>(null), quiet = useRef(0);
  const now = useRef({ sheet, experiments, run, undo, ask, undoable }); now.current = { sheet, experiments, run, undo, ask, undoable };
  const last = useRef<(Before & { at: number }) | null>(null);
  const stateRef = useRef(state); stateRef.current = state;
  useEffect(() => { if (hidden) { setHere(false); return; } void d()?.voiceHere?.().then((x: boolean) => setHere(!!x)); }, [hidden]);

  const stop = useCallback(() => {
    audio.current?.stream.getTracks().forEach((t) => t.stop()); void audio.current?.ctx.close(); audio.current = null; void d()?.voiceStop?.();
    setState('off'); setPart(''); setAsk(null);
  }, []);

  const act = useCallback(async (steps: Step[]) => {
    const names: string[] = []; let n = 0; setAsk(null);
    for (const s of steps) { try { await now.current.run(s, n > 0); names.push(s.label); if (s.kind === 'words') n++; } catch (e) { names.push(String((e as Error).message ?? e)); } }
    setDone(names); setUndoable(n ? 1 : 0);
  }, []);

  const heard = useCallback(async (text: string) => {
    setPart(''); if (!text.replace(/[^a-z0-9]/gi, '')) return; quiet.current = Date.now();
    const low = text.toLowerCase().replace(/[^a-z' ]/g, '').trim(), q = now.current.ask;
    if (/^(stop( listening)?|that'?s (all|it)|thank you|thanks|done)$/.test(low)) { stop(); return; }
    // an answer to "did you mean…": "yes", "the first one", or the words themselves
    if (q?.length) {
      const i = /^(yes|yeah|yep|right|correct|the first( one)?|first|one)$/.test(low) ? 0 : /^(the )?second( one)?$|^two$/.test(low) ? 1 : /^(the )?third( one)?$|^three$/.test(low) ? 2 : -1;
      if (q[i]) { setSaid(q[i].text); await act(q[i].steps); return; }
      if (/^(no|nope|none( of (them|these))?|cancel)$/.test(low)) { setAsk(null); setSaid(''); return; }
      const t = q.find((x) => low.includes('unpaired') || low.includes('on pair') ? /^unpaired/.test(x.text) : low.includes('pair') && /^paired/.test(x.text)); if (t) { setSaid(t.text); await act(t.steps); return; }
    }
    // what lies on top of the screen, or is pressed by name, comes first: "press Done", "cancel", "set the power to 0.9"
    const named = /^(?:please )?(?:press|click|tap|hit|push|tick|untick|check|uncheck|close|scroll|zoom)\b/i.test(text.trim()), inFigure = !!document.querySelector('.layout-view'), top = (topLayer() || named || inFigure) ? onScreen(text, !named) : null;
    const see = (o: { label: string; run: () => void }) => { setSaid(text.replace(/[.?!]+$/, '')); setUndoable(0); setAsk(null); setDone([o.label]); last.current = null; o.run(); };
    if (top) { see(top); return; }
    const recent = last.current && Date.now() - last.current.at < 9000 ? last.current : null, h = hear(text, now.current.sheet, now.current.experiments, recent); setSaid(h.text);
    if (!h.sure || !h.steps.length) { const o = onScreen(text, true) ?? (h.maybe.length ? null : onScreen(text, false)); if (o) { see(o); return; } }
    last.current = { text: h.text, did: h.sure && h.steps.some((x) => x.kind === 'words'), at: Date.now() }; setDone([]); setUndoable(0);
    if (h.sure) await act(h.steps); else setAsk(h.maybe);
  }, [act, stop]);

  const start = useCallback(async () => {
    if (stateRef.current !== 'off') { stop(); return; }
    setProblem(''); setSaid(''); setDone([]); setUndoable(0); setAsk(null); setState('starting');
    const r = await d().voiceStart();
    if (r.error) { setProblem(r.error === 'mic' ? 'Tessera may not use the microphone. Allow it in the settings of this computer, under Privacy & Security, Microphone.' : r.error); setState('off'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      const ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule('./mic.js');
      const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'tessera-mic', { numberOfInputs: 1, numberOfOutputs: 0 }), an = ctx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = 0.72;
      node.port.onmessage = (e) => d().voiceSound(e.data); src.connect(node); src.connect(an); audio.current = { ctx, stream }; quiet.current = Date.now(); setState('on');
      const f = new Uint8Array(an.frequencyBinCount), mid = (BARS - 1) / 2;
      const draw = () => { if (audio.current?.ctx !== ctx) return; an.getByteFrequencyData(f); const k = bars.current?.children; if (k) for (let i = 0; i < k.length; i++) { const v = f[2 + Math.round(Math.abs(i - mid) * 3)] / 255; (k[i] as HTMLElement).style.transform = `scaleY(${(0.12 + 0.88 * v * v).toFixed(3)})`; } requestAnimationFrame(draw); };
      draw();
    } catch (e) { setProblem(`The microphone did not start: ${(e as Error).message}`); stop(); }
  }, [stop]);

  useEffect(() => d()?.onVoice?.((x: any) => { if (stateRef.current !== 'on') return; if (x.ended) { setProblem('Listening stopped. Click the microphone to start again.'); stop(); } else if (x.part) { setPart(x.part); quiet.current = Date.now(); } else if (x.text !== undefined) void heard(x.text); }), [heard, stop]);
  useEffect(() => { if (hidden && stateRef.current !== 'off') stop(); }, [hidden, stop]);
  // the microphone goes off by itself after a minute without a word
  useEffect(() => { if (state !== 'on') return; const t = setInterval(() => { if (Date.now() - quiet.current > 60000) stop(); }, 2000); return () => clearInterval(t); }, [state, stop]);
  useEffect(() => {
    if (!here) return;
    const k = (e: KeyboardEvent) => { if (e.code === 'Space' && !e.metaKey && !e.repeat && (e.altKey !== e.ctrlKey) && (!isMac || e.altKey)) { e.preventDefault(); e.stopPropagation(); void start(); } else if (e.key === 'Escape' && stateRef.current === 'on' && !document.querySelector('.modal-bg:not([data-ghost]), .cmd-bg:not([data-ghost])')) stop(); };
    window.addEventListener('keydown', k, true); (window as any).__voice = heard; (window as any).__voiceNames = () => controls().map((n) => { const names = namesOf(n), name = names[0] ?? ''; return { name, found: !name || names.some((x) => { const f = findNamed(x); return f === n || (!!f && namesOf(f).includes(x)); }) }; }); (window as any).__voiceNameless = () => controls().filter((n) => !namesOf(n).length).map((n) => `${n.tagName}.${n.className} in ${n.parentElement?.className}`); return () => window.removeEventListener('keydown', k, true);
  }, [here, start, stop, heard]);

  if (!here) return null;
  const open = state !== 'off' || !!problem;
  return (<>
    {place ? createPortal(<button className={`voice-top${state === 'on' ? ' on' : ''}`} onClick={start} aria-pressed={state === 'on'} title={state === 'on' ? 'Stop listening (Esc)' : `Speak to Tessera (${isMac ? '⌥Space' : 'Ctrl+Space'}). This is new and still being tried out. What you say stays on this computer and is not saved.`}>{MIC}<span>{state === 'on' ? 'Listening' : 'Speak'}</span>{state !== 'on' && <em className="trial">Trial</em>}</button>, place)
      : <button className={`voice-fab${open ? ' away' : ''}`} onClick={start} title={`Speak to Tessera (${isMac ? '⌥Space' : 'Ctrl+Space'})`} aria-label="Speak to Tessera" tabIndex={open ? -1 : 0}>{MIC}</button>}
    <div className={`voice-cap${open ? ' open' : ''}${ask ? ' asks' : ''}`} role="status" aria-hidden={!open}>
      {open && <>
        <div className="voice-row">
          <div className="voice-bars" ref={bars} aria-hidden="true">{Array.from({ length: BARS }, (_, i) => <i key={i} />)}</div>
          <div className="voice-text">
            <b>{problem || (part ? part : said ? `“${said}”` : state === 'starting' ? 'One moment…' : 'I’m listening')}</b>
            <span>{problem ? '' : part ? 'Listening' : ask ? (ask.length ? 'Did you mean one of these?' : 'I didn’t understand that. Try “box plot”, “compare all groups” or “hide the legend”.') : done.length ? done.join(', then ') : said ? 'One moment' : 'Say what you want, such as “make it a box plot and compare all groups”'}</span>
            {!problem && !part && !said && <span className="voice-note">A trial, in English. Your voice stays on this computer and is not saved.</span>}
          </div>
          {undoable > 0 && !part && <button className="voice-undo" onClick={() => { undo(); setUndoable(0); setDone(['Undone']); }}>Undo</button>}
          <button className="voice-x" onClick={() => { setProblem(''); stop(); }} aria-label="Stop listening" title="Stop listening (Esc)"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2.5 2.5l9 9M11.5 2.5l-9 9" /></svg></button>
        </div>
        {ask && ask.length > 0 && <div className="voice-ask">{ask.map((o) => <button key={o.text} onClick={() => { setSaid(o.text); void act(o.steps); }}>{o.text}</button>)}</div>}
      </>}
    </div>
  </>);
}
const MIC = <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><rect x="7.5" y="2.5" width="5" height="9" rx="2.5" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></svg>;
