/** Follows a drag until the button is let go. Escape, or losing the window or the pointer, ends it without a change: `done` is then called with true. */
export function follow(move: (e: PointerEvent) => void, done: (cancelled: boolean) => void) {
  const stop = (cancelled: boolean) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', lost); window.removeEventListener('blur', lost); window.removeEventListener('keydown', key, true);
    done(cancelled);
  };
  const up = () => stop(false), lost = () => stop(true);
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(true); } };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', lost); window.addEventListener('blur', lost); window.addEventListener('keydown', key, true);
}
