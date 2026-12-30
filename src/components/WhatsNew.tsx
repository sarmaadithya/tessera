// What's new: opens by itself the first time a new version runs, and from the Help menu.
import changelog from '../../CHANGELOG.md?raw';
import { since, versions, type NoteBlock } from '../model/notes';
import { tourSeen } from './Tour';
declare const __TESSERA_VERSION__: string;

const KEY = 'tessera.lastVersion';
/** The version that ran before this one, once after each update; null when there is nothing to tell. */
export function justUpdated(): { from: string | null } | null {
  try {
    const last = localStorage.getItem(KEY);
    localStorage.setItem(KEY, __TESSERA_VERSION__);
    if (last === __TESSERA_VERSION__) return null;
    if (!last && !tourSeen()) return null; // a first installation, not an update
    return since(changelog, __TESSERA_VERSION__, last).length ? { from: last } : null;
  } catch { return null; }
}

export function Notes({ blocks }: { blocks: NoteBlock[] }) {
  return <div className="notes">{blocks.map((b, i) => {
    const t = b.text.map((s, j) => (j % 2 ? <b key={j}>{s}</b> : s));
    return b.kind === 'h' ? <h4 key={i}>{t}</h4> : <p key={i} className={b.kind}>{t}</p>;
  })}</div>;
}

export default function WhatsNew({ from, all, onGuide, onClose }: { from: string | null; /** opened from the menu: earlier versions too */ all?: boolean; onGuide: () => void; onClose: () => void }) {
  const list = all ? versions(changelog) : since(changelog, __TESSERA_VERSION__, from);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal whatsnew" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="What’s new in Tessera">
        <h3>What’s new in Tessera {__TESSERA_VERSION__}</h3>
        <div className="wn-body">{list.map((v, i) => (
          i === 0 ? <Notes key={v.version} blocks={v.blocks} /> : <details key={v.version}><summary>Version {v.version}</summary><Notes blocks={v.blocks} /></details>))}</div>
        <div className="modal-foot"><button onClick={onGuide}>Open the user guide</button><button className="primary" autoFocus onClick={onClose}>Continue</button></div>
      </div>
    </div>
  );
}
