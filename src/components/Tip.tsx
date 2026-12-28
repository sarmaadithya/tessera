import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A short line that is always visible, with a small "?" that opens the full explanation.
 * Keeps the interface clean: the longer help appears only when someone asks for it.
 *   <Tip line="Paste from Excel">Type or paste values straight from Excel…</Tip>
 * Without `line`, only the "?" is shown (for use next to a label).
 */
export default function Tip({ line, children, className }: { line?: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', away); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span ref={ref} className={`tip${line ? ' tip-line' : ''}${className ? ' ' + className : ''}`}>
      {line && <span className="tip-text">{line}</span>}
      <button type="button" className={`tip-q${open ? ' on' : ''}`} aria-label="More help" aria-expanded={open} title="More help" onClick={() => setOpen((o) => !o)}>?</button>
      {open && <span className="tip-pop" role="tooltip">{children}</span>}
    </span>
  );
}
