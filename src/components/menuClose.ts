import { useEffect } from 'react';
/** An open drop-down menu closes with Escape and with a click anywhere outside it (its button, inside the same
 *  .menuwrap, keeps working as a switch). */
export function useMenuClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.menuwrap')) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      // the arrow keys move through the items
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || ['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;
      const its = [...document.querySelectorAll<HTMLElement>('.dropmenu button:not(:disabled)')].filter((b) => b.getClientRects().length); if (!its.length) return;
      const at = its.indexOf(document.activeElement as HTMLElement), to = e.key === 'Home' ? 0 : e.key === 'End' ? its.length - 1 : e.key === 'ArrowDown' ? (at + 1) % its.length : at <= 0 ? its.length - 1 : at - 1;
      its[to].focus(); e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  });
}
