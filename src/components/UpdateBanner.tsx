// Tells the user about a new version of Tessera (desktop app only). On the Home screen it is a window with what's new
// and three choices; while someone works in a project it is a notice in the corner, so it never gets in the way.
// Nothing is downloaded before "Update now". Unsigned Mac builds can't replace themselves: they open the download page.
import { useEffect, useState } from 'react';
import { releaseBlocks } from '../model/notes';
import { Notes } from './WhatsNew';
declare const __TESSERA_VERSION__: string;

export interface UpdateInfo { state: 'idle' | 'checking' | 'downloading' | 'ready' | 'available' | 'none' | 'error'; version?: string; url?: string; notes?: string; /** Tessera can download and install it itself */ full?: boolean; /** the user asked for this check */ manual?: boolean; error?: string; percent?: number; dev?: boolean }
type Api = { onUpdate?: (cb: (u: UpdateInfo) => void) => void; updateInstall?: () => Promise<boolean>; updateOpen?: () => Promise<boolean>; updateDownload?: () => Promise<boolean>; updateSkip?: (v: string) => Promise<boolean>; updateState?: () => Promise<UpdateInfo> };
const api = () => (window as unknown as { tessera?: Api }).tessera;

export default function UpdateBanner({ notify, quiet }: { notify: (m: string) => void; /** something else is on screen: use the corner */ quiet: boolean }) {
  const [u, setU] = useState<UpdateInfo | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const take = (x: UpdateInfo) => {
      if (x.manual) { setHidden(null); if (x.state === 'available') setOpen(true); }
      if (x.state === 'none') { setU(null); notify(x.dev ? 'Updates are checked only in the installed app' : `You have the latest version of Tessera (${x.version})`); }
      else if (x.state === 'error') { setU(null); notify(`Could not get the update: ${x.error ?? 'no connection'}`); }
      else setU((p) => ({ ...x, notes: x.notes ?? (p?.version === x.version ? p?.notes : undefined) }));
    };
    api()?.onUpdate?.(take);
    // found before this window was ready to listen
    api()?.updateState?.().then((x) => { if (['available', 'downloading', 'ready'].includes(x.state)) take({ ...x, manual: false }); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!u || !['ready', 'available', 'downloading', 'checking'].includes(u.state) || hidden === `${u.state} ${u.version}`) return null;
  const later = () => { setHidden(`${u.state} ${u.version}`); setOpen(false); };
  const go = () => { setOpen(false); if (u.full) api()?.updateDownload?.(); else { api()?.updateOpen?.(); later(); } };
  const goLabel = u.full ? 'Update now' : 'Download';

  if (u.state === 'available' && (open || !quiet)) {
    const blocks = u.notes ? releaseBlocks(u.notes) : [];
    return (
      <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) later(); }}>
        <div className="modal whatsnew" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Update available">
          <h3>Tessera {u.version} is available</h3>
          <p className="muted">You have {__TESSERA_VERSION__}. {u.full ? 'You can go on working while it downloads.' : 'The download page opens in your browser.'}</p>
          {blocks.length > 0 && <div className="wn-body"><Notes blocks={blocks} /></div>}
          <div className="modal-foot">
            <button className="link wn-skip" title="Tessera won’t mention this version again. The next one is shown as usual." onClick={() => { api()?.updateSkip?.(u.version!); later(); }}>Skip this version</button>
            <button onClick={later}>Later</button><button className="primary" autoFocus onClick={go}>{goLabel}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="update-banner" role="status">
      <span className="ub-dot" />
      {u.state === 'checking' ? <span>Checking for updates…</span>
        : u.state === 'downloading' ? <span>Downloading <b>Tessera {u.version}</b>{u.percent ? ` (${u.percent}%)` : ''}. Keep Tessera open; you can go on working.</span>
        : u.state === 'ready' ? <><span><b>Tessera {u.version}</b> is ready. Restart to finish, or it installs when you quit.</span><button className="primary" onClick={() => api()?.updateInstall?.()}>Restart now</button></>
        : <><span><b>Tessera {u.version}</b> is available.</span><button onClick={() => setOpen(true)}>See what’s new</button><button className="primary" onClick={go}>{goLabel}</button></>}
      {u.state !== 'checking' && <button className="link" onClick={later}>{u.state === 'downloading' ? 'Hide' : 'Later'}</button>}
    </div>
  );
}
