// Acknowledgements: R and every bundled R package, the JavaScript libraries, colour palettes and statistical methods
// Tessera relies on. The list is generated from what ships (scripts/acknowledgements.mjs → src/acknowledgements.json).
import { useEffect, useMemo, useState } from 'react';
import { rCall } from '../engine';
import data from '../acknowledgements.json';
import licences from '../../THIRD_PARTY_LICENSES.txt?raw';

interface Entry { name: string; version?: string; license?: string; authors?: string | null; copyright?: string | null; url?: string | null; title?: string; cite?: string[]; ownCitation?: boolean }

// in the desktop app, window.open hands web links to the system browser
const open = (url?: string | null) => { if (url && /^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); };

function Table({ rows, who }: { rows: Entry[]; who: (e: Entry) => string }) {
  return (
    <table className="ack-table">
      <thead><tr><th>Name</th><th>Version</th><th>Authors</th><th>Licence</th></tr></thead>
      <tbody>
        {rows.map((e) => (
          <tr key={`${e.name}@${e.version}`}>
            <td>{e.url ? <a href={e.url} onClick={(ev) => { ev.preventDefault(); open(e.url); }}>{e.name}</a> : e.name}{e.title && <div className="muted small">{e.title}</div>}
              {e.cite && <details className="ack-cite"><summary>How to cite{e.ownCitation ? ' (from the package)' : ''}</summary>{e.cite.map((c) => <p key={c}>{c}</p>)}</details>}</td>
            <td className="mono">{e.version}</td>
            <td>{who(e)}</td>
            <td>{e.license}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Acknowledgements({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  // the R this copy of Tessera actually runs (the list below comes from one build; the other may bundle slightly different versions)
  const [rv, setRv] = useState<string | null>(null);
  useEffect(() => { rCall<{ r_version?: string }>('info').then((i) => setRv(i?.r_version?.match(/\d+\.\d+\.\d+/)?.[0] ?? null)).catch(() => {}); }, []);
  const match = (e: Entry) => !q || `${e.name} ${e.authors ?? ''} ${e.copyright ?? ''} ${e.license ?? ''} ${e.title ?? ''}`.toLowerCase().includes(q.toLowerCase());
  const r = useMemo(() => (data.rPackages as Entry[]).filter(match), [q]);
  const js = useMemo(() => (data.js as Entry[]).filter(match), [q]);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal ack" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Acknowledgements">
        <div className="ack-head">
          <h3>Acknowledgements</h3>
          <input type="search" placeholder="Search packages, authors, licences" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={onClose}>Close</button>
        </div>
        <div className="ack-body">
          <p>
            Tessera is made by Adithya Sarma, with Claude (Anthropic’s AI model) as a contributor to the code. It is free software (GPL-3.0-or-later) and stands on the work of many people. Every analysis runs in{' '}
            <a href={data.r.url} onClick={(e) => { e.preventDefault(); open(data.r.url); }}>R</a>{rv ? ` ${rv}` : ''} ({data.r.authors}, {data.r.license}),
            with the R packages below. The app is built with Electron {data.electron.version} ({data.electron.license}; {data.electron.note}). Thank you to all of them.
          </p>
          <p className="ack-cite-r"><b>How to cite R:</b> {data.r.cite}</p>

          <h4>R packages ({r.length})</h4>
          <p className="muted small">Versions as bundled for Tessera {data.tessera}; the macOS, Windows and Linux apps can carry slightly different versions of the same packages (each lists its own in R/R-PACKAGE-LICENSES.txt).</p>
          <Table rows={r} who={(e) => e.authors ?? ''} />

          <h4>JavaScript libraries ({js.length})</h4>
          <Table rows={js} who={(e) => e.copyright ?? e.authors ?? ''} />

          {!q && (<>
            <h4>Voice control (trial)</h4>
            <ul className="ack-list">{data.voice.map((p) => <li key={p.name}><b>{p.name}</b>: {p.credit} <a href={p.url} onClick={(e) => { e.preventDefault(); open(p.url); }}>{p.url.replace(/^https?:\/\//, '')}</a></li>)}</ul>
            <h4>Colour palettes</h4>
            <ul className="ack-list">{data.palettes.map((p) => <li key={p.name}><b>{p.name}</b>: {p.credit}{(p as any).required ? ' (attribution required by the ColorBrewer licence)' : ''} <a href={p.url} onClick={(e) => { e.preventDefault(); open(p.url); }}>{p.url.replace(/^https?:\/\//, '')}</a></li>)}</ul>
            <h4>Statistical methods</h4>
            <ul className="ack-list">{data.methods.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="muted small">The lab icons in the figure editor were drawn for Tessera.</p>
            <details className="ack-licences"><summary>Full licence texts of the JavaScript libraries</summary><pre>{licences}</pre></details>
            <p className="muted small">R and every R package ship their own licence files with the app (R/COPYING, R/share/licenses, R/R-PACKAGE-LICENSES.txt and each package folder); Electron’s, Chromium’s and Node.js’s are in LICENSE.electron.txt and LICENSES.chromium.html.</p>
          </>)}
        </div>
      </div>
    </div>
  );
}
