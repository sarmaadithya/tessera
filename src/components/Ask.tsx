// Questions in a window of Tessera's own. The browser's confirm() must not be used: on Windows, after it closes, Electron
// no longer gets the letters that are typed (arrow keys still work) until the user switches to another program and back.
import { useEffect, useRef, useState } from 'react';

export interface Question { title: string; text?: string; /** the last one is the suggested answer */ buttons: { id: string; label: string; danger?: boolean }[] }
let show: ((q: Question & { done: (id: string | null) => void }) => void) | null = null;
/** The id of the button that was pressed, or null when the question was closed. */
export const ask = (q: Question): Promise<string | null> => new Promise((done) => { if (show) show({ ...q, done }); else done(null); });

export default function AskHost() {
  const [q, setQ] = useState<(Question & { done: (id: string | null) => void }) | null>(null);
  const before = useRef<HTMLElement | null>(null);
  const cur = useRef(q); cur.current = q;
  useEffect(() => {
    show = (n) => { cur.current?.done(null); before.current = document.activeElement as HTMLElement | null; setQ(n); };
    return () => { show = null; };
  }, []);
  if (!q) return null;
  const answer = (id: string | null) => { setQ(null); q.done(id); if (id === null && before.current?.isConnected) before.current.focus(); };
  return (
    <div className="modal-bg ask-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) answer(null); }}>
      <div className="modal ask" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-label={q.title}>
        <h3>{q.title}</h3>
        {q.text && <p>{q.text}</p>}
        <div className="modal-foot">
          <button onClick={() => answer(null)}>Cancel</button>
          {q.buttons.map((b, i) => <button key={b.id} className={b.danger ? 'danger' : i === q.buttons.length - 1 ? 'primary' : ''} autoFocus={i === q.buttons.length - 1} onClick={() => answer(b.id)}>{b.label}</button>)}
        </div>
      </div>
    </div>
  );
}
