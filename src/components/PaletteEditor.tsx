// Make or edit a colour palette: pick each colour, reorder, paste hex codes, and save it to the palette library.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Palette } from '../palettes';

interface Props {
  start: Palette | null; // palette being edited, or null for a new one
  seed: string[]; // colours to begin a new palette with
  existing: string[]; // labels already in use
  onSave: (p: Palette) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const norm = (h: string) => { const m = HEX.exec(h.trim()); if (!m) return null; const x = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]; return '#' + x.toLowerCase(); };

export default function PaletteEditor({ start, seed, existing, onSave, onDelete, onClose }: Props) {
  const [label, setLabel] = useState(start?.label ?? 'My palette');
  const [colors, setColors] = useState<string[]>(start?.colors ?? seed.slice(0, 6));
  const [paste, setPaste] = useState('');
  const set = (i: number, c: string) => setColors((cs) => cs.map((x, k) => (k === i ? c : x)));
  const move = (i: number, d: number) => setColors((cs) => { const o = [...cs]; const j = i + d; if (j < 0 || j >= o.length) return o; [o[i], o[j]] = [o[j], o[i]]; return o; });
  const fromPaste = () => {
    const found = (paste.match(/#?[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []).map(norm).filter(Boolean) as string[];
    if (found.length) { setColors(found); setPaste(''); }
  };
  const clash = !start && existing.includes(label.trim());
  return createPortal(
    <div className="modal-bg" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal small-modal palette-editor" onClick={(e) => e.stopPropagation()}>
        <h3>{start ? 'Edit palette' : 'New colour palette'}</h3>
        <label className="fp-row"><span>Name</span><input value={label} onChange={(e) => setLabel(e.target.value)} autoFocus /></label>
        <div className="pe-strip">{colors.map((c, i) => <i key={i} style={{ background: c }} />)}</div>
        <div className="pe-list">
          {colors.map((c, i) => (
            <div key={i} className="pe-row">
              <span className="pe-n">{i + 1}</span>
              <input type="color" value={c} onChange={(e) => set(i, e.target.value)} />
              <input className="mono" defaultValue={c} key={c} onBlur={(e) => { const n = norm(e.target.value); if (n) set(i, n); else e.target.value = c; }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <button title="Move up" onClick={() => move(i, -1)}>↑</button>
              <button title="Move down" onClick={() => move(i, 1)}>↓</button>
              <button title="Remove" disabled={colors.length < 2} onClick={() => setColors((cs) => cs.filter((_, k) => k !== i))}>×</button>
            </div>
          ))}
        </div>
        <div className="row-btns">
          <button onClick={() => setColors((cs) => [...cs, cs[cs.length - 1] ?? '#888888'])}>＋ Add colour</button>
          <button onClick={() => setColors((cs) => [...cs].reverse())}>Reverse</button>
        </div>
        <label className="fp-row pe-paste"><span>Paste hex codes</span>
          <span className="colorrow"><input placeholder="#1b9aaa, #ef476f, …" value={paste} onChange={(e) => setPaste(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && fromPaste()} /><button onClick={fromPaste}>Use</button></span>
        </label>
        {clash && <p className="small" style={{ color: 'var(--bad)' }}>A palette with this name already exists — choose another name.</p>}
        <div className="wbtns">
          {onDelete && <button className="link danger" onClick={onDelete}>Delete palette</button>}
          <span style={{ flex: 1 }} />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!label.trim() || clash || !colors.length}
            onClick={() => onSave({ name: start?.name ?? `user_${Date.now().toString(36)}`, label: label.trim(), colors, kind: 'user' })}>Save palette</button>
        </div>
      </div>
    </div>, document.body);
}
