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

/** `left` is the left edge of the menu that opened this submenu: where there is no room on the right, it opens on that side. */
function Menu({ x, y, items, onClose, left }: { x: number; y: number; items: MenuItem[]; onClose: () => void; left?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [openSub, setOpenSub] = useState<{ i: number; x: number; y: number; left: number } | null>(null);
  const show = (i: number, el: HTMLElement) => { const r = el.getBoundingClientRect(), m = ref.current!.getBoundingClientRect(); setOpenSub({ i, x: m.right - 4, y: r.top - 5, left: m.left }); };
  // keep the menu on screen
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    // the size without the opening animation (getBoundingClientRect would give the scaled-down one)
    const r = { width: el.offsetWidth, height: el.offsetHeight };
    const nx = x + r.width > window.innerWidth - 6 ? Math.max(6, left !== undefined ? left - r.width + 4 : x - r.width) : x;
    const ny = y + r.height > window.innerHeight - 6 ? Math.max(6, window.innerHeight - r.height - 6) : y;
    setPos({ x: nx, y: ny });
  }, [x, y, left]);
  return (
    <div ref={ref} className="ctx-menu" style={{ left: pos.x, top: pos.y }} role="menu" onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) => {
        if (it === 'sep') return <div key={i} className="ctx-sep" />;
        if ('heading' in it) return <div key={i} className="ctx-head">{it.heading}</div>;
        if ('swatches' in it) return (
          <div key={i} className="ctx-swatches" onMouseEnter={() => setOpenSub(null)}>
            {it.label && <span className="ctx-sw-label">{it.label}</span>}
            <div>
              {it.swatches.map((c) => <button key={c} title={c} className={it.current?.toLowerCase() === c.toLowerCase() ? 'on' : ''} style={{ background: c }} onClick={() => { it.onPick(c); onClose(); }} />)}
              {it.onCustom && <button className="ctx-sw-more" title="Other colour…" onClick={() => { it.onCustom!(); onClose(); }}>…</button>}
            </div>
          </div>
        );
        if ('submenu' in it) return (
          <button key={i} className={`ctx-item${openSub?.i === i ? ' active' : ''}`} disabled={it.disabled} role="menuitem"
            aria-haspopup="menu" aria-expanded={openSub?.i === i} onMouseEnter={(e) => show(i, e.currentTarget)}
            onClick={(e) => show(i, e.currentTarget)}>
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
      {openSub && (() => { const it = items[openSub.i]; return it !== 'sep' && 'submenu' in it
        // drawn in the page itself: inside this menu it would be cut off at the menu's edge (its blur makes it a frame of its own)
        ? createPortal(<Menu key={openSub.i} x={openSub.x} y={openSub.y} left={openSub.left} items={it.submenu} onClose={onClose} />, document.body) : null; })()}
    </div>
  );
}

export function ContextMenuHost() {
  const [open, setOpen] = useState<Open>(null);
  useEffect(() => { setter = setOpen; return () => { setter = null; }; }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return; if ((e.type === 'mousedown' || e.type === 'wheel') && (e.target as HTMLElement).closest?.('.ctx-menu')) return; setOpen(null); };
    const t = setTimeout(() => { window.addEventListener('mousedown', close); window.addEventListener('keydown', close); window.addEventListener('blur', close); window.addEventListener('resize', close); window.addEventListener('wheel', close, { passive: true }); }, 0);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); window.removeEventListener('blur', close); window.removeEventListener('resize', close); window.removeEventListener('wheel', close); };
  }, [open]);
  if (!open) return null;
  return createPortal(<Menu x={open.x} y={open.y} items={open.items} onClose={() => setOpen(null)} />, document.body);
}

/** a shortcut written for this computer: ⌘ on a Mac, Ctrl elsewhere */
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const key = (s: string) => (isMac ? s : s.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+'));
