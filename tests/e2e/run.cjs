// JOBS="script|argument|argument;script…" : runs them one after the other and keeps what they print in out/logs
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const out = path.join(process.env.TESSERA_TEST_OUT, 'logs'); fs.mkdirSync(out, { recursive: true });
for (const j of process.env.JOBS.split(';')) {
  const [s, ...a] = j.split('|'); console.log(`\n######## ${j}`);
  const r = spawnSync(process.execPath, [path.join(__dirname, s + '.cjs'), ...a], { encoding: 'utf8', timeout: 45 * 60000, maxBuffer: 1e8 });
  const text = `${r.stdout}\n${r.stderr}\nexit ${r.status}`; console.log(text); fs.writeFileSync(path.join(out, j.replace(/[^a-z0-9]+/gi, '_') + '.txt'), text);
}
