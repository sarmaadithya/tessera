// Home screen: start from a template, open a recent project, or carry on with unsaved work.
import { useEffect, useMemo, useState } from 'react';
import GraphSVG from '../graph/GraphSVG';
import { templates, emptied, type Template } from '../model/templates';
import type { Sheet } from '../types';
import { desktop } from '../engine';
import Icon from './Icon';
import Tip from './Tip';

interface Props {
  onAcknowledgements?: () => void;
  onVideo?: () => void;
  onTemplate: (s: Sheet, from: Element | null) => void;
  onImport: () => void;
  onBlank: () => void;
  onOpen: () => void;
  onOpenRecent: (path: string) => void;
  onExample: () => void;
  onDropFile: (f: File) => void;
  recovery: { time: string } | null;
  onRecover: () => void;
  hasProject: boolean;
  onBack: () => void;
}

/** The card that was opened last: going Home, its graph goes back into it. */
let lastCard = '';

/** Survival curves normally come from R. For the small picture on the card the steps are worked out here. */
function drawn(s: Sheet): Sheet {
  const d = s.data; if (d.kind !== 'survival') return s;
  const curves = d.groups.map((name, g) => {
    const rows = d.time.map((t, i) => ({ t, v: d.values[i]?.[g] })).filter((r): r is { t: number; v: number } => typeof r.t === 'number' && typeof r.v === 'number');
    const time: number[] = [], surv: number[] = []; let now = 1;
    for (const t of [...new Set(rows.map((r) => r.t))].sort((a, b) => a - b)) { const risk = rows.filter((r) => r.t >= t).length, ev = rows.filter((r) => r.t === t && r.v === 1).length; now *= 1 - ev / risk; time.push(t); surv.push(now); }
    return { name, time, surv, lower: [], upper: [], censor_time: [], censor_surv: [] };
  });
  return { ...s, result: { kind: 'survival', curves } as unknown as Sheet['result'] };
}

function Thumb({ t }: { t: Template }) {
  const s = useMemo(() => drawn(t.make()), [t]);
  return <div className="thumb"><GraphSVG sheet={s} forExport /></div>;
}

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return d < 30 ? `${d} day${d === 1 ? '' : 's'} ago` : new Date(ms).toLocaleDateString();
};

/** "today, 23:22" or "30 December, 09:15" */
const moment = (t: string) => { const d = new Date(t); if (isNaN(+d)) return t; const at = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); return `${d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${at}`; };
export default function Home({ onImport, onTemplate, onBlank, onOpen, onOpenRecent, onExample, onDropFile, recovery, onRecover, hasProject, onBack, onAcknowledgements, onVideo }: Props) {
  const [recent, setRecent] = useState<{ path: string; name: string; modified: number }[]>([]);
  const [withData, setWithData] = useState(true);
  const [drag, setDrag] = useState(false);
  useEffect(() => { desktop()?.recentList?.().then(setRecent).catch(() => setRecent([])); }, []);

  return (
    <div className={`home${drag ? ' dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) onDropFile(f); }}>
      <div className="home-inner">
        <header className="home-hero">
          <div className="hero-logo"><svg width="54" height="54" viewBox="0 0 18 18"><defs><linearGradient id="hl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8fb5ff" /><stop offset="1" stopColor="#7b5cff" /></linearGradient></defs><path d="M9 1.5l6.5 3.75v7.5L9 16.5l-6.5-3.75v-7.5z" fill="url(#hl)" /><path d="M9 1.5v15M2.5 5.25l13 7.5M15.5 5.25l-13 7.5" stroke="#fff" strokeOpacity=".5" strokeWidth=".6" /></svg></div>
          <div>
            <h1>Tessera</h1>
            <p className="home-lines"><span>Made by Adithya Sarma. Free and open source.</span><span>Private: we collect no data. No accounts, no tracking. Your data stays on your computer unless you connect an AI agent.</span>{onAcknowledgements && <a href="#" className="home-ack" onClick={(e) => { e.preventDefault(); onAcknowledgements(); }}>Built with R and other open-source software</a>}{onVideo && <a href="#" className="home-ack" onClick={(e) => { e.preventDefault(); onVideo(); }}>Watch the intro video</a>}</p>
          </div>
          <span style={{ flex: 1 }} />
          {hasProject && <button className="ghost" onClick={onBack}>Back to the open project →</button>}
        </header>

        <div className="home-grid">
          <section className="home-start">
            <div className="home-sec-head">
              <h2>Start a new experiment</h2>
              <label className="check small"><input type="checkbox" checked={withData} onChange={(e) => setWithData(e.target.checked)} /> with example data</label>
            </div>
            <div className="tpl-grid">
              <button className="tpl blank" onClick={onBlank}>
                <div className="thumb blank-thumb"><Icon name="plus" size={28} /></div>
                <b>Start from scratch</b><span>Tell Tessera what your experiment looks like</span>
              </button>
              {templates.map((t, i) => (
                <button key={t.id} className={`tpl${lastCard === t.id ? ' last' : ''}`} style={{ animationDelay: `${i * 45}ms` }} onClick={(e) => { const s = t.make(); lastCard = t.id; onTemplate(withData ? s : emptied(s), e.currentTarget.querySelector('.thumb')); }}>
                  <Thumb t={t} />
                  <b>{t.title}</b><span>{t.blurb}</span>
                </button>
              ))}
            </div>
          </section>

          <aside className="home-side">
            <div className="home-actions">
              <button className="big" onClick={onOpen}><Icon name="open" size={18} /><div><b>Open…</b><span>A Tessera project (.tessera)</span></div></button>
              <button className="big" onClick={onImport}><Icon name="import" size={18} /><div><b>Import a spreadsheet…</b><span>CSV or Excel, into a new project</span></div></button>
              <button className="big" onClick={onExample}><Icon name="sparkle" size={18} /><div><b>Explore the example project</b><span>Nine experiments with every kind of graph</span></div></button>
            </div>
            {recovery && (
              <div className="recover-card">
                <b>Unsaved work from {moment(recovery.time)}</b>
                <span>Tessera kept a copy when it was last closed.</span>
                <button className="primary" onClick={onRecover}>Continue where you left off</button>
              </div>
            )}
            <h3>Recent</h3>
            {recent.length === 0 && <Tip line="No recent projects yet">Projects you open or save will appear here. You can also drop a file anywhere on this window.</Tip>}
            <div className="recent">
              {recent.map((r) => (
                <button key={r.path} className="recent-item" onClick={() => onOpenRecent(r.path)} title={r.path}>
                  <span className={`ext ${r.name.split('.').pop()}`}>{r.name.split('.').pop()}</span>
                  <span className="rn"><b>{r.name.replace(/\.tessera$/i, '')}</b><span>{r.path.replace(/\/[^/]*$/, '').replace(/^\/Users\/[^/]+/, '~')}</span></span>
                  <span className="rt">{ago(r.modified)}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>
      {drag && <div className="drop-hint">Drop to open</div>}
    </div>
  );
}
