// Graphs change shape on the screen: when bars become boxes, violins or dots, each group's old shape stretches into the new one
// and the brackets are drawn again. Only the graph on the canvas moves; pictures, exports and figures are not touched by this.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
const spring = () => getComputedStyle(document.documentElement).getPropertyValue('--spring').trim() || 'ease-out';
interface Shape { node: SVGElement; box: DOMRect }
export interface Before { shapes: Map<string, Shape>; whole: SVGSVGElement; box: string }

/** The body of a group: its bar, box or violin; for dots the line at the middle. */
function body(g: Element): SVGElement[] {
  const all = [...g.querySelectorAll<SVGGraphicsElement>(':scope > rect, :scope > path, :scope > line, :scope > g:not([data-point]) > rect, :scope > g:not([data-point]) > path, :scope > g:not([data-point]) > line')]
    .filter((n) => n.getAttribute('fill') !== 'transparent' && !(n.getAttribute('stroke') === '#2f7cf6') && !n.closest('[data-point]') && !n.hasAttribute('data-ghost'));
  const solid = all.filter((n) => n.tagName !== 'line'); return solid.length ? solid : all.slice(-1);
}
const union = (n: SVGElement[]) => { const b = n.map((x) => (x as SVGGraphicsElement).getBBox()); const x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y)); return new DOMRect(x, y, Math.max(...b.map((r) => r.x + r.width)) - x, Math.max(...b.map((r) => r.y + r.height)) - y); };

/** The graph as it stands now, just before it changes. */
export function before(svg: SVGSVGElement | null | undefined): Before | null {
  if (!svg || still()) return null;
  const shapes = new Map<string, Shape>(), bars = svg.querySelectorAll('[data-bar]');
  if (bars.length <= 60) bars.forEach((g) => { const b = body(g); if (!b.length) return; const box = union(b), h = document.createElementNS('http://www.w3.org/2000/svg', 'g'); b.forEach((n) => h.append(n.cloneNode(true))); shapes.set(g.getAttribute('data-bar')!, { node: h, box }); });
  return { shapes, whole: svg.cloneNode(true) as SVGSVGElement, box: svg.getAttribute('viewBox') ?? '' };
}
const to = (from: DOMRect, into: DOMRect) => { const sx = Math.max(from.width, 1) / Math.max(into.width, 1), sy = Math.max(from.height, 1) / Math.max(into.height, 1); return `translate(${from.x + from.width / 2}px, ${from.y + from.height / 2}px) scale(${sx}, ${sy}) translate(${-(into.x + into.width / 2)}px, ${-(into.y + into.height / 2)}px)`; };

/** Moves from `b` to the graph that stands there now. */
export function after(svg: SVGSVGElement | null | undefined, b: Before | null) {
  if (!svg || !b || still()) return;
  const bars = [...svg.querySelectorAll('[data-bar]')], same = bars.length > 0 && bars.length === b.shapes.size && bars.every((g) => b.shapes.has(g.getAttribute('data-bar')!));
  const paper = svg.parentElement;
  if (!same) { // another kind of picture: the old one fades into it
    if (!paper) return; const o = b.whole; o.setAttribute('aria-hidden', 'true'); o.dataset.ghost = '1'; Object.assign(o.style, { position: 'absolute', pointerEvents: 'none' }); const r = svg.getBoundingClientRect(), p = paper.getBoundingClientRect(); o.style.left = `${r.left - p.left}px`; o.style.top = `${r.top - p.top}px`;
    paper.append(o); svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease' }); o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease', fill: 'forwards' }).finished.finally(() => o.remove()).catch(() => {}); return;
  }
  const ease = spring();
  bars.forEach((g, i) => {
    const old = b.shapes.get(g.getAttribute('data-bar')!)!, now = body(g); if (!now.length) return;
    const box = union(now), delay = Math.min(i * 28, 220), opt = { duration: 620, delay, easing: ease, fill: 'backwards' as const };
    const ghost = old.node.cloneNode(true) as SVGElement; ghost.setAttribute('data-ghost', '1'); ghost.style.pointerEvents = 'none'; ghost.querySelectorAll('*').forEach((n) => n.setAttribute('vector-effect', 'non-scaling-stroke'));
    now[0].parentElement!.insertBefore(ghost, now[0]);
    ghost.animate([{ transform: to(old.box, old.box), opacity: 1 }, { opacity: 0, offset: 0.4 }, { transform: to(box, old.box), opacity: 0 }], { ...opt, fill: 'both' }).finished.finally(() => ghost.remove()).catch(() => {});
    now.forEach((n) => { n.style.vectorEffect = 'non-scaling-stroke'; n.animate([{ transform: to(old.box, box), opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: to(box, box), opacity: 1 }], opt).finished.finally(() => { n.style.vectorEffect = ''; if (!n.getAttribute('style')) n.removeAttribute('style'); }).catch(() => {}); });
    // error bars, whiskers and the middle line come when the shape has almost arrived
    g.querySelectorAll('line').forEach((n) => { if (!now.includes(n) && !n.closest('[data-ghost]')) n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 480, delay, fill: 'backwards' }); });
  });
}

/** Brackets that have just come onto the graph are drawn, one after the other. */
export function drawBrackets(svg: SVGSVGElement | null | undefined) {
  if (!svg || still()) return;
  [...svg.querySelectorAll('[data-sig]')].slice(0, 12).forEach((g, i) => {
    g.querySelectorAll('path').forEach((p) => { if (p.getAttribute('stroke') === 'transparent') return; const n = p.getTotalLength(); p.animate([{ strokeDasharray: `${n} ${n}`, strokeDashoffset: n }, { strokeDasharray: `${n} ${n}`, strokeDashoffset: 0 }], { duration: 460, delay: i * 90, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' }); });
    g.querySelectorAll('text').forEach((t) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 220 + i * 90, fill: 'backwards' }));
  });
}
