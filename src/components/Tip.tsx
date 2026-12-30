import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A short line that is always visible, with a small "?" that opens the full explanation.
 * Keeps the interface clean: the longer help appears only when someone asks for it.
 *   <Tip line="Paste from Excel">Type or paste values straight from Excel…</Tip>
 * Without `line`, only the "?" is shown (for use next to a label).
 */
export default function Tip({ line, children, className }: { line?: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null), pop = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // drawn in the page itself, so that no panel cuts it off, and always inside the window
  useLayoutEffect(() => {
    if (!open || !pop.current || !ref.current) { setAt(null); return; }
    const q = ref.current.querySelector('.tip-q')!.getBoundingClientRect(), w = pop.current.offsetWidth, h = pop.current.offsetHeight, l = ref.current.getBoundingClientRect().left;
    setAt({ left: Math.max(8, Math.min(line ? l : q.left, window.innerWidth - w - 8)), top: q.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, q.top - h - 6) : q.bottom + 6 });
  }, [open, line]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false); };
    const gone = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false); }; // the page scrolled away under it
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', away); window.addEventListener('keydown', esc); window.addEventListener('scroll', gone, true);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc); window.removeEventListener('scroll', gone, true); };
  }, [open]);
  return (
    <span ref={ref} className={`tip${line ? ' tip-line' : ''}${className ? ' ' + className : ''}`}>
      {line && <span className="tip-text">{line}</span>}
      <button type="button" className={`tip-q${open ? ' on' : ''}`} aria-label="More help" aria-expanded={open} title="More help" onClick={() => setOpen((o) => !o)}>?</button>
      {open && createPortal(<span ref={pop} className="tip-pop" role="tooltip" style={{ position: 'fixed', left: at?.left ?? 0, top: at?.top ?? 0, right: 'auto', bottom: 'auto', visibility: at ? undefined : 'hidden' }} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>{children}</span>, document.body)}
    </span>
  );
}
