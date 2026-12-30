// See-through glass needs everything behind it blurred again for each picture. A graphics card does that easily; without
// one (many remote sessions and virtual computers) it makes typing and every window slow. Then Tessera leaves the blur
// out: the same colours and shapes, on solid panels. It can also be chosen in the ⋯ menu.
import { useEffect, useState } from 'react';
type Choice = 'auto' | 'full' | 'less';
const KEY = 'tessera.effects';
const saved = (): Choice => { try { const v = localStorage.getItem(KEY); return v === 'full' || v === 'less' ? v : 'auto'; } catch { return 'auto'; } };

export function useEffects(): [boolean, (less: boolean) => void] {
  const [choice, setChoice] = useState<Choice>(saved);
  const [slow, setSlow] = useState(false);
  useEffect(() => { (window as unknown as { tessera?: { softwareGraphics?: () => Promise<boolean> } }).tessera?.softwareGraphics?.().then(setSlow).catch(() => {}); }, []);
  const less = choice === 'less' || (choice === 'auto' && slow);
  useEffect(() => { document.documentElement.classList.toggle('calm', less); }, [less]);
  return [less, (v) => { const c = v ? 'less' : 'full'; setChoice(c); try { localStorage.setItem(KEY, c); } catch { /* this time only */ } }];
}
