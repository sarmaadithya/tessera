// A slider with the number beside it. Sizes are kept in the graph's own pixels (96 per inch) and shown in the unit the
// user prefers; one choice of unit counts for every size in the app.
import { useEffect, useState } from 'react';
import NumInput from './NumInput';

export type Unit = 'mm' | 'cm' | 'pt' | 'px';
export const PER_PX: Record<Unit, number> = { px: 1, pt: 0.75, mm: 25.4 / 96, cm: 2.54 / 96 };
const DIGITS: Record<Unit, number> = { px: 1, pt: 2, mm: 2, cm: 3 };
const STEP: Record<Unit, number> = { px: 0.5, pt: 0.25, mm: 0.1, cm: 0.01 };
const KEY = 'tessera.unit';
let current: Unit = 'mm';
try { const u = localStorage.getItem(KEY); if (u && u in PER_PX) current = u as Unit; } catch { /* no storage: mm */ }
const listeners = new Set<(u: Unit) => void>();

export function useUnit(): [Unit, (u: Unit) => void] {
  const [u, set] = useState(current);
  useEffect(() => { listeners.add(set); set(current); return () => { listeners.delete(set); }; }, []);
  return [u, (n) => { current = n; try { localStorage.setItem(KEY, n); } catch { /* ignore */ } listeners.forEach((f) => f(n)); }];
}

const trim = (v: number, d: number) => String(Number(v.toFixed(d)));

interface SliderProps { value: number; min: number; max: number; step: number; onChange: (v: number) => void; title?: string; /** limits for typing, when wider than those of the slider */ lo?: number; hi?: number }
/** for a slider that sets a share of the available width: the size it gives, and the way back */
interface Real { px: (v: number) => number; back: (px: number) => number }

/** A size in the graph (point size, line width, column width…), in mm, cm, pt or px. */
export function Size({ value, min, max, step, lo = min, hi = max, onChange, title, real }: SliderProps & { real?: Real }) {
  const px = real?.px ?? ((v: number) => v), back = real?.back ?? ((v: number) => v);
  const [unit, setUnit] = useUnit();
  const k = PER_PX[unit], d = DIGITS[unit];
  return (
    <span className="measure">
      <input type="range" min={min} max={max} step={step} value={value} title={title} onChange={(e) => onChange(Number(e.target.value))} />
      <NumInput late className="mnum" min={trim(px(lo) * k, d)} max={trim(px(hi) * k, d)} step={STEP[unit]} value={trim(px(value) * k, d)} title="Type a size and press Return" onChange={(e) => onChange(back(Number(e.target.value) / k))} />
      <select className="munit" value={unit} title="Unit for all sizes" aria-label="Unit" onChange={(e) => setUnit(e.target.value as Unit)}>{(Object.keys(PER_PX) as Unit[]).map((u) => <option key={u} value={u}>{u}</option>)}</select>
    </span>
  );
}

/** A share or a factor (opacity, spacing…), shown in percent. */
export function Percent({ value, min, max, step, lo = min, hi = max, onChange, title }: SliderProps) {
  return (
    <span className="measure">
      <input type="range" min={min} max={max} step={step} value={value} title={title} onChange={(e) => onChange(Number(e.target.value))} />
      <NumInput late className="mnum" min={trim(lo * 100, 1)} max={trim(hi * 100, 1)} step={5} value={trim(value * 100, 1)} title="Type a number and press Return" onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <span className="munit">%</span>
    </span>
  );
}
