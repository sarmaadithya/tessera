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
  // On the way to an open submenu the mouse crosses other items: they wait a moment, so the submenu doesn't close under the pointer.
  const wait = useRef<number | undefined>(undefined), last = useRef({ x: 0, was: 0 });
  useEffect(() => () => window.clearTimeout(wait.current), []);
  const over = (e: React.MouseEvent, then: () => void) => {
    window.clearTimeout(wait.current);
    if (!openSub) { then(); return; }
    const right = document.querySelectorAll('.ctx-menu').item(document.querySelectorAll('.ctx-menu').length - 1).getBoundingClientRect().left > openSub.left;
    const toward = right ? e.clientX > last.current.was : e.clientX < last.current.was;
    wait.current = window.setTimeout(then, toward ? 320 : 60);
  };
  useEffect(() => { const el = ref.current, back = () => setOpenSub(null); el?.addEventListener('ctx-back', back); return () => el?.removeEventListener('ctx-back', back); }, []);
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
    <div ref={ref} className="ctx-menu" style={{ left: pos.x, top: pos.y }} role="menu" onContextMenu={(e) => e.preventDefault()}
      onMouseMove={(e) => { if (Math.abs(e.clientX - last.current.x) > 2) last.current = { x: e.clientX, was: last.current.x }; }}>
      {items.map((it, i) => {
        if (it === 'sep') return <div key={i} className="ctx-sep" />;
        if ('heading' in it) return <div key={i} className="ctx-head">{it.heading}</div>;
        if ('swatches' in it) return (
          <div key={i} className="ctx-swatches" onMouseEnter={(e) => over(e, () => setOpenSub(null))}>
            {it.label && <span className="ctx-sw-label">{it.label}</span>}
            <div>
              {it.swatches.map((c) => <button key={c} title={c} className={it.current?.toLowerCase() === c.toLowerCase() ? 'on' : ''} style={{ background: c }} onClick={() => { it.onPick(c); onClose(); }} />)}
              {it.onCustom && <button className="ctx-sw-more" title="Other colour…" onClick={() => { it.onCustom!(); onClose(); }}>…</button>}
            </div>
          </div>
        );
        if ('submenu' in it) return (
          <button key={i} className={`ctx-item${openSub?.i === i ? ' active' : ''}`} disabled={it.disabled} role="menuitem"
            aria-haspopup="menu" aria-expanded={openSub?.i === i} onMouseEnter={(e) => { const el = e.currentTarget; if (openSub?.i === i) window.clearTimeout(wait.current); else over(e, () => show(i, el)); }}
            onClick={(e) => show(i, e.currentTarget)}>
            <span>{it.label}</span><span className="ctx-arrow">›</span>
          </button>
        );
        return (
          <button key={i} className={`ctx-item${it.danger ? ' danger' : ''}`} disabled={it.disabled} role="menuitem" title={it.hint}
            onMouseEnter={(e) => over(e, () => setOpenSub(null))}
            onClick={() => { onClose(); it.onClick(); }}>
            <span>{it.checked !== undefined && <span className="ctx-check">{it.checked ? '✓' : ''}</span>}{it.label}</span>
            {it.shortcut && <span className="ctx-short">{it.shortcut}</span>}
          </button>
        );
      })}
      {openSub && (() => { const it = items[openSub.i]; return it !== 'sep' && 'submenu' in it
        // drawn in the page itself: inside this menu it would be cut off at the menu's edge (its blur makes it a frame of its own)
        ? createPortal(<div onMouseEnter={() => window.clearTimeout(wait.current)}><Menu key={openSub.i} x={openSub.x} y={openSub.y} left={openSub.left} items={it.submenu} onClose={onClose} /></div>, document.body) : null; })()}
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
  // the arrow keys, Enter and the first letter of an item work in the menu that is on top
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      const menus = [...document.querySelectorAll<HTMLElement>('.ctx-menu')], m = menus[menus.length - 1];
      if (!m || e.metaKey || e.ctrlKey || e.altKey || e.key === 'Escape') return;
      const its = [...m.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], at = its.indexOf(document.activeElement as HTMLButtonElement);
      const go = (b?: HTMLElement | null) => b?.focus({ preventScroll: false });
      if (e.key === 'ArrowDown') go(its[(at + 1) % its.length]);
      else if (e.key === 'ArrowUp') go(its[at <= 0 ? its.length - 1 : at - 1]);
      else if (e.key === 'Home') go(its[0]);
      else if (e.key === 'End') go(its[its.length - 1]);
      else if (e.key === 'ArrowRight' || ((e.key === 'Enter' || e.key === ' ') && its[at]?.getAttribute('aria-haspopup'))) {
        if (its[at]?.getAttribute('aria-haspopup')) { its[at].click(); setTimeout(() => { const all = document.querySelectorAll('.ctx-menu'); if (all.length > menus.length) go(all[all.length - 1].querySelector<HTMLElement>('button:not(:disabled)')); }, 30); }
        else if (its[at]?.closest('.ctx-swatches')) go(its[at + 1]);
      } else if (e.key === 'ArrowLeft') {
        if (menus.length > 1) { const up = menus[menus.length - 2]; go(up.querySelector<HTMLElement>('.ctx-item.active')); up.dispatchEvent(new Event('ctx-back')); }
        else if (its[at]?.closest('.ctx-swatches')) go(its[at - 1]);
      } else if (e.key === 'Enter' || e.key === ' ') { if (at >= 0) { e.stopPropagation(); return; } } // the focused item is pressed
      else if (e.key.length === 1) { const k = e.key.toLowerCase(), hit = [...its.slice(at + 1), ...its.slice(0, at + 1)].find((b) => b.classList.contains('ctx-item') && (b.textContent ?? '').replace('✓', '').trim().toLowerCase().startsWith(k)); go(hit); }
      else if (e.key !== 'Tab') return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); setTimeout(() => { if (before?.isConnected && before !== document.body && (!document.activeElement || document.activeElement === document.body)) before.focus({ preventScroll: true }); }, 0); };
  }, [open]);
  if (!open) return null;
  return createPortal(<Menu x={open.x} y={open.y} items={open.items} onClose={() => setOpen(null)} />, document.body);
}

/** a shortcut written for this computer: ⌘ on a Mac, Ctrl elsewhere */
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const key = (s: string) => (isMac ? s : s.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+'));
