// Bridge between Node (Electron main process or the dev server) and the R engine.
// Starts one long-lived Rscript process and exchanges line-delimited JSON with it.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

/** A copy of R shipped inside the app (Resources/R), started through its relocatable bin/R script. */
function findBundledR(dirs = []) {
  const all = [...(process.env.TESSERA_R_HOME ? [process.env.TESSERA_R_HOME] : []), ...dirs];
  for (const d of all) {
    if (process.platform === 'win32') {
      // R for Windows is relocatable: Rscript.exe finds its home from its own location
      const r = path.join(d, 'bin', 'x64', 'Rscript.exe');
      if (fs.existsSync(r)) return r;
      continue;
    }
    const r = path.join(d, 'bin', 'R');
    if (fs.existsSync(r) && fs.existsSync(path.join(d, 'bin', 'exec', 'R'))) return r;
  }
  return null;
}

/** R installed the usual way on Windows: C:\Program Files\R\R-x.y.z (newest first). */
function windowsInstalls() {
  const out = [];
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean)) {
    const root = path.join(base, 'R');
    try {
      fs.readdirSync(root).filter((n) => /^R-\d/.test(n)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
        .forEach((n) => out.push(path.join(root, n, 'bin', 'x64', 'Rscript.exe'), path.join(root, n, 'bin', 'Rscript.exe')));
    } catch (_) { /* not there */ }
  }
  return out;
}

function findRscript(extraDirs = []) {
  const candidates = [];
  if (process.env.TESSERA_RSCRIPT) candidates.push(process.env.TESSERA_RSCRIPT);
  if (process.platform === 'win32') candidates.push(...windowsInstalls());
  candidates.push(
    '/Library/Frameworks/R.framework/Resources/bin/Rscript', // CRAN installer (macOS)
    '/opt/homebrew/bin/Rscript', // Homebrew, Apple Silicon
    '/usr/local/bin/Rscript',
    '/usr/bin/Rscript'
  );
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (_) { /* ignore */ }
  }
  // fall back to PATH lookup
  const PATH = (process.env.PATH || '').split(path.delimiter);
  for (const d of PATH) {
    const c = path.join(d, process.platform === 'win32' ? 'Rscript.exe' : 'Rscript');
    if (fs.existsSync(c)) return c;
  }
  return null;
}

class REngine {
  constructor({ engineDir, bundledRDirs = [], timeoutMs = 120000, script = 'engine.R', cwd } = {}) {
    this.engineDir = engineDir || __dirname;
    this.script = script;
    this.cwd = cwd;
    this.bundledRDirs = bundledRDirs;
    this.timeoutMs = timeoutMs;
    this.proc = null;
    this.pending = new Map();
    this.nextId = 1;
    this.readyPromise = null;
    this.status = { ready: false, error: null, rscript: null, r_version: null };
  }

  start() {
    if (this.readyPromise) return this.readyPromise;
    const bundled = findBundledR(this.bundledRDirs);
    const rscript = bundled ?? findRscript();
    this.status.rscript = rscript;
    this.status.bundled = !!bundled;
    if (!rscript) {
      this.status.error = process.platform === 'win32'
        ? 'R was not found. Install R for Windows from https://cran.r-project.org/bin/windows/base/ and restart the app.'
        : 'R was not found. Install R for Apple silicon from https://cran.r-project.org/bin/macosx/ and restart the app.';
      this.readyPromise = Promise.reject(new Error(this.status.error));
      this.readyPromise.catch(() => {});
      return this.readyPromise;
    }
    this.readyPromise = new Promise((resolve, reject) => {
      const script = path.join(this.engineDir, this.script);
      // force a UTF-8 locale so names like µM, °C or Šídák survive the round trip
      // (R 4.2+ on Windows is UTF-8 throughout, and does not know these locale names)
      const utf8 = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';
      const env = process.platform === 'win32' ? { ...process.env } : { ...process.env, LANG: utf8, LC_ALL: utf8 };
      env.TESSERA_ENGINE_DIR = this.engineDir;
      let args = ['--vanilla', script];
      if (bundled) {
        // use only the bundled packages, never the user's own R library
        Object.assign(env, { TESSERA_BUNDLED_R: '1', R_LIBS_USER: '', R_LIBS_SITE: '', R_LIBS: '' });
        delete env.R_HOME;
        args = process.platform === 'win32' ? ['--vanilla', script] : ['--vanilla', '--no-echo', `--file=${script}`];
      }
      // windowsHide: no console window flashing up on Windows
      const proc = spawn(rscript, args, { stdio: ['pipe', 'pipe', 'pipe'], env, windowsHide: true, ...(this.cwd ? { cwd: this.cwd } : {}) });
      this.proc = proc;
      let gotReady = false;
      let stderr = '';
      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch (_) { return; } // ignore non-JSON output from R
        if (!gotReady) {
          gotReady = true;
          if (msg.ready) {
            this.status.ready = true;
            this.status.r_version = msg.r_version;
            resolve(this.status);
          } else {
            this.status.error = msg.error || 'The R engine failed to start';
            reject(new Error(this.status.error));
          }
          return;
        }
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error || 'R error'));
      });
      proc.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 20000) stderr = stderr.slice(-20000); });
      proc.on('error', (err) => { this.status.error = err.message; if (!gotReady) reject(err); });
      proc.on('exit', (code) => {
        this.status.ready = false;
        const err = new Error(`The R engine stopped (exit code ${code}). ${stderr.trim().split('\n').slice(-3).join(' ')}`);
        for (const [, p] of this.pending) { clearTimeout(p.timer); p.reject(err); }
        this.pending.clear();
        if (!gotReady) reject(err);
        this.proc = null;
        this.readyPromise = null; // allow restart on next call
      });
    });
    this.readyPromise.catch(() => {});
    return this.readyPromise;
  }

  async call(cmd, args = {}) {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`R took longer than ${Math.round(this.timeoutMs / 1000)} s to answer`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(JSON.stringify({ id, cmd, args }) + '\n');
    });
  }

  /** Stop R (whatever it is doing) and start a fresh one. */
  async restart() {
    const p = this.proc;
    if (p) await new Promise((resolve) => { p.once('exit', resolve); this.stop(); setTimeout(resolve, 3000); });
    this.proc = null; this.readyPromise = null;
    return this.start();
  }

  stop() {
    if (this.proc) { try { this.proc.stdin.end(); this.proc.kill(); } catch (_) { /* ignore */ } }
  }
}

module.exports = { REngine, findRscript, findBundledR };
