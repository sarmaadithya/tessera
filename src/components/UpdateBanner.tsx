// Tells the user about a new version of Tessera (desktop app only). Windows: the update is already downloaded and
// installs on restart (Windows, and Macs with the Developer ID signed build). Unsigned Mac builds: a link to the download page.
import { useEffect, useState } from 'react';

export interface UpdateInfo { state: 'idle' | 'downloading' | 'ready' | 'available' | 'none' | 'error'; version?: string; url?: string; error?: string; manual?: boolean; dev?: boolean }
type Api = { onUpdate?: (cb: (u: UpdateInfo) => void) => void; updateInstall?: () => Promise<boolean>; updateOpen?: () => Promise<boolean> };
const api = () => (window as unknown as { tessera?: Api }).tessera;

export default function UpdateBanner({ notify }: { notify: (m: string) => void }) {
  const [u, setU] = useState<UpdateInfo | null>(null);
  const [later, setLater] = useState<string | null>(null);
  useEffect(() => {
    api()?.onUpdate?.((x) => {
      if (x.state === 'none') notify(x.dev ? 'Updates are checked only in the installed app' : `You have the latest version of Tessera (${x.version})`);
      else if (x.state === 'error') notify(`Could not check for updates: ${x.error ?? 'no connection'}`);
      else setU(x);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!u || (u.state !== 'ready' && u.state !== 'available') || later === u.version) return null;
  return (
    <div className="update-banner" role="status">
      <span className="ub-dot" />
      {u.state === 'ready'
        ? <><span><b>Tessera {u.version}</b> is ready. Restart to update — your work is kept (save first if you haven’t).</span><button className="primary" onClick={() => api()?.updateInstall?.()}>Restart and update</button></>
        : <><span><b>Tessera {u.version}</b> is available.</span><button className="primary" onClick={() => api()?.updateOpen?.()}>Download</button></>}
      <button className="link" onClick={() => setLater(u.version ?? '')}>Later</button>
    </div>
  );
}
