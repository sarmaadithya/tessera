// ⌘K command bar: type what you want ("one sample t test vs 0", "bar graph", "export pdf", "go to water maze")
// and press Return. Typed requests are understood by model/intent.ts; everything else is a searchable command.
import { useEffect, useMemo, useRef, useState } from 'react';

export interface Command { id: string; title: string; group: string; hint?: string; keywords?: string; run: () => void }

interface Props { open: boolean; onClose: () => void; commands: Command[]; dynamic: (q: string) => Command[]; placeholder?: string }

function score(c: Command, q: string): number {
  if (!q) return 1;
  const hay = `${c.title} ${c.keywords ?? ''} ${c.group}`.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  for (const w of words) {
    const i = hay.indexOf(w);
    if (i < 0) return 0;
    s += (i === 0 || hay[i - 1] === ' ' ? 3 : 1) + (c.title.toLowerCase().includes(w) ? 2 : 0);
  }
  return s;
}

export default function CommandBar({ open, onClose, commands, dynamic, placeholder }: Props) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 10); } }, [open]);

  const results = useMemo(() => {
    const dyn = q.trim() ? dynamic(q) : [];
    const ranked = commands.map((c) => ({ c, s: score(c, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c);
    return [...dyn, ...ranked.filter((c) => !dyn.some((d) => d.id === c.id))].slice(0, 40);
  }, [q, commands, dynamic]);
  useEffect(() => setSel(0), [q]);

  if (!open) return null;
  const run = (c: Command | undefined) => { if (!c) return; onClose(); setTimeout(c.run, 0); };
  let lastGroup = '';
  return (
    <div className="cmd-bg" onMouseDown={onClose}>
      <div className="cmd" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmd-input">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" strokeLinecap="round" /></svg>
          <input ref={input} autoFocus value={q} placeholder={placeholder ?? 'Tell Tessera what to do, or search…'} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); run(results[sel]); }
              else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }} />
          <kbd>esc</kbd>
        </div>
        <div className="cmd-list">
          {results.length === 0 && <div className="cmd-empty">Nothing matches. Try “t test”, “one sample vs 0”, “box plot”, “export pdf” or the name of an experiment.</div>}
          {results.map((c, i) => {
            const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
            return (
              <div key={c.id + i}>
                {head && <div className="cmd-group">{head}</div>}
                <div className={`cmd-item${i === sel ? ' on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => run(c)}>
                  <span>{c.title}</span>{c.hint && <span className="cmd-hint">{c.hint}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="cmd-foot"><span>↑↓ to choose, ↵ to run</span><span>Try: “one sample t test vs 0”, “compare Control and KO”, “SEM”, “palette ocean”, “title Social memory”</span></div>
      </div>
    </div>
  );
}
