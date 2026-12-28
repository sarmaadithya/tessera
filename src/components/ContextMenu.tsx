// Right-click (two-finger click) menus. Anything can open one with openContextMenu(x, y, items); a single
// <ContextMenuHost /> in the app draws it. Items can open submenus or show a row of colour swatches.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type MenuItem =
  | { label: string; onClick: () => void; shortcut?: string; disabled?: boolean; danger?: boolean; checked?: boolean; hint?: string }
  | { label: string; submenu: MenuItem[]; disabled?: boolean }
  | { swatches: string[]; onPick: (c: string) => void; current?: string; label?: string; onCustom?: () => void }
  | { heading: string }
  | 'sep';

type Open = { x: number; y: number; items: MenuItem[] } | null;
let setter: ((o: Open) => void) | null = null;

export function openContextMenu(x: number, y: number, items: MenuItem[]) {
  // drop leading, trailing and doubled separators left by conditional items
  const clean = items.filter((it, i, a) => it !== 'sep' || (i > 0 && i < a.length - 1 && a[i - 1] !== 'sep'));
  setter?.({ x, y, items: clean });
}
export const closeContextMenu = () => setter?.(null);

function Menu({ x, y, items, onClose, sub }: { x: number; y: number; items: MenuItem[]; onClose: () => void; sub?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [openSub, setOpenSub] = useState<{ i: number; x: number; y: number } | null>(null);
  // keep the menu on screen
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = x + r.width > window.innerWidth - 6 ? Math.max(6, sub ? x - r.width - 200 : x - r.width) : x;
    const ny = y + r.height > window.innerHeight - 6 ? Math.max(6, window.innerHeight - r.height - 6) : y;
    setPos({ x: nx, y: ny });
  }, [x, y, sub]);
  return (
    <div ref={ref} className="ctx-menu" style={{ left: pos.x, top: pos.y }} role="menu" onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) => {
        if (it === 'sep') return <div key={i} className="ctx-sep" />;
        if ('heading' in it) return <div key={i} className="ctx-head">{it.heading}</div>;
        if ('swatches' in it) return (
          <div key={i} className="ctx-swatches">
            {it.label && <span className="ctx-sw-label">{it.label}</span>}
            <div>
              {it.swatches.map((c) => <button key={c} title={c} className={it.current?.toLowerCase() === c.toLowerCase() ? 'on' : ''} style={{ background: c }} onClick={() => { it.onPick(c); onClose(); }} />)}
              {it.onCustom && <button className="ctx-sw-more" title="Other colour…" onClick={() => { it.onCustom!(); onClose(); }}>…</button>}
            </div>
          </div>
        );
        if ('submenu' in it) return (
          <button key={i} className={`ctx-item${openSub?.i === i ? ' active' : ''}`} disabled={it.disabled} role="menuitem"
            onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOpenSub({ i, x: r.right - 2, y: r.top - 5 }); }}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOpenSub({ i, x: r.right - 2, y: r.top - 5 }); }}>
            <span>{it.label}</span><span className="ctx-arrow">›</span>
          </button>
        );
        return (
          <button key={i} className={`ctx-item${it.danger ? ' danger' : ''}`} disabled={it.disabled} role="menuitem" title={it.hint}
            onMouseEnter={() => setOpenSub(null)}
            onClick={() => { onClose(); it.onClick(); }}>
            <span>{it.checked !== undefined && <span className="ctx-check">{it.checked ? '✓' : ''}</span>}{it.label}</span>
            {it.shortcut && <span className="ctx-short">{it.shortcut}</span>}
          </button>
        );
      })}
      {openSub && (() => { const it = items[openSub.i]; return it !== 'sep' && 'submenu' in it ? <Menu x={openSub.x} y={openSub.y} items={it.submenu} onClose={onClose} sub /> : null; })()}
    </div>
  );
}

export function ContextMenuHost() {
  const [open, setOpen] = useState<Open>(null);
  useEffect(() => { setter = setOpen; return () => { setter = null; }; }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return; if (e.type === 'mousedown' && (e.target as HTMLElement).closest?.('.ctx-menu')) return; setOpen(null); };
    const t = setTimeout(() => { window.addEventListener('mousedown', close); window.addEventListener('keydown', close); window.addEventListener('blur', close); window.addEventListener('resize', close); window.addEventListener('wheel', close, { passive: true }); }, 0);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); window.removeEventListener('blur', close); window.removeEventListener('resize', close); window.removeEventListener('wheel', close); };
  }, [open]);
  if (!open) return null;
  return createPortal(<Menu x={open.x} y={open.y} items={open.items} onClose={() => setOpen(null)} />, document.body);
}

/** a shortcut written for this computer: ⌘ on a Mac, Ctrl elsewhere */
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const key = (s: string) => (isMac ? s : s.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+'));
