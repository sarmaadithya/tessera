// "New experiment": Tessera's own chooser. You pick what the experiment looks like (in plain words, with a live
// preview drawn by Tessera itself), then how you will enter the values. No table-format jargon up front.
import { useMemo, useState } from 'react';
import type { TableKind } from '../types';
import GraphSVG from '../graph/GraphSVG';
import { newSheet, sampleTable } from '../model/defaults';
import Tip from './Tip';

export interface NewTableChoice { kind: TableKind; sample: boolean; reps?: number; repeated?: boolean; summary?: 'sd' | 'sem' }

const KINDS: { kind: TableKind; title: string; blurb: string; eg: string }[] = [
  { kind: 'column', title: 'Compare groups', blurb: 'One measurement, several groups', eg: 'vehicle vs drug, three doses, WT vs KO' },
  { kind: 'grouped', title: 'Two factors', blurb: 'Groups split two ways', eg: 'genotype × treatment, sex × housing' },
  { kind: 'xy', title: 'Something along an axis', blurb: 'Y measured at values of X', eg: 'time courses, dose–response, learning curves' },
  { kind: 'multivar', title: 'Many measures per animal', blurb: 'One row per animal or trial, one column per variable', eg: 'correlations, regression, mixed models' },
  { kind: 'nested', title: 'Several samples per animal', blurb: 'Cells, slices or trials inside each animal', eg: 'spines per neuron, neurons per mouse' },
  { kind: 'contingency', title: 'Counts of outcomes', blurb: 'How many in each group had each outcome', eg: 'responders vs non-responders' },
  { kind: 'survival', title: 'Time until an event', blurb: 'When something happened, or follow-up ended', eg: 'survival, latency to seizure' },
  { kind: 'parts', title: 'Shares of a whole', blurb: 'Shares of one total', eg: 'cell types, time spent per zone' }
];

const EX_NAME: Record<TableKind, string> = {
  column: 'Dose response', grouped: 'Water maze', xy: 'Receptor assay', multivar: 'Behaviour variables', nested: 'Spine density',
  contingency: 'Responders', survival: 'Survival', parts: 'Interneuron counts'
};

function Preview({ kind }: { kind: TableKind }) {
  const sheet = useMemo(() => {
    const s = newSheet('preview', sampleTable(kind));
    s.graph = { ...s.graph, title: '', xTitle: '', yTitle: '', showLegend: false, fontSize: 9, widthCm: 4.2, heightCm: 3, ...(kind === 'xy' ? { xLog: true } : {}) };
    return s;
  }, [kind]);
  if (kind === 'survival') {
    // survival curves need the R analysis; a drawn sketch stands in
    return (
      <div className="nx-prev"><svg viewBox="0 0 150 90" width="150" height="90" fontSize="7" fontFamily="Arial">
        <path d="M22 8V76H142" stroke="#222" fill="none" />
        <path d="M22 12H50V24H70V38H96V46H138" stroke="#0072b2" strokeWidth="1.8" fill="none" />
        <path d="M22 12H36V34H58V54H80V66H112" stroke="#e69f00" strokeWidth="1.8" fill="none" />
        {[0, 50, 100].map((t, i) => <text key={t} x="18" y={76 - i * 32 + 2} textAnchor="end">{t}</text>)}
      </svg></div>
    );
  }
  return <div className="nx-prev"><GraphSVG sheet={sheet} forExport /></div>;
}

type Entry = 'values' | 'paired' | 'sd' | 'sem';

export default function NewTableDialog({ onCreate, onClose, initial = 'column' }: { onCreate: (c: NewTableChoice) => void; onClose: () => void; initial?: TableKind }) {
  const [kind, setKind] = useState<TableKind>(initial);
  const [sample, setSample] = useState(false);
  const [reps, setReps] = useState(3);
  const [entry, setEntry] = useState<Entry>('values');
  const [rm, setRm] = useState(false);
  const make = (k = kind) => onCreate({
    kind: k, sample, reps,
    repeated: k === 'column' ? entry === 'paired' : k === 'grouped' ? rm : false,
    summary: k === 'column' && (entry === 'sd' || entry === 'sem') ? entry : undefined
  });
  const cur = KINDS.find((k) => k.kind === kind)!;
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="nx" onClick={(e) => e.stopPropagation()}>
        <div className="nx-head">
          <div>
            <h2>New experiment</h2>
            <p>What does your experiment look like? You can change the graph and the analyses at any time.</p>
          </div>
          <button className="x" onClick={onClose} title="Close">×</button>
        </div>
        <div className="nx-cards">
          {KINDS.map((k, i) => (
            <button key={k.kind} className={`nx-card${kind === k.kind ? ' on' : ''}`} style={{ animationDelay: `${i * 30}ms` }}
              onClick={() => setKind(k.kind)} onDoubleClick={() => make(k.kind)}>
              <Preview kind={k.kind} />
              <b>{k.title}</b>
              <span>{k.blurb}</span>
              <i>{k.eg}</i>
            </button>
          ))}
        </div>
        <div className="nx-setup">
          <div className="nx-q">
            <span className="nx-label">Start</span>
            <div className="nx-chips">
              <button className={!sample ? 'on' : ''} onClick={() => setSample(false)}>Empty, ready for my data</button>
              <button className={sample ? 'on' : ''} onClick={() => setSample(true)}>With example data ({EX_NAME[kind]})</button>
            </div>
          </div>
          {!sample && kind === 'column' && (
            <div className="nx-q">
              <span className="nx-label">My values are</span>
              <div className="nx-chips">
                {([['values', 'Individual values'], ['paired', 'Paired — one animal per row'], ['sd', 'Already averaged: mean, SD, N'], ['sem', 'Already averaged: mean, SEM, N']] as const).map(([v, l]) => (
                  <button key={v} className={entry === v ? 'on' : ''} onClick={() => setEntry(v)}>{l}</button>
                ))}
              </div>
            </div>
          )}
          {!sample && (kind === 'xy' || kind === 'grouped' || kind === 'nested') && (
            <div className="nx-q">
              <span className="nx-label">{kind === 'nested' ? 'Animals per group' : 'Replicates per point'}</span>
              <div className="nx-stepper">
                <button onClick={() => setReps((r) => Math.max(1, r - 1))}>−</button><span>{reps}</span><button onClick={() => setReps((r) => Math.min(50, r + 1))}>+</button>
              </div>
              {kind === 'grouped' && <label className="nx-toggle"><input type="checkbox" checked={rm} onChange={(e) => setRm(e.target.checked)} /> the same animals in every row (repeated measures)</label>}
            </div>
          )}
          <div className="nx-go">
            <span className="muted small">{cur.title}{sample ? ` — example: ${EX_NAME[kind]}` : ''}.</span><Tip>Double-click a card to start straight away.</Tip>
            <button onClick={onClose}>Cancel</button>
            <button className="primary" onClick={() => make()}>Start experiment</button>
          </div>
        </div>
      </div>
    </div>
  );
}
