// See-through glass needs everything behind it blurred again for each picture. A graphics card does that easily; without
// one (many remote sessions and virtual computers) it makes typing and every window slow. Then Tessera leaves all effects
// out: the same colours and shapes, on solid panels, without movement. It can also be chosen in the ⋯ menu, and when
// Tessera notices that the pictures come slowly on a computer that has a graphics card, it asks once.
// On Windows and Linux they start switched off: tried on a real Windows computer (31 December 2026), the movement stuttered.
import { useEffect, useState } from 'react';
type Choice = 'auto' | 'full' | 'less';
const KEY = 'tessera.effects';
const saved = (): Choice => { try { const v = localStorage.getItem(KEY); return v === 'full' || v === 'less' ? v : 'auto'; } catch { return 'auto'; } };

/** The time between two pictures, usually. Above 36 ms (fewer than 28 pictures a second) movement stutters; a battery
 *  saver that draws 30 a second on purpose stays below it. */
export const stutters = (gaps: number[]) => { if (gaps.length < 8) return gaps.reduce((a, b) => a + b, 0) > 700; const s = [...gaps].sort((a, b) => a - b); return s[s.length >> 1] > 36; };
/** One slow moment says nothing (a big test may be running); four of the last six do. */
export const often = (last: boolean[]) => last.slice(-6).filter(Boolean).length >= 4;

/** Looks for one second at a time, only while the mouse, the wheel or the keys are used, and not more often than every 2.5 s. */
function watch(tooSlow: () => void) {
  const from = performance.now(), last: boolean[] = []; let busy = false, next = 0, stop = false;
  const look = () => {
    const t0 = performance.now(); if (stop || busy || t0 < next || t0 - from < 6000 || !document.hasFocus() || document.hidden) return;
    busy = true; const gaps: number[] = []; let before = 0;
    const step = (t: number) => { if (stop) return; if (before) gaps.push(t - before); before = t;
      if (performance.now() - t0 < 1000) { requestAnimationFrame(step); return; }
      busy = false; next = performance.now() + 1500; if (document.hidden || !document.hasFocus()) return; // a window in the background is slowed down on purpose
      last.push(stutters(gaps)); if (often(last)) { stop = true; tooSlow(); } };
    requestAnimationFrame(step);
  };
  const on = ['pointermove', 'wheel', 'keydown', 'pointerdown'] as const; on.forEach((e) => window.addEventListener(e, look, { passive: true, capture: true }));
  return () => { stop = true; on.forEach((e) => window.removeEventListener(e, look, { capture: true })); };
}

export function useEffects() {
  const [choice, setChoice] = useState<Choice>(saved);
  const [software, setSoftware] = useState<boolean | null>(null), [ask, setAsk] = useState(false);
  useEffect(() => { const q = (window as unknown as { tessera?: { softwareGraphics?: () => Promise<boolean> } }).tessera?.softwareGraphics?.(); if (q) q.then(setSoftware).catch(() => setSoftware(false)); else setSoftware(false); }, []);
  const mac = /Mac/.test(navigator.platform), less = choice === 'less' || (choice === 'auto' && (!mac || !!software));
  useEffect(() => { document.documentElement.classList.toggle('calm', less); }, [less]);
  useEffect(() => { if (!mac || choice !== 'auto' || software !== false) return; return watch(() => setAsk(true)); }, [choice, software, mac]);
  return { less, ask: ask && choice === 'auto', set: (v: boolean) => { const c = v ? 'less' : 'full'; setAsk(false); setChoice(c); try { localStorage.setItem(KEY, c); } catch { /* this time only */ } } };
}
