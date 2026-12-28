// A thin handle that resizes the panel next to it. Drag it, or double-click to go back to the usual size.
import { useEffect, useState } from 'react';

export function Splitter({ dir = 'x', onDrag, onReset, title }: { dir?: 'x' | 'y'; onDrag: (delta: number, start: boolean) => void; onReset?: () => void; title?: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className={`splitter ${dir}${on ? ' on' : ''}`} title={title ?? 'Drag to resize. Double-click for the usual size.'}
      onDoubleClick={onReset}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const s0 = dir === 'x' ? e.clientX : e.clientY;
        onDrag(0, true);
        setOn(true);
        document.body.classList.add(dir === 'x' ? 'resizing-x' : 'resizing-y');
        const move = (ev: PointerEvent) => onDrag((dir === 'x' ? ev.clientX : ev.clientY) - s0, false);
        const up = () => { setOn(false); document.body.classList.remove('resizing-x', 'resizing-y'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      }} />
  );
}

/** A size remembered between sessions. */
export function useStoredSize(key: string, initial: number, min: number, max: number): [number, (v: number) => void, () => void] {
  const [v, setV] = useState<number>(() => { try { const t = Number(localStorage.getItem(key)); return t >= min && t <= max ? t : initial; } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem(key, String(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, (n: number) => setV(Math.round(Math.max(min, Math.min(max, n)))), () => setV(initial)];
}

/** Drag helper: remembers the size when the drag starts. */
export function resizer(get: () => number, set: (v: number) => void, sign = 1) {
  let start = 0;
  return (d: number, begin: boolean) => { if (begin) start = get(); else set(start + sign * d); };
}
