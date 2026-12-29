// Adding Tessera to the settings file of the ChatGPT app and Codex must leave everything else alone
import { expect, it } from 'vitest';
import { createRequire } from 'module';
const { codexBlock, withCodexBlock } = createRequire(import.meta.url)('../electron/codex-config.cjs');
const block = codexBlock({ command: 'C:\\Program Files\\Tessera\\Tessera.exe', args: ['C:\\x y\\mcp.cjs'], env: { TESSERA_MCP_TOKEN: 'k' } });
it('writes, adds and replaces the entry', () => {
  expect(block).toContain('command = "C:\\\\Program Files\\\\Tessera\\\\Tessera.exe"');
  expect(withCodexBlock('', block)).toBe(block);
  const other = 'model = "x"\n\n[mcp_servers.tessera2]\ncommand = "a"\n\n[mcp_servers.other]\ncommand = "b"\n';
  const once = withCodexBlock(other, block);
  expect(once.startsWith(other.trimEnd())).toBe(true);
  expect(withCodexBlock(once, block)).toBe(once);
  const mid = '[mcp_servers.tessera]\ncommand = "old"\n[mcp_servers.tessera.env]\nA = "1"\n[profiles.a]\nmodel = "y"\n';
  const r = withCodexBlock(mid, block);
  expect(r).not.toContain('old'); expect(r).toContain('[profiles.a]\nmodel = "y"');
  expect(() => withCodexBlock('mcp_servers = { a = 1 }', block)).toThrow();
});
