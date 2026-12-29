// The optional agent connection: a small MCP server (JSON over HTTP) on this computer only (127.0.0.1).
// Off unless the user switches it on; every request needs the key; each tool call is passed to the window,
// which does the work exactly as if the user had done it (shown in the R console, undoable).
const http = require('http');
const crypto = require('crypto');

function createAgentServer({ version, call, onActivity, toolsModule }) {
  const { tools, initializeResult } = toolsModule;
  let server = null, port = 0, token = '';
  const seen = new Map(); // session -> last request time
  const clients = () => { const now = Date.now(); for (const [k, t] of seen) if (now - t > 5 * 60 * 1000) seen.delete(k); return seen.size; };
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

  async function handle(msg, sessionId) {
    const { id, method, params } = msg;
    const reply = (result) => ({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    if (method === 'initialize') return reply(initializeResult(params, version));
    if (id === undefined || id === null) return null; // notifications need no answer
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools });
    if (method === 'tools/call') {
      const name = params && params.name;
      if (!tools.some((t) => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
      seen.set(sessionId, Date.now()); onActivity(clients());
      try {
        const content = await call(name, (params && params.arguments) || {});
        return reply({ content });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: `Error: ${e.message || e}` }], isError: true });
      }
    }
    return fail(-32601, `Method not found: ${method}`);
  }

  function onRequest(req, res) {
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    // only this computer, and never a web page (a browser always sends Origin; agents don't, or send a local one)
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return send(403, { error: 'Forbidden' });
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin)) return send(403, { error: 'Forbidden' });
    if (!req.url.startsWith('/mcp')) return send(404, { error: 'Not found' });
    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token || !same(auth, token)) return send(401, { error: 'Tessera needs the key from Connect an AI agent' });
    if (req.method === 'DELETE') return send(200, {});
    if (req.method !== 'POST') return send(405, { error: 'Use POST' }, { Allow: 'POST' });
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > 20e6) req.destroy(); });
    req.on('end', async () => {
      let msg;
      try { msg = JSON.parse(body); } catch { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
      const sessionId = req.headers['mcp-session-id'] || crypto.randomUUID();
      const list = Array.isArray(msg) ? msg : [msg];
      const replies = (await Promise.all(list.map((m) => handle(m, sessionId)))).filter(Boolean);
      const headers = { 'Mcp-Session-Id': sessionId };
      if (!replies.length) return send(202, undefined, headers);
      send(200, Array.isArray(msg) ? replies : replies[0], headers);
    });
  }

  return {
    get port() { return port; },
    clients,
    running: () => !!server,
    async start(wantPort, key) {
      token = key;
      if (server) return port;
      for (let p = wantPort; p < wantPort + 20; p++) {
        const s = http.createServer(onRequest);
        const ok = await new Promise((resolve) => { s.once('error', () => resolve(false)); s.listen(p, '127.0.0.1', () => resolve(true)); });
        if (ok) { server = s; port = p; return port; }
      }
      throw new Error('Could not open the agent connection: ports ' + wantPort + ' to ' + (wantPort + 19) + ' are in use');
    },
    setToken(key) { token = key; },
    stop() { if (server) { server.close(); server.closeAllConnections?.(); } server = null; seen.clear(); onActivity(0); }
  };
}

module.exports = { createAgentServer };
