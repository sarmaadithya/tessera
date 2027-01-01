// Zooming a graph or a page with the fingers or the wheel: spread and pinch on a trackpad (Mac and Windows) or a touch screen, ⌘ or Ctrl with the
// wheel. What is under the cursor stays under the cursor. The wheel by itself scrolls, as everywhere.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

export const ZOOM_MIN = 0.25, ZOOM_MAX = 5;
export const HOW_TO_ZOOM = /Mac/.test(navigator.platform) ? 'Zoom: spread or pinch with two fingers, or ⌘ with the scroll wheel' : 'Zoom: Ctrl with the scroll wheel, or spread and pinch on a touchpad or touch screen';
const clamp = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

export function usePinchZoom(canvas: RefObject<HTMLElement>, zoom: number, setZoom: (z: number) => void, byHand?: () => void) {
  const now = useRef({ zoom, setZoom, byHand }); now.current = { zoom, setZoom, byHand };
  const hold = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null); // the point that stays where it is: on the screen, and as a part of the paper
  const paper = () => canvas.current?.querySelector<HTMLElement>('.paper');
  useLayoutEffect(() => {
    const h = hold.current, p = paper(), c = canvas.current; hold.current = null; if (!h || !p || !c) return;
    const up = (axis: 'X' | 'Y') => { let n: HTMLElement | null = c; while (n && !(/auto|scroll/.test(getComputedStyle(n)[`overflow${axis}`]) && (axis === 'X' ? n.scrollWidth > n.clientWidth + 1 : n.scrollHeight > n.clientHeight + 1))) n = n.parentElement; return n; };
    const shift = (n: HTMLElement | null, x: number, y: number) => { if (!n) return; const b = n.style.scrollBehavior; n.style.scrollBehavior = 'auto'; n.scrollLeft += x; n.scrollTop += y; n.style.scrollBehavior = b; };
    let r = p.getBoundingClientRect(); shift(up('X'), r.left + h.fx * r.width - h.x, 0); r = p.getBoundingClientRect(); shift(up('Y'), 0, r.top + h.fy * r.height - h.y);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = canvas.current; if (!c) return; let want: number | null = null, goal = 0, when = 0, frame = 0, at = { x: 0, y: 0 };
    // steps that follow each other quickly add up, also while the last one is still being drawn
    const from = () => (performance.now() - when < 220 ? goal : now.current.zoom);
    const to = (z: number, x: number, y: number) => { want = goal = clamp(z); when = performance.now(); at = { x, y }; if (!frame) frame = requestAnimationFrame(() => { frame = 0; const r = paper()?.getBoundingClientRect(), z1 = want!; want = null; if (!r || Math.abs(z1 - now.current.zoom) < 0.002) return; hold.current = { ...at, fx: (at.x - r.left) / r.width, fy: (at.y - r.top) / r.height }; now.current.byHand?.(); now.current.setZoom(+z1.toFixed(3)); }); };
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.deltaY) return; e.preventDefault(); e.stopPropagation();
      // a pinch on a trackpad comes as many small steps, a wheel as few large ones
      const d = e.deltaMode ? e.deltaY * 30 : e.deltaY, step = Math.abs(d) < 40 && Number.isFinite(d) ? d * 0.011 : Math.sign(d) * Math.min(0.18, Math.abs(d) * 0.0016); to(from() * Math.exp(-step), e.clientX, e.clientY);
    };
    let far = 0, z0 = 1; const two = (e: TouchEvent) => { const [a, b] = [e.touches[0], e.touches[1]]; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
    const down = (e: TouchEvent) => { if (e.touches.length === 2) { far = two(e).d; z0 = now.current.zoom; e.preventDefault(); } }, move = (e: TouchEvent) => { if (e.touches.length === 2 && far > 0) { e.preventDefault(); const t = two(e); to(z0 * t.d / far, t.x, t.y); } }, lift = () => { far = 0; };
    c.addEventListener('wheel', wheel, { passive: false }); c.addEventListener('touchstart', down, { passive: false }); c.addEventListener('touchmove', move, { passive: false }); c.addEventListener('touchend', lift);
    return () => { cancelAnimationFrame(frame); c.removeEventListener('wheel', wheel); c.removeEventListener('touchstart', down); c.removeEventListener('touchmove', move); c.removeEventListener('touchend', lift); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
