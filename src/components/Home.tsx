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
  onTemplate: (s: Sheet) => void;
  onImport: () => void;
  onTracking: () => void;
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

function Thumb({ t }: { t: Template }) {
  const s = useMemo(() => t.make(), [t]);
  return <div className="thumb"><GraphSVG sheet={s} forExport /></div>;
}

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return d < 30 ? `${d} day${d === 1 ? '' : 's'} ago` : new Date(ms).toLocaleDateString();
};

export default function Home({ onImport, onTracking, onTemplate, onBlank, onOpen, onOpenRecent, onExample, onDropFile, recovery, onRecover, hasProject, onBack, onAcknowledgements, onVideo }: Props) {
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
            <p className="home-lines"><span>Made by Adithya Sarma. Free and open source.</span><span>Private: your data never leaves your computer. No AI, no accounts, no tracking.</span>{onAcknowledgements && <a href="#" className="home-ack" onClick={(e) => { e.preventDefault(); onAcknowledgements(); }}>Built with R and other open-source software</a>}{onVideo && <a href="#" className="home-ack" onClick={(e) => { e.preventDefault(); onVideo(); }}>Watch the intro video</a>}</p>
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
                <button key={t.id} className="tpl" style={{ animationDelay: `${i * 45}ms` }} onClick={() => { const s = t.make(); onTemplate(withData ? s : emptied(s)); }}>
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
              <button className="big" onClick={onTracking}><Icon name="sparkle" size={18} /><div><b>Object exploration…</b><span>Tracking files (one per animal) into a new project</span></div></button>
              <button className="big" onClick={onExample}><Icon name="sparkle" size={18} /><div><b>Explore the example project</b><span>Nine experiments with every kind of graph</span></div></button>
            </div>
            {recovery && (
              <div className="recover-card">
                <b>Unsaved work from {recovery.time}</b>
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
