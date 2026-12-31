import { plainError } from './model/errors';
// Talks to R: through Electron IPC in the desktop app, or through the dev server in a browser.

interface DesktopApi {
  isDesktop: true;
  platform?: string;
  rStatus: () => Promise<{ ready: boolean; error?: string; r_version?: string; rscript?: string }>;
  rCall: (cmd: string, args: unknown) => Promise<{ ok: boolean; result?: unknown; error?: string }>;
  saveFile: (o: { defaultName: string; content: string; encoding?: 'utf8' | 'base64'; filters: { name: string; extensions: string[] }[] }) => Promise<string | null>;
  openFile: (o: { filters: { name: string; extensions: string[] }[] }) => Promise<{ path: string; name: string; content: string } | null>;
  exportPdf: (o: { svg: string; widthPx: number; heightPx: number; defaultName: string }) => Promise<string | null>;
  copyImage?: (base64png: string) => Promise<boolean>;
  onMenu?: (cb: (action: string) => void) => void;
  onOpenContent?: (cb: (f: { path: string; name: string; content?: string; base64?: string }) => void) => void;
  projectSave?: (o: { path: string; content: string; force?: boolean }) => Promise<string | null | { changed: true }>;
  closeWindow?: () => void;
  setDirty?: (dirty: boolean) => void;
  recoveryWrite?: (which: 'current' | 'previous', text: string) => Promise<boolean>;
  recoveryRead?: (which: 'current' | 'previous') => Promise<string | null>;
  recoveryClear?: (which: 'current' | 'previous') => Promise<boolean>;
  readFile?: (o: { filters: { name: string; extensions: string[] }[] }) => Promise<{ path?: string; name: string; base64: string } | null>;
  recentList?: () => Promise<{ path: string; name: string; time: number; modified: number }[]>;
  recentOpen?: (p: string) => Promise<{ path?: string; name: string; base64: string } | null>;
  recentRemove?: (p: string) => Promise<boolean>;
  exportFolder?: (o: { name: string }) => Promise<string | null>;
  exportFolderWrite?: (o: { dir: string; folder?: string; name: string; content?: string; base64?: string; svg?: string; widthPx?: number; heightPx?: number }) => Promise<boolean>;
  exportFolderShow?: (dir: string) => Promise<boolean>;
  writeBeside?: (o: { basePath: string; folder?: string; files: { name: string; content: string }[] }) => Promise<{ dir?: string; written?: string[]; error?: string }>;
  readClipboard?: () => Promise<string>;
  updateCheck?: () => Promise<void>;
  updateState?: () => Promise<{ state: string; auto: boolean; version: string; platform: string }>;
  updateSetAuto?: (on: boolean) => Promise<boolean>;
  writeClipboard?: (t: string) => Promise<boolean>;
  consoleCall?: (cmd: string, args: unknown) => Promise<{ ok: boolean; result?: unknown; error?: string }>;
  consoleRestart?: () => Promise<boolean>;
  writeExport?: (o: { path: string; base64?: string; svg?: string; widthPx?: number; heightPx?: number }) => Promise<{ ok: boolean; error?: string }>;
  consoleExportFolder?: (o: { parent: string; name: string }) => Promise<{ dir?: string; error?: string }>;
  consoleSaveProject?: (o: { path: string; content: string; over?: boolean }) => Promise<{ path?: string; exists?: boolean; error?: string }>;
  consoleOpenProject?: (o: { path: string }) => Promise<{ path?: string; name?: string; base64?: string; error?: string }>;
  agentState?: () => Promise<AgentState>;
  agentSet?: (o: { on: boolean; newToken?: boolean }) => Promise<AgentState>;
  onAgentCall?: (cb: (c: { id: number; tool: string; args: Record<string, unknown> }) => void) => void;
  onAgentState?: (cb: (s: AgentState) => void) => void;
  agentReply?: (id: number, reply: { ok: boolean; content?: unknown[]; error?: string }) => void;
}

export interface AgentState { on: boolean; port: number; url: string; token: string; clients: number; error?: string; claudeDesktop?: string; claudeCode?: string; codex?: string; stdio?: { command: string; args: string[]; env: Record<string, string> }; generic?: string; configPath?: string }

declare global {
  interface Window { tessera?: DesktopApi }
}

export const desktop = (): DesktopApi | undefined => window.tessera;

async function viaHttp(cmd: string, args: unknown) {
  const res = await fetch('/api/r', { method: 'POST', body: JSON.stringify({ cmd, args }) });
  return (await res.json()) as { ok: boolean; result?: unknown; error?: string };
}

export async function rCall<T = unknown>(cmd: string, args: unknown = {}): Promise<T> {
  const d = desktop();
  const r = d ? await d.rCall(cmd, args) : await viaHttp(cmd, args);
  if (!r.ok) throw new Error(r.error ? (cmd === 'run_r' ? r.error : plainError(r.error)) : 'R error');
  return r.result as T;
}

export async function rStatus(): Promise<{ ready: boolean; error?: string; r_version?: string }> {
  const d = desktop();
  try {
    if (d) return await d.rStatus();
    const r = await viaHttp('__status', {});
    return r.ok ? (r.result as { ready: boolean; r_version?: string }) : { ready: false, error: r.error };
  } catch (e) {
    return { ready: false, error: (e as Error).message };
  }
}

// The R console runs in an R process of its own (so it never holds up the analyses).
async function consoleHttp(cmd: string, args: unknown) {
  const res = await fetch('/api/console', { method: 'POST', body: JSON.stringify({ cmd, args }) });
  return (await res.json()) as { ok: boolean; result?: unknown; error?: string };
}
export async function consoleCall<T = unknown>(cmd: string, args: unknown = {}): Promise<T> {
  const d = desktop();
  const r = d?.consoleCall ? await d.consoleCall(cmd, args) : await consoleHttp(cmd, args);
  if (!r.ok) throw new Error(r.error || 'R error');
  return r.result as T;
}
export async function consoleRestart(): Promise<void> {
  const d = desktop();
  if (d?.consoleRestart) await d.consoleRestart(); else await consoleHttp('__restart', {});
}
