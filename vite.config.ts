import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);

// In browser development mode (npm run web) the page talks to R through this endpoint.
// In the desktop app the Electron main process does the same job over IPC.
function rEnginePlugin(): Plugin {
  return {
    name: 'tessera-r-engine',
    configureServer(server) {
      const { REngine } = require('./engine/rbridge.cjs');
      const engine = new REngine({ engineDir: path.resolve(__dirname, 'engine') });
      const con = new REngine({ engineDir: path.resolve(__dirname, 'engine'), script: 'console_engine.R', timeoutMs: 15 * 60 * 1000 });
      server.middlewares.use('/api/console', (req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const { cmd, args } = JSON.parse(body || '{}');
            if (cmd === '__restart') { await con.restart(); res.end(JSON.stringify({ ok: true, result: true })); return; }
            res.end(JSON.stringify({ ok: true, result: await con.call(cmd, args) }));
          } catch (e) {
            res.end(JSON.stringify({ ok: false, error: (e as Error).message }));
          }
        });
      });
      server.middlewares.use('/api/r', (req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const { cmd, args } = JSON.parse(body || '{}');
            const result = cmd === '__status' ? await engine.start() : await engine.call(cmd, args);
            res.end(JSON.stringify({ ok: true, result }));
          } catch (e) {
            res.end(JSON.stringify({ ok: false, error: (e as Error).message }));
          }
        });
      });
    }
  };
}

export default defineConfig({
  define: { __TESSERA_VERSION__: JSON.stringify(require('./package.json').version) },
  base: './',
  plugins: [react(), rEnginePlugin()],
  server: { port: 5173, strictPort: true }
});
