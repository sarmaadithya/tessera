// The copy Tessera keeps of unsaved work. In the desktop app it is a file in the app's settings folder (no size limit);
// in a web browser it is kept in the browser's storage.
//   current:  the open project, written while it has unsaved changes
//   previous: work that was left unsaved (Tessera closed, or another project opened); offered on the Home screen
import { desktop } from './engine';

export type Which = 'current' | 'previous';
const key = (w: Which) => (w === 'current' ? 'tessera-autosave' : 'tessera-autosave-previous');

export async function writeCopy(w: Which, text: string): Promise<boolean> {
  const d = desktop();
  if (d?.recoveryWrite) return d.recoveryWrite(w, text);
  try { localStorage.setItem(key(w), text); return true; } catch { return false; }
}

export async function readCopy(w: Which): Promise<string | null> {
  const d = desktop();
  const file = d?.recoveryRead ? await d.recoveryRead(w) : null;
  // copies made by versions before 1.1.2 are in the browser storage of the app
  try { return file ?? localStorage.getItem(key(w)); } catch { return file; }
}

export async function clearCopy(w: Which): Promise<void> {
  try { localStorage.removeItem(key(w)); } catch { /* ignore */ }
  await desktop()?.recoveryClear?.(w);
}

/** At start-up: work left unsaved last time becomes the previous copy, so the new session cannot overwrite it. */
export async function takeOver(): Promise<string | null> {
  const left = await readCopy('current');
  if (!left) return readCopy('previous');
  if (await writeCopy('previous', left)) await clearCopy('current');
  return left;
}
