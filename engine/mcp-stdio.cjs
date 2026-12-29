// Lets agents that start their tools as programs (Claude Desktop and others) talk to Tessera. It is started by the
// agent with Tessera's own executable in Node mode (ELECTRON_RUN_AS_NODE=1), reads MCP messages on stdin, passes
// them to the running app on this computer (http://127.0.0.1:<port>/mcp, with the key from the settings) and
// writes the replies to stdout. When Tessera is not open, it still answers, with a message saying to open it.
const http = require('http');
const readline = require('readline');
const path = require('path');
const { tools, initializeResult } = require(path.join(__dirname, 'agent-tools.cjs'));

const url = new URL(process.env.TESSERA_MCP_URL || 'http://127.0.0.1:47815/mcp');
const token = process.env.TESSERA_MCP_TOKEN || '';
let session = null;
const out = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const closedText = 'Tessera is not open, or its agent connection is switched off. Ask the person to open Tessera and switch on “Let agents on this computer use Tessera” (in the ⋯ menu, Connect an AI agent), then try again.';

function post(body) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(body);
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname, method: 'POST', timeout: 15 * 60 * 1000,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Content-Length': data.length, Authorization: `Bearer ${token}`, ...(session ? { 'Mcp-Session-Id': session } : {}) } }, (res) => {
      let txt = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (txt += c));
      res.on('end', () => { if (res.headers['mcp-session-id']) session = res.headers['mcp-session-id']; resolve({ status: res.statusCode, txt }); });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.end(data);
  });
}

// answer without the app, so the agent can still tell the person what to do
function offline(msg, why = closedText) {
  if (msg.id === undefined || msg.id === null) return;
  if (msg.method === 'initialize') return out({ jsonrpc: '2.0', id: msg.id, result: initializeResult(msg.params) });
  if (msg.method === 'tools/list') return out({ jsonrpc: '2.0', id: msg.id, result: { tools } });
  if (msg.method === 'ping') return out({ jsonrpc: '2.0', id: msg.id, result: {} });
  if (msg.method === 'tools/call') return out({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: why }], isError: true } });
  out({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: why } });
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  try {
    const r = await post(line);
    if (r.status === 401) return offline(msg, 'Tessera is open but did not accept the key (it may have been changed). Ask the person to open Connect an AI agent in Tessera and add Tessera to their agent again.');
    if (r.status >= 500 || r.status === 404 || r.status === 403) return offline(msg);
    if (!r.txt.trim()) return;
    // the app answers with plain JSON; one reply (or a list of replies) per line
    out(JSON.parse(r.txt));
  } catch {
    offline(msg);
  }
});
rl.on('close', () => process.exit(0));
