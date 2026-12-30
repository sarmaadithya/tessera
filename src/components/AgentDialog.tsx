// Connect an AI agent: off unless switched on here. Tessera has no AI of its own; this lets an assistant the user
// already runs on this computer (Claude Desktop, Claude Code, Cursor…) work in Tessera through a local connection.
import { useState } from 'react';
import { desktop, type AgentState } from '../engine';

export default function AgentDialog({ state, onChange, onClose }: { state: AgentState | null; onChange: (s: AgentState) => void; onClose: () => void }) {
  const d = desktop();
  const [tab, setTab] = useState<'desktop' | 'code' | 'chatgpt' | 'other'>('desktop');
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = async (o: { on: boolean; newToken?: boolean }) => { setBusy(true); try { const s = await d?.agentSet?.(o); if (s) onChange(s); } finally { setBusy(false); } };
  const copy = (what: string, t?: string) => { if (!t) return; d?.writeClipboard?.(t) ?? navigator.clipboard?.writeText(t); setCopied(what); setTimeout(() => setCopied(''), 1600); };
  const addToClaude = async () => {
    setMsg(null);
    const r = await (d as any)?.agentAddClaude?.();
    setMsg(r?.ok ? 'Added. Quit Claude Desktop completely and open it again, then ask it something like “What experiments are open in Tessera?”' : r?.error ?? 'Could not change the Claude Desktop settings');
  };
  const addToChatGPT = async () => {
    setMsg(null);
    const r = await (d as any)?.agentAddChatGPT?.();
    setMsg(r?.ok ? 'Added. Quit the ChatGPT app completely and open it again, then ask it something like “What experiments are open in Tessera?”' : r?.error ?? 'Could not change the ChatGPT settings');
  };
  if (!d?.agentState) return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="modal agent-dialog" onClick={(e) => e.stopPropagation()}>
      <h3>Connect an AI agent</h3><p>Agents can connect to the desktop app only. Download Tessera for Mac, Windows or Linux to use this.</p>
      <div className="modal-foot"><button className="primary" onClick={onClose}>Close</button></div>
    </div></div>
  );
  const on = !!state?.on;
  const snippet = tab === 'desktop' ? state?.claudeDesktop : tab === 'code' ? state?.claudeCode : tab === 'chatgpt' ? state?.codex : state?.generic;
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal agent-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Connect an AI agent</h3>
        <p>Tessera has no AI in it. If you already use an AI assistant on this computer, such as Claude Desktop, ChatGPT or Cursor, you can let it work in Tessera for you: read your experiments, run R in the console, choose analyses, change graphs and save figures.</p>
        <div className="agent-privacy">
          <b>Before you switch this on</b>
          <p>Whatever the agent reads, including your data and results, goes to the company that runs the agent. Tessera itself still sends nothing anywhere.</p>
          <p>The connection is only open to programs on this computer that have the key below, and only while this is switched on. Everything an agent does appears in the R console, and ⌘Z undoes its changes.</p>
        </div>
        <label className="agent-switch">
          <input type="checkbox" checked={on} disabled={busy} onChange={(e) => set({ on: e.target.checked })} />
          <span><b>Let agents on this computer use Tessera</b><br /><span className="muted small">{on ? (state!.clients ? `Connected: ${state!.clients} agent${state!.clients === 1 ? '' : 's'} used Tessera in the last few minutes.` : 'Switched on. Waiting for an agent to connect.') : 'Off. No agent can reach Tessera.'}</span></span>
        </label>
        {state?.error && <p className="error small">{state.error}</p>}
        {on && <>
          <div className="segmented agent-tabs">
            <button className={tab === 'desktop' ? 'on' : ''} onClick={() => { setTab('desktop'); setMsg(null); }}>Claude Desktop</button>
            <button className={tab === 'code' ? 'on' : ''} onClick={() => setTab('code')}>Claude Code</button>
            <button className={tab === 'chatgpt' ? 'on' : ''} onClick={() => { setTab('chatgpt'); setMsg(null); }}>ChatGPT</button>
            <button className={tab === 'other' ? 'on' : ''} onClick={() => setTab('other')}>Other agents</button>
          </div>
          {tab === 'desktop' && <p className="small">Click the button to add Tessera to Claude Desktop’s settings, then quit Claude Desktop and open it again. Or copy the settings below into Claude Desktop’s <i>Settings, Developer, Edit Config</i>.</p>}
          {tab === 'code' && <p className="small">Paste this command into a terminal once. Claude Code then finds Tessera in every project.</p>}
          {tab === 'chatgpt' && <p className="small">For the ChatGPT desktop app and Codex, which share their settings. Click the button, then quit ChatGPT and open it again. ChatGPT in a web browser or on a phone cannot reach Tessera.</p>}
          {tab === 'chatgpt' && <div className="agent-row"><button className="primary" onClick={addToChatGPT}>Add Tessera to ChatGPT</button>{msg && <span className="small">{msg}</span>}</div>}
          {tab === 'chatgpt' && <p className="small">By hand: in ChatGPT, open <i>Settings, MCP servers, Add server</i>, choose <i>STDIO</i> and fill in the values below. Or paste the text below into the file <code>~/.codex/config.toml</code>.</p>}
          {tab === 'other' && <p className="small">Tessera speaks MCP (the Model Context Protocol) over HTTP. Give your agent this address and key.</p>}
          {tab === 'desktop' && <div className="agent-row"><button className="primary" onClick={addToClaude}>Add Tessera to Claude Desktop</button>{msg && <span className="small">{msg}</span>}</div>}
          <div className="agent-snippet"><pre>{snippet}</pre><button onClick={() => copy(tab, snippet)}>{copied === tab ? 'Copied' : 'Copy'}</button></div>
          <p className="small muted">If the key gets out, make a new one: agents using the old key stop working until you give them the new settings. <button className="link" onClick={() => set({ on: true, newToken: true })}>Make a new key</button></p>
        </>}
        <div className="modal-foot"><button className="primary" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
