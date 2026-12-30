// After electron-builder: gives the AppImage the current AppImage start-up code, which needs no extra library
// (electron-builder's older one needs libfuse2, which Ubuntu 22.04 and later do not install), and writes the new size
// and checksum to latest-linux.yml, from which Tessera updates itself. Needs unsquashfs and mksquashfs (squashfs-tools).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dir = path.join(root, 'release'), name = fs.readdirSync(dir).find((f) => f.startsWith(`Tessera-${version}-linux`) && f.endsWith('.AppImage'));
const file = path.join(dir, name), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'appimage-'));

// the disk image starts where the start-up program (an ELF file) ends
const head = Buffer.alloc(64); const fd = fs.openSync(file, 'r'); fs.readSync(fd, head, 0, 64, 0); fs.closeSync(fd);
const offset = Number(head.readBigUInt64LE(40)) + head.readUInt16LE(58) * head.readUInt16LE(60);
execFileSync('unsquashfs', ['-q', '-n', '-o', String(offset), '-d', path.join(tmp, 'app'), file], { stdio: 'inherit' });
// a plain start instead of electron-builder's, which shows the licence and asks for agreement first
fs.copyFileSync(path.join(root, 'scripts', 'linux-apprun.sh'), path.join(tmp, 'app', 'AppRun'));
fs.chmodSync(path.join(tmp, 'app', 'AppRun'), 0o755);
const entryFile = path.join(tmp, 'app', 'tessera.desktop');
fs.writeFileSync(entryFile, fs.readFileSync(entryFile, 'utf8').replace('AppRun --no-sandbox %U', 'AppRun %U'));
// belongs to the .deb only: with it, the AppImage would try to update itself as a .deb
fs.rmSync(path.join(tmp, 'app', 'resources', 'package-type'), { force: true });
execFileSync('mksquashfs', [path.join(tmp, 'app'), path.join(tmp, 'fs'), '-root-owned', '-noappend', '-quiet', '-no-progress', '-comp', 'zstd', '-Xcompression-level', '19', '-b', '256K'], { stdio: 'inherit' });
execFileSync('curl', ['-fsSL', '-o', path.join(tmp, 'runtime'), 'https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-x86_64']);
fs.writeFileSync(file, Buffer.concat([fs.readFileSync(path.join(tmp, 'runtime')), fs.readFileSync(path.join(tmp, 'fs'))]));
fs.chmodSync(file, 0o755);
fs.rmSync(tmp, { recursive: true, force: true });

const sum = (f) => createHash('sha512').update(fs.readFileSync(f)).digest('base64');
const deb = name.replace('x64.AppImage', 'x64.deb');
const entry = (f) => `  - url: ${f}\n    sha512: ${sum(path.join(dir, f))}\n    size: ${fs.statSync(path.join(dir, f)).size}\n`;
fs.writeFileSync(path.join(dir, 'latest-linux.yml'), `version: ${version}\nfiles:\n${entry(name)}${entry(deb)}path: ${name}\nsha512: ${sum(file)}\nreleaseDate: '${new Date().toISOString()}'\n`);
console.log(`Finished ${name}`);
