// The ChatGPT desktop app, Codex CLI and Codex's editor extension share one settings file, ~/.codex/config.toml.
// These helpers write Tessera's entry for it and put it into an existing file without touching anything else.
const s = (x) => JSON.stringify(String(x)); // a TOML basic string has the same escapes as a JSON string

/** Tessera's entry: how ChatGPT starts the bridge program, and the address and key it needs */
function codexBlock(entry) {
  return `[mcp_servers.tessera]
command = ${s(entry.command)}
args = [${entry.args.map(s).join(', ')}]
tool_timeout_sec = 600

[mcp_servers.tessera.env]
${Object.entries(entry.env).map(([k, v]) => `${k} = ${s(v)}`).join('\n')}
`;
}

/** The settings file with Tessera's entry added, or replaced if it was there already */
function withCodexBlock(text, block) {
  if (/^\s*mcp_servers\s*=/m.test(text)) throw new Error('This settings file keeps its servers in a form Tessera does not change. Add Tessera by hand instead.');
  const out = []; let mine = false;
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$/);
    if (h) mine = /^mcp_servers\s*\.\s*("tessera"|'tessera'|tessera)(\s*\.|$)/.test(h[1]);
    if (!mine) out.push(line);
  }
  const rest = out.join('\n').trimEnd();
  return (rest ? rest + '\n\n' : '') + block;
}
module.exports = { codexBlock, withCodexBlock };
