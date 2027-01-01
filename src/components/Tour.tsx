// A short guided tour: a spotlight glides from one part of the window to the next, with a small animation of
// what to do there. Shown the first time an experiment is opened, and again from Help → Quick Tour.
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { key } from './ContextMenu';

interface Step { target?: string; title: string; body: ReactNode; demo?: ReactNode; place?: 'right' | 'left' | 'below' | 'above' }

/** tiny animated pictures of the gesture each step is about */
const Demo = {
  paste: (
    <svg viewBox="0 0 220 90" className="td">
      <rect x="6" y="14" width="74" height="62" rx="5" className="td-sheet" /><text x="43" y="10" className="td-lab">Excel</text>
      {[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={14 + c * 32} y={22 + r * 17} width="26" height="12" rx="2" className="td-cell src" />))}
      <g className="td-fly">{[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={14 + c * 32} y={22 + r * 17} width="26" height="12" rx="2" className="td-cell fly" />))}</g>
      <rect x="140" y="14" width="74" height="62" rx="5" className="td-sheet" /><text x="177" y="10" className="td-lab">Tessera</text>
      {[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={148 + c * 32} y={22 + r * 17} width="26" height="12" rx="2" className="td-cell dst" />))}
      <text x="110" y="86" className="td-key">{key('⌘V')}</text>
    </svg>
  ),
  transpose: (
    <svg viewBox="0 0 220 90" className="td">
      {[0, 1, 2].map((c) => <rect key={c} x={12 + c * 24} y="38" width="20" height="14" rx="2" className="td-cell src" />)}
      <path d="M92 45 h30" className="td-arrow" /><path d="M118 40 l6 5 -6 5" className="td-arrow" />
      <g className="td-rot">{[0, 1, 2].map((c) => <rect key={c} x={12 + c * 24} y="38" width="20" height="14" rx="2" className="td-cell fly" />)}</g>
      {[0, 1, 2].map((r) => <rect key={r} x="160" y={22 + r * 18} width="20" height="14" rx="2" className="td-cell dst2" />)}
      <text x="110" y="86" className="td-key">{key('⇧⌘V')} turns rows into columns</text>
    </svg>
  ),
  bar: (
    <svg viewBox="0 0 220 90" className="td">
      <path d="M30 10 v66 h170" className="td-axis" />
      {[0, 1, 2, 3].map((i) => <rect key={i} x={46 + i * 38} y={76 - [40, 52, 34, 46][i]} width="26" height={[40, 52, 34, 46][i]} className={`td-bar${i === 2 ? ' pick' : ''}`} />)}
      <g className="td-cursor"><path d="M0 0 l0 14 l4 -3 l3 6 l2 -1 l-3 -6 l5 0 z" /></g>
      <text x="115" y="88" className="td-key">click, then click again for one bar</text>
    </svg>
  ),
  right: (
    <svg viewBox="0 0 220 90" className="td">
      <rect x="20" y="28" width="40" height="48" className="td-bar" />
      <g className="td-menu"><rect x="74" y="8" width="120" height="70" rx="7" /><rect x="80" y="16" width="108" height="10" rx="3" className="hl" /><rect x="80" y="32" width="90" height="6" rx="3" /><rect x="80" y="44" width="100" height="6" rx="3" /><rect x="80" y="56" width="80" height="6" rx="3" /></g>
      <circle cx="44" cy="50" r="7" className="td-tap" /><circle cx="52" cy="50" r="7" className="td-tap" />
    </svg>
  ),
  console: (
    <svg viewBox="0 0 220 90" className="td">
      <rect x="8" y="8" width="204" height="74" rx="7" className="td-card" />
      <text x="18" y="28" className="td-code"><tspan className="td-prompt">&gt; </tspan>summary(d)</text>
      <rect x="30" y="36" width="120" height="6" rx="3" className="td-line" /><rect x="30" y="46" width="96" height="6" rx="3" className="td-line" />
      <text x="18" y="70" className="td-code td-typed"><tspan className="td-prompt">&gt; </tspan>tessera_do("box plot")</text>
    </svg>
  ),
  results: (
    <svg viewBox="0 0 220 90" className="td">
      <rect x="10" y="10" width="200" height="70" rx="8" className="td-card" />
      <rect x="22" y="22" width="80" height="7" rx="3" className="td-line" /><rect x="22" y="38" width="160" height="10" rx="3" className="td-line strong" /><rect x="22" y="56" width="130" height="7" rx="3" className="td-line" />
      <text x="185" y="31" className="td-star">*</text>
    </svg>
  )
};

const STEPS: Step[] = [
  { title: 'Welcome to Tessera', body: <>A quick tour of the parts you will use most. Use the arrow keys or the buttons; press Esc to stop. You can see it again any time from <b>Help → Quick Tour</b>.</> },
  { target: '[data-tour="experiments"]', place: 'right', title: 'Your experiments', body: <>Each experiment is a table with its graph and its analyses. <b>＋</b> starts a new one; drag them to change the order. The small export button saves the graphs, data tables, R code and statistics of <b>several experiments at once</b>.</> },
  { target: '[data-tour="table"]', place: 'right', title: 'Type or paste your data', body: <>Copy cells in Excel and press <b>{key('⌘V')}</b> in the first cell. Numbers with a decimal comma (4,5) are read correctly.</>, demo: Demo.paste },
  { target: '[data-tour="table"]', place: 'right', title: 'Paste transposed', body: <>If your columns should be rows, press <b>{key('⇧⌘V')}</b> instead, or right-click a cell → <b>Paste transposed</b>. Right-click a value to exclude it without deleting it.</>, demo: Demo.transpose },
  { target: '[data-tour="graph"]', place: 'left', title: 'Format anything by clicking it', body: <>Click a bar to select its data set, click it again to format just that bar. Click axes, titles, the legend or the stars to change them; drag text and brackets to move them.</>, demo: Demo.bar },
  { target: '[data-tour="graph"]', place: 'left', title: 'Right-click for more', body: <>Right-click (two-finger click) any part of the graph for its options: colours, patterns, <b>Add text here</b>, export, copy as a picture.</>, demo: Demo.right },
  { target: '[data-tour="graph"]', place: 'left', title: 'Style the significance brackets', body: <>Click a bracket or its stars to open their settings: tip length, line weight, spacing between brackets and label size. Show <b>P values</b> instead of stars, tick <b>Show ns</b> to draw every comparison, or drag a bracket to exactly where you want it.</> },
  { target: '[data-tour="graph-tools"]', place: 'below', title: 'Graph type, text and export', body: <><b>Graph type</b> shows your own data in every form; click one to use it. You can also add text, and export a PDF, SVG, PNG or TIFF. Exports also save <b>your data</b> and an <b>R script</b> that reads it and rebuilds the graph and its statistics.</> },
  { target: '[data-tour="graphs"]', place: 'below', title: 'Several graphs of the same data', body: <>Click <b>＋</b> to add another graph of this table, then <b>Graph type</b> to give it another look, such as bars in one and a box plot in the other. Double-click a name to rename it.</> },
  { target: '[data-tour="analyze"]', place: 'below', title: 'Go to the statistics', body: <><b>Analyze</b> takes you down to the results of this table, or to <b>Add an analysis</b> when there are none yet. You can also just scroll down.</> },
  { target: '[data-tour="results"]', place: 'left', title: 'Results in plain words', body: <>Click a suggested test to run it, or <b>Choose a test…</b> to pick from all of them. Tessera runs it in R. Open <b>Details & settings</b> to change the test, see the full tables, the assumptions and the R code. The <b>*</b> button sets how stars are drawn.</>, demo: Demo.results },
  { target: '[data-tour="code"]', place: 'below', title: 'See the R behind everything', body: <>Switch on <b>Code</b> to see the R code behind every graph and every result. You can copy it, edit and run it, or tick <b>Use R’s version of this graph</b> to let R draw the same picture.</> },
  { target: '[data-tour="console-button"]', place: 'below', title: 'The R console', body: <>Open the <b>Console</b> ({key('⇧⌘R')}) to type R code yourself. The experiment on screen is the data frame <b>d</b>, so <b>summary(d)</b> or any R package just works. Commands like <b>tessera_do("box plot")</b> or <b>tessera_analyse("anova1")</b> change Tessera itself, and {key('⌘Z')} undoes them.</>, demo: Demo.console },
  { target: '[data-tour="console-button"]', place: 'below', title: 'Let an AI agent help, if you want', body: <>If you use an assistant such as Claude Desktop or the ChatGPT app, you can let it work in Tessera through the console: in the console choose <b>Connect an agent</b>. It is off until you switch it on, and everything the agent does shows up in the console.</> },
  { target: '[data-tour="layout"]', place: 'below', title: 'Arrange the window', body: <>Show the table beside the graph, the graph <b>below</b> the table, or either one alone ({key('⌘1')}–{key('⌘4')}).</> },
  { target: '[data-tour="figure"]', place: 'below', title: 'Build a figure', body: <>Put graphs side by side in a multi-panel figure with panel letters, at journal sizes. You choose which figure each graph goes into.</> },
  { target: '[data-tour="command"]', place: 'below', title: 'Or just ask', body: <>Type what you want, such as “log scale”, “paired t test” or “bar graph with SEM”, and Tessera does it ({key('⌘K')}). It works with built-in rules on your computer, and nothing is sent anywhere.</> },
  { target: '.voice-top', place: 'below', title: 'Or say it (a trial)', body: <>Click <b>Speak</b> ({/Mac/.test(navigator.platform) ? '⌥Space' : 'Ctrl+Space'}) and say what you want in English, such as “make the first bar white and the second yellow”. Your voice is understood on this computer; nothing is recorded or sent. You can hide the button in the <b>⋯</b> menu.</> },
  { title: 'That’s it', body: <>Two short videos show these steps with real data: <b>Help → Watch the Intro Video</b>, and <b>Help → Watch the R Code Video</b> for the R code and reproducible exports. <b>Help → User Guide</b> explains every graph, test and export step by step. Hover over any <b>?</b> for help where you are.</> }
];

export default function Tour({ onClose, onVideo }: { onClose: () => void; onVideo?: () => void }) {
  const steps = STEPS.filter((s) => !s.target || document.querySelector(s.target));
  const [i, setI] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = steps[Math.min(i, steps.length - 1)];
  useLayoutEffect(() => {
    const measure = () => { const el = step.target ? document.querySelector(step.target) : null; setBox(el ? el.getBoundingClientRect() : null); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [step]);
  const next = () => (i >= steps.length - 1 ? onClose() : setI(i + 1));
  const prev = () => setI(Math.max(0, i - 1));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); } else if (e.key === 'ArrowLeft') prev(); };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  });
  const pad = 6;
  const hole = box ? { left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 } : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 };
  // place the card beside the spotlight, kept on screen
  const W = 340, H = step.demo ? 330 : 210;
  let left = window.innerWidth / 2 - W / 2, top = window.innerHeight / 2 - H / 2;
  if (box) {
    if (step.place === 'right') { left = hole.left + hole.width + 16; top = hole.top + 20; }
    else if (step.place === 'left') { left = hole.left - W - 16; top = hole.top + 20; }
    else if (step.place === 'below') { left = hole.left + hole.width / 2 - W / 2; top = hole.top + hole.height + 14; }
    else { left = hole.left; top = hole.top - H - 14; }
    if (left + W > window.innerWidth - 12 || left < 12) left = Math.min(window.innerWidth - W - 12, Math.max(12, hole.left + hole.width / 2 - W / 2));
    if (top + H > window.innerHeight - 12) top = Math.max(12, window.innerHeight - H - 12);
    // never cover the spotlight when it can be avoided
    const overlapX = left < hole.left + hole.width && left + W > hole.left, overlapY = top < hole.top + hole.height && top + H > hole.top;
    if (overlapX && overlapY && hole.width < window.innerWidth * 0.6) left = hole.left > window.innerWidth / 2 ? Math.max(12, hole.left - W - 16) : Math.min(window.innerWidth - W - 12, hole.left + hole.width + 16);
  }
  return createPortal(
    <div className="tour" role="dialog" aria-label="Quick tour">
      <div className="tour-catch" onClick={next} />
      <div className="tour-hole" style={hole} />
      <div className="tour-card" style={{ left, top, width: W }}
        // the real height is only known once it is drawn: move it up if it would stick out below
        ref={(e) => { if (e && top + e.offsetHeight > window.innerHeight - 12) e.style.top = `${Math.max(12, window.innerHeight - e.offsetHeight - 12)}px`; else if (e) e.style.top = `${top}px`; }}>
        <div className="tour-page" key={i}>
        <div className="tour-count">{i + 1} / {steps.length}</div>
        <h3>{step.title}</h3>
        {step.demo && <div className="tour-demo">{step.demo}</div>}
        <p>{step.body}</p>
        <div className="tour-btns">
          {i < steps.length - 1 && <button className="link" onClick={onClose}>Skip tour</button>}
          <span style={{ flex: 1 }} />
          {i > 0 && <button onClick={prev}>Back</button>}
          {i === steps.length - 1 && onVideo ? <><button onClick={() => { onClose(); onVideo(); }}>Watch the video</button><button className="primary" onClick={onClose}>Start</button></>
            : <button className="primary" onClick={next} autoFocus>{i === 0 ? 'Show me' : 'Next'}</button>}
        </div>
        <div className="tour-dots">{steps.map((_, k) => <span key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} />)}</div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export const tourSeen = () => { try { return localStorage.getItem('tessera.tourSeen') === '1'; } catch { return true; } };
export const markTourSeen = () => { try { localStorage.setItem('tessera.tourSeen', '1'); } catch { /* ignore */ } };
