// The new look, in one place: the soft background in the colours of the open graph, the drop of glass that glides under the cursor,
// the light that follows it, and the movement from a card on Home into its experiment. Styles: look.css.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { Sheet } from './types';
import { groupColor, paletteColors } from './palettes';
import { seriesNames } from './model/extract';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');

/** Up to three colours of this graph, for the light behind the glass. Near white, near black and grey say little there, so they are left out. */
function colours(s: Sheet | null): string[] {
  const usual = ['#7aa7e8', '#d9b36a', '#b79bd8']; if (!s) return usual;
  let all: string[] = [];
  try { const n = seriesNames(s.data); all = n.length ? n.map((x, i) => groupColor(s.graph.palette, s.graph.colorOverrides ?? {}, x, i)) : paletteColors(s.graph.palette); } catch { /* the usual ones */ }
  const lively = all.filter((c) => { const m = /^#(..)(..)(..)/.exec(c); if (!m) return false; const v = m.slice(1).map((h) => parseInt(h, 16)), hi = Math.max(...v), lo = Math.min(...v); return hi - lo > 40 && hi > 60; });
  const u = [...new Set(lively)]; if (!u.length) return ['#9fb0c8', '#c3c8d2', '#a9b7c4'];
  return [u[0], u[Math.floor(u.length / 2)] ?? u[0], u[u.length - 1]];
}
export function Ground({ sheet }: { sheet: Sheet | null }) {
  const c = colours(sheet);
  return <div className="ground" aria-hidden="true">{c.map((x, i) => <i key={i} style={{ backgroundColor: x }} />)}</div>;
}

/** Glass surfaces that carry the light and the drop, and the things in them that it goes to. */
const GLASS = '.ltools .fcap, .test-list, .quick, .sym-pick, .toolbar .capsule, .cmd-launch, .sidebar, .dropmenu, .ctx-menu, .cmd-list, .pane-switch, .segmented, .canvas-toolbar, .fp-tabs, .home-side, .exp-head, .con-head, .modal-foot, .look-panel, .toolbar';
const ITEMS = 'button, .exp-item, .nav-item, .ctx-item, .cmd-item, .recent-item, .dm-check';
const NOT = '.primary, .on, .current, .tip-q, .big, .danger, .wbtns *, .swatch, .ctx-swatches *, .cmd-launch, .vt-add';

export function useGlassCursor() {
  // windows, menus and panels that are closed go back to where they came from: what React has just taken away is shown a moment longer, as a picture
  useEffect(() => {
    const LEAVE = '.modal-bg, .cmd-bg, .dropmenu, .ctx-menu, .toast, .inspector:not(.docked)', o = new MutationObserver((ms) => {
      if (still() || document.hidden) return;
      for (const m of ms) for (const n of m.removedNodes) {
        const e = n as HTMLElement; if (e.nodeType !== 1 || !e.matches(LEAVE) || e.dataset.ghost || e.isConnected || !(m.target as Element).isConnected) continue;
        // the same window drawn anew is not a window that closed
        if ([...m.addedNodes].some((a) => (a as Element).matches?.(LEAVE)) || (e.matches('.toast') && document.querySelector('.toast'))) continue;
        const inside = e.matches('.modal-bg, .cmd-bg, .toast'), at = inside ? document.body : (m.target as HTMLElement); e.dataset.ghost = '1'; e.setAttribute('aria-hidden', 'true'); e.inert = true; e.style.pointerEvents = 'none'; at.append(e);
        const box = (inside && !e.matches('.toast') ? e.firstElementChild : e) as HTMLElement | null, gone = () => e.remove(); e.getAnimations({ subtree: true }).forEach((a) => a.cancel()); e.style.animation = 'none'; if (box) box.style.animation = 'none';
        if (inside && box !== e) e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, easing: 'ease', fill: 'forwards' });
        const last = box?.animate(e.matches('.toast') ? [{ opacity: 1, transform: 'translate(-50%, 0)' }, { opacity: 0, transform: 'translate(-50%, 26px) scale(0.8)' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${inside ? 0.5 : 0.86})` }], { duration: 230, easing: 'cubic-bezier(.4,0,.7,.2)', fill: 'forwards' }); if (last) last.finished.then(gone, gone); else gone();
      }
    });
    o.observe(document.body, { childList: true, subtree: true }); return () => o.disconnect();
  }, []);
  // windows grow out of the place that was clicked
  useEffect(() => { const at = (e: PointerEvent) => { const r = document.documentElement.style; r.setProperty('--from-x', `${e.clientX}px`); r.setProperty('--from-y', `${e.clientY}px`); }, key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey) { document.documentElement.style.removeProperty('--from-x'); document.documentElement.style.removeProperty('--from-y'); } }; document.addEventListener('pointerdown', at, { capture: true, passive: true }); document.addEventListener('keydown', key, true); return () => { document.removeEventListener('pointerdown', at, true); document.removeEventListener('keydown', key, true); }; }, []);
  useEffect(() => {
    let box: HTMLElement | null = null, drop: HTMLElement | null = null, light: HTMLElement | null = null, at: Element | null = null;
    const make = (c: string) => { const d = document.createElement('div'); d.className = c; d.setAttribute('aria-hidden', 'true'); return d; };
    const away = () => { at = null; drop?.classList.remove('here'); };
    const leave = () => { away(); light?.classList.remove('here'); const [d, l] = [drop, light]; box = drop = light = null; setTimeout(() => { d?.remove(); l?.remove(); }, 260); };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.buttons) return;
      const t = e.target as Element; if (!t.closest) return; const g = t.closest<HTMLElement>(GLASS);
      if (g !== box || (g && !drop?.isConnected)) { if (box) leave(); if (!g || document.documentElement.classList.contains('calm')) return; box = g; g.classList.add('glide'); light = make('glide-light'); drop = make('glide-drop'); g.append(light, drop); void drop.offsetWidth; light.classList.add('here'); }
      if (!box || !drop || !light) return;
      const r = box.getBoundingClientRect(), z = r.width / (box.offsetWidth || 1) || 1, x0 = r.left + box.clientLeft * z, y0 = r.top + box.clientTop * z;
      light.style.transform = `translate(${(e.clientX - x0) / z + box.scrollLeft}px, ${(e.clientY - y0) / z + box.scrollTop}px)`;
      const i = t.closest(ITEMS), ok = i && box.contains(i) && !i.matches(NOT) && !(i as HTMLButtonElement).disabled ? i : null;
      if (ok === at) return; const first = !at || !drop.classList.contains('here'); at = ok; if (!ok) { away(); return; }
      const q = ok.getBoundingClientRect(); if (first) drop.style.transition = 'opacity 140ms ease'; else drop.style.transition = '';
      drop.style.transform = `translate(${(q.left - x0) / z + box.scrollLeft}px, ${(q.top - y0) / z + box.scrollTop}px)`; drop.style.width = `${q.width / z}px`; drop.style.height = `${q.height / z}px`;
      drop.style.borderRadius = `${Math.min(parseFloat(getComputedStyle(ok).borderRadius) || 8, q.height / z / 2)}px`; void drop.offsetWidth; drop.classList.add('here');
    };
    const out = (e: PointerEvent) => { if (!e.relatedTarget) leave(); };
    document.addEventListener('pointermove', move, { passive: true }); document.addEventListener('pointerout', out); document.addEventListener('pointerup', away); document.addEventListener('scroll', away, { capture: true, passive: true });
    return () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerout', out); document.removeEventListener('pointerup', away); document.removeEventListener('scroll', away, true); leave(); };
  }, []);
}

/** Changes the screen so that `from` grows into the graph that comes (or the graph goes back into `from`). Without movement when that is switched off. */
export function openInto(from: Element | null, change: () => void, back = false) {
  const go = (document as any).startViewTransition?.bind(document);
  if (!go || still()) { change(); return; }
  const name = (e: Element | null | undefined, on: boolean) => { if (e) (e as HTMLElement).style.viewTransitionName = on ? 'opening' : ''; };
  const paper = () => document.querySelector('.exp-right .canvas .paper');
  const a = back ? paper() : from; if (!a) { change(); return; } name(a, true);
  let b: Element | null | undefined;
  const v = go(async () => { flushSync(change); name(a, false); await new Promise((r) => setTimeout(r, 40)); b = back ? document.querySelector('.tpl.last .thumb') : paper(); name(b, true); });
  v.finished.finally(() => name(b, false)).catch(() => {});
}

/** Cards in a column that open, close, come, go and change places with the spring: a card grows from the height it had, and the others make room. Each has a data-card name. */
/** `when`: look only when this changes (a long list is not measured each time something else is drawn). */
export function useSpringCards(box: RefObject<HTMLElement>, when?: string) {
  const was = useRef<Map<string, { top: number; height: number }> | null>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const cards = [...el.querySelectorAll<HTMLElement>(':scope > [data-card]')], y0 = el.getBoundingClientRect().top, old = was.current;
    // where everything will stand, without the movements that are still going on (those start again from where they are now)
    const shown = new Map(cards.map((c) => { const r = c.getBoundingClientRect(); return [c.dataset.card!, { top: r.top - y0, height: r.height, moving: c.getAnimations().some((a) => a.id === 'card') }]; }));
    cards.forEach((c) => c.getAnimations().forEach((a) => { if (a.id === 'card') a.cancel(); }));
    const now = new Map(cards.map((c) => [c.dataset.card!, { top: c.offsetTop - el.offsetTop, height: c.offsetHeight }])); was.current = now;
    if (!old || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm')) return;
    const ease = getComputedStyle(document.documentElement).getPropertyValue('--settle').trim() || 'ease-out', order = (m: Map<string, unknown>) => [...m.keys()].join('|'), moved = order(old) !== order(now); let gain = 0; // how far the cards above are still from their height
    cards.forEach((c) => {
      const id = c.dataset.card!, n = now.get(id)!, s = shown.get(id)!, o = s.moving ? s : old.get(id); if (!o) return;
      const from = Math.abs(o.height - n.height) > 3 ? o.height : n.height, shift = moved ? o.top - (n.top + gain) : 0; gain += from - n.height;
      if (from === n.height && Math.abs(shift) < 2) return;
      const a = c.animate([{ height: `${from}px`, overflow: 'clip', transform: `translateY(${shift}px)` }, { height: `${n.height}px`, overflow: 'clip', transform: 'none' }], { duration: 520, easing: ease }); a.id = 'card';
    });
  }, when === undefined ? undefined : [when]); // eslint-disable-line react-hooks/exhaustive-deps
}
