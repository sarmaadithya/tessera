// Export several experiments at once: pick them, pick what to save, choose a place once.
import { useEffect, useRef, useState } from 'react';
import type { Sheet } from '../types';
import { desktop } from '../engine';
import { exportRCode, fileProblem, graphFile } from '../export';
import { allSlots } from '../model/slots';
import { hasData, planMany, safeForAll, textFiles, type ManyOptions, type PictureFormat } from '../model/exportMany';
import { statsCsv } from '../model/statsTable';
import Tip from './Tip';

const FORMATS: { v: PictureFormat; label: string; title: string }[] = [
  { v: 'pdf', label: 'PDF', title: 'For journals and Illustrator. Stays sharp at any size.' },
  { v: 'svg', label: 'SVG', title: 'For editing in Illustrator or Inkscape' },
  { v: 'png', label: 'PNG', title: 'A picture for PowerPoint, Word or e-mail' },
  { v: 'tiff', label: 'TIFF', title: 'For journals that ask for it' }
];
const START: ManyOptions = { formats: ['pdf'], dpi: 300, data: true, rcode: true, stats: true };
const remembered = (): ManyOptions => {
  try {
    const o = { ...START, rcode: exportRCode(), ...JSON.parse(localStorage.getItem('tessera.exportMany') ?? '{}') };
    return { ...o, formats: FORMATS.map((f) => f.v).filter((v) => Array.isArray(o.formats) && o.formats.includes(v)) };
  } catch { return START; }
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** analyses that are still being worked out */
const waiting = (sheets: Sheet[]) => sheets.some((s) => allSlots(s).some((l) => l.analysis && !l.result && !l.resultError));

type Stage = { at: 'choose' } | { at: 'busy'; done: number; of: number; name: string } | { at: 'done'; dir: string; graphs: number; experiments: number; problems: string[]; stopped: boolean };

export default function ExportMany({ sheets, latest, initial, title, rReady, onClose }: { sheets: Sheet[]; latest: () => Sheet[]; initial: string[]; title: string; rReady: boolean; onClose: () => void }) {
  const [ids, setIds] = useState<string[]>(() => sheets.filter((s) => initial.includes(s.id) && hasData(s)).map((s) => s.id));
  const [o, setO0] = useState<ManyOptions>(remembered);
  const setO = (p: Partial<ManyOptions>) => { const n = { ...o, ...p }; setO0(n); try { localStorage.setItem('tessera.exportMany', JSON.stringify(n)); } catch { /* no storage */ } };
  const [stage, setStage] = useState<Stage>({ at: 'choose' });
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef(false), alive = useRef(true), box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []); // the keyboard belongs to this window, not to the sidebar behind it
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current = true; }; }, []);
  const full = sheets.filter(hasData), all = full.length > 0 && full.every((s) => ids.includes(s.id));
  const chosen = sheets.filter((s) => ids.includes(s.id));
  const nGraphs = planMany(chosen).reduce((n, e) => n + e.graphs.length, 0);
  const nothing = !o.formats.length && !o.data && !o.rcode && !o.stats;
  const pictures = o.formats.includes('png') || o.formats.includes('tiff');

  const run = async () => {
    const d = desktop(); setErr(null);
    if (!d?.exportFolder || !d.exportFolderWrite) { setErr('Exporting several experiments needs the Tessera app.'); return; }
    let dir: string | null;
    try { dir = await d.exportFolder({ name: `${safeForAll(title || 'Tessera')} - export` }); } catch (e) { setErr(`Tessera could not make a folder there: ${fileProblem(e)}.`); return; }
    if (!dir) return;
    stop.current = false;
    const problems: string[] = []; let graphs = 0, done = 0, experiments = 0;
    const show = (name: string, of: number) => { if (alive.current) setStage({ at: 'busy', done, of, name }); };
    // the statistics go into the files, so let R finish first
    if (rReady) for (let t = 0; t < 600 && !stop.current && waiting(latest().filter((s) => ids.includes(s.id))); t++) { show('Waiting for R to finish the statistics', 0); await new Promise((r) => setTimeout(r, 200)); }
    const plan = planMany(latest().filter((s) => ids.includes(s.id))), of = plan.reduce((n, e) => n + e.graphs.length, 0);
    const write = (f: { folder?: string; name: string; content?: string; base64?: string; svg?: string; widthPx?: number; heightPx?: number }) => d.exportFolderWrite!({ dir: dir!, ...f });
    for (const e of plan) {
      if (stop.current) break;
      show(e.sheet.name, of); await new Promise((r) => setTimeout(r, 0)); // let the window show it
      try { for (const f of textFiles(e, o, title)) await write({ folder: e.folder, ...f }); } catch (x) { problems.push(`${e.sheet.name}, data and R code: ${fileProblem(x)}`); }
      for (const g of e.graphs) {
        if (stop.current) break;
        let good = true;
        for (const f of o.formats) {
          try { await write({ folder: e.folder, name: `${g.base}.${f === 'tiff' ? 'tif' : f}`, ...(await graphFile(g.sheet, f, o.dpi)) }); } catch (x) { good = false; problems.push(`${g.base}, ${f.toUpperCase()}: ${fileProblem(x)}`); }
        }
        if (good) graphs++; done++; show(e.sheet.name, of);
      }
      experiments++;
    }
    if (o.stats && !stop.current) try {
      await write({ name: 'Statistics.csv', content: statsCsv(plan.map((e) => e.sheet), new Map(plan.map((e) => [e.sheet.id, plan.filter((x) => x.sheet.name === e.sheet.name).length > 1 ? e.folder : e.sheet.name]))) });
    } catch (x) { problems.push(`Statistics.csv: ${fileProblem(x)}`); }
    if (alive.current) setStage({ at: 'done', dir, graphs, experiments, problems, stopped: stop.current });
  };

  const tick = (label: React.ReactNode, on: boolean, set: (v: boolean) => void, extra: { title?: string; disabled?: boolean } = {}) => <label className="em-tick" title={extra.title}><input type="checkbox" checked={on} disabled={extra.disabled} onChange={(e) => set(e.target.checked)} />{label}</label>;

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && stage.at !== 'busy') onClose(); }}>
      <div className="modal export-many" ref={box} tabIndex={-1} role="dialog" aria-label="Export experiments" onClick={(e) => e.stopPropagation()}>
        <h3>{stage.at === 'done' ? (stage.stopped ? 'Export stopped' : 'Exported') : 'Export experiments'}</h3>
        {stage.at === 'choose' && <>
          <div className="em-cols">
            <div className="em-list">
              <div className="em-head"><b>Experiments</b><button className="link" disabled={!full.length} onClick={() => setIds(all ? [] : full.map((s) => s.id))}>{all ? 'Select none' : 'Select all'}</button></div>
              <div className="em-rows">
                {sheets.map((s) => { const ok = hasData(s), n = s.views?.length ?? 1; return (
                  <label key={s.id} className={`em-row${ok ? '' : ' off'}`} title={ok ? s.name : 'This table has no numbers yet'}>
                    <input type="checkbox" disabled={!ok} checked={ids.includes(s.id)} onChange={(e) => setIds(e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id))} />
                    <span className="em-name">{s.name}</span><span className="muted small">{!ok ? 'empty' : n > 1 ? `${n} graphs` : ''}</span>
                  </label>); })}
              </div>
            </div>
            <div className="em-what">
              <b>Graphs</b>
              <div className="em-formats">{FORMATS.map((f) => <span key={f.v}>{tick(f.label, o.formats.includes(f.v), (v) => setO({ formats: FORMATS.map((x) => x.v).filter((x) => (x === f.v ? v : o.formats.includes(x))) }), { title: f.title })}</span>)}</div>
              {pictures && <label className="em-dpi">Resolution of PNG and TIFF <select value={o.dpi} onChange={(e) => setO({ dpi: Number(e.target.value) })}>{[150, 300, 600, 1200].map((v) => <option key={v} value={v}>{v} dpi</option>)}</select></label>}
              <b>With them</b>
              {tick(<span>R code <span className="muted small">one script for each graph</span></span>, o.rcode, (v) => setO({ rcode: v }), { title: 'A script that reads the data table, repeats the statistics and draws the graph' })}
              {tick(<span>Data tables <span className="muted small">{o.rcode ? 'CSV, needed by the R code' : 'CSV, opens in Excel'}</span></span>, o.data || o.rcode, (v) => setO({ data: v }), { disabled: o.rcode })}
              {tick(<span>Statistics <span className="muted small">all results in one table</span></span>, o.stats, (v) => setO({ stats: v }), { title: 'Statistics.csv: every test, comparison and P value of these experiments, one in each row' })}
              <p className="muted small em-note">Tessera makes a new folder with one folder for each experiment. <Tip>The new folder is named after your project. If there is already one with that name, the new one gets a number, so nothing is overwritten.</Tip></p>
            </div>
          </div>
          {err && <div className="error-box">{err}</div>}
          <div className="modal-foot">
            <span className="muted small em-sum">{!chosen.length ? 'Tick at least one experiment' : nothing ? 'Tick what to save' : `${plural(chosen.length, 'experiment')}, ${plural(nGraphs, 'graph')}`}</span>
            <button onClick={onClose}>Cancel</button>
            <button className="primary" disabled={!chosen.length || nothing} onClick={() => void run()}>Choose where to save…</button>
          </div>
        </>}
        {stage.at === 'busy' && <>
          <p className="em-now">{stage.name}{stage.of > 0 && <span className="muted"> ({Math.min(stage.done + 1, stage.of)} of {stage.of})</span>}</p>
          <progress className="em-bar" max={stage.of || 1} {...(stage.of ? { value: stage.done } : {})} />
          <div className="modal-foot"><button onClick={() => { stop.current = true; }}>Stop</button></div>
        </>}
        {stage.at === 'done' && <>
          <p>{plural(stage.experiments, 'experiment')}{o.formats.length ? ` with ${plural(stage.graphs, 'graph')}` : ''} saved in <b>{stage.dir.split(/[\\/]/).pop()}</b>.{stage.stopped ? ' The rest was not exported.' : ''}</p>
          {stage.problems.length > 0 && <div className="error-box"><b>Not saved:</b><ul>{stage.problems.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
          <div className="modal-foot">
            <button onClick={() => { void desktop()?.exportFolderShow?.(stage.dir); }}>Open the folder</button>
            <button className="primary" autoFocus onClick={onClose}>Done</button>
          </div>
        </>}
      </div>
    </div>
  );
}
