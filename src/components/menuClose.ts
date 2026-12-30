import { useEffect } from 'react';
/** An open drop-down menu closes with Escape and with a click anywhere outside it (its button, inside the same
 *  .menuwrap, keeps working as a switch). */
export function useMenuClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.menuwrap')) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  });
}
