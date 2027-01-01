// Builds the acknowledgements from what Tessera actually ships:
//   ACKNOWLEDGEMENTS.md           (for people reading the repository)
//   src/acknowledgements.json     (shown in the app: More ▸ Acknowledgements)
// Sources: the JavaScript packages installed for production (node_modules), the R packages in a bundled R library
// (build/R-win/library by default, the larger of the two bundles; or the folder given as the first argument),
// plus colour palettes and statistical methods listed below by hand.
//
// Usage: node scripts/acknowledgements.mjs [path/to/R/library]     (run after npm install and bundling R)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

// ---------- JavaScript packages that end up in the app
const firstCopyright = (dir) => {
  const lic = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  if (!lic) return null;
  const line = readFileSync(path.join(dir, lic), 'utf8').split('\n').find((l) => /copyright\s*(\(c\)|©|\d{4})/i.test(l));
  return line ? line.trim().replace(/^[#*\s]+/, '').replace(/\s*<[^>]*@[^>]*>/g, '').replace(/\s+/g, ' ').slice(0, 160) : null;
};
const person = (a) => (!a ? null : typeof a === 'string' ? a.replace(/\s*[<(].*$/, '').trim() : a.name ?? null);
const repoUrl = (p) => {
  const r = typeof p.repository === 'string' ? p.repository : p.repository?.url;
  const u = p.homepage ?? r ?? null;
  return u ? (/^[\w.-]+\/[\w.-]+$/.test(u) ? `https://github.com/${u}` : u).replace(/^git\+/, '').replace(/\.git$/, '').replace(/^git:\/\//, 'https://').replace(/^github:/, 'https://github.com/') : null;
};
const listed = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: root, encoding: 'utf8' })
  .split('\n').map((l) => l.trim()).filter((l) => l && l !== root && l.includes('node_modules'));
const seen = new Set();
const js = [];
for (const dir of listed) {
  const pj = path.join(dir, 'package.json');
  if (!existsSync(pj)) continue;
  const p = JSON.parse(readFileSync(pj, 'utf8'));
  const key = `${p.name}@${p.version}`;
  if (seen.has(key)) continue;
  seen.add(key);
  js.push({ name: p.name, version: p.version, license: typeof p.license === 'string' ? p.license : p.license?.type ?? (p.licenses?.[0]?.type ?? 'see package'),
            authors: person(p.author) ?? (p.contributors ?? []).map(person).filter(Boolean).slice(0, 3).join(', ') ?? null,
            copyright: firstCopyright(dir), url: repoUrl(p), direct: Object.keys(pkg.dependencies).includes(p.name) });
}
js.sort((a, b) => (a.direct === b.direct ? a.name.localeCompare(b.name) : a.direct ? -1 : 1));
// full licence texts (MIT, ISC, BSD and Apache require them to travel with the software)
const STD = {
  MIT: (who) => `MIT License\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`,
  ISC: (who) => `ISC License\n\nCopyright (c) ${who}\n\nPermission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
};
const licTexts = [];
for (const dir of listed) {
  const pj = path.join(dir, 'package.json'); if (!existsSync(pj)) continue;
  const p = JSON.parse(readFileSync(pj, 'utf8'));
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)([.-].*)?(\.(md|txt))?$/i.test(f));
  const body = files.map((f) => readFileSync(path.join(dir, f), 'utf8').trim()).join('\n\n');
  if (!licTexts.some((x) => x.startsWith(`${p.name} ${p.version}`))) licTexts.push(`${p.name} ${p.version} (${typeof p.license === 'string' ? p.license : 'see below'})\n${'-'.repeat(60)}\n${body || (STD[p.license] ? `(The package ships no licence file; standard ${p.license} text with the author named in its package.json.)\n\n${STD[p.license](person(p.author) ?? ((p.contributors ?? []).map(person).filter(Boolean).join(', ') || `${p.name} authors`))}` : `Licence: ${p.license}.`)}`);
}
const ev = JSON.parse(readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;

// ---------- R and R packages
const lib = process.argv[2] ?? path.join(root, 'build/R-win/library');
const parseDcf = (txt) => {
  const out = {}; let k = null;
  for (const line of txt.replace(/\r/g, '').split('\n')) {
    if (/^\s/.test(line) && k) out[k] += ' ' + line.trim();
    else { const m = line.match(/^([A-Za-z0-9@/.]+):\s*(.*)$/); if (m) { k = m[1]; out[k] = m[2]; } }
  }
  return out;
};
const dropBrackets = (t) => { let prev; do { prev = t; t = t.replace(/\s*\([^()]*\)/g, '').replace(/\s*\[[^\[\]]*\]/g, ''); } while (t !== prev); return t.replace(/\s*[([].*$/, ''); };
const cleanAuthors = (a) => dropBrackets((a ?? '').replace(/<[^>]*>/g, ''))
  .replace(/\s+/g, ' ').replace(/\s*,\s*,/g, ',').trim();
const shorten = (a, n = 4) => { const parts = a.split(/,\s*|\s+and\s+/).map((x) => x.trim()).filter(Boolean); return parts.length > n ? `${parts.slice(0, n).join(', ')} and others` : parts.join(', '); };
let rVersion = null;
let rYear = null;
const rpkgs = [];
if (existsSync(lib)) {
  for (const d of readdirSync(lib).sort((a, b) => a.localeCompare(b))) {
    const f = path.join(lib, d, 'DESCRIPTION');
    if (!existsSync(f)) continue;
    const x = parseDcf(readFileSync(f, 'utf8'));
    if (x.Priority === 'base') { rVersion ??= x.Version; continue; } // part of R itself
    rpkgs.push({ name: x.Package, version: x.Version, license: (x.License ?? '').replace(/\s*\|\s*file LICEN[CS]E/g, '').replace(/\s*\+\s*file LICEN[CS]E/g, ''),
                 authors: shorten(cleanAuthors(x.Author ?? x.Maintainer)), title: x.Title, url: (x.URL ?? '').split(/[,\s]+/)[0] || `https://cran.r-project.org/package=${x.Package}`,
                 recommended: x.Priority === 'recommended' });
  }
  // how each package asks to be cited: R's citation() reads the package's own CITATION file, or builds the
  // standard citation from its DESCRIPTION when there is none
  try {
    const code = `lib <- commandArgs(TRUE)[1]; out <- list()
      for (p in list.files(lib)) { d <- read.dcf(file.path(lib, p, "DESCRIPTION")); if ("Priority" %in% colnames(d) && d[1, "Priority"] == "base") next
        ci <- tryCatch(utils::citation(p, lib.loc = lib, auto = if (file.exists(file.path(lib, p, "CITATION"))) NULL else TRUE), error = function(e) NULL)
        if (!is.null(ci)) out[[p]] <- list(own = file.exists(file.path(lib, p, "CITATION")), text = vapply(seq_along(ci), function(i) gsub("[[:space:]]+", " ", paste(format(ci[i], style = "text"), collapse = " ")), "")) }
      cat(jsonlite::toJSON(out, auto_unbox = FALSE))`;
    const cites = JSON.parse(execFileSync('Rscript', ['--vanilla', '-e', code, lib], { encoding: 'utf8', env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } }));
    for (const p of rpkgs) { const c = cites[p.name]; if (c) { p.cite = c.text.map((t) => t.replace(/_([^_]+)_/g, '$1').replace(/\*([^*]+)\*/g, '$1')); p.ownCitation = !!c.own?.[0]; } }
  } catch (e) { console.warn('Could not read package citations (needs Rscript with jsonlite):', e.message.split('\n')[0]); }
  // the year R cites itself with: the year this R was built
  const baseDesc = path.join(lib, 'base', 'DESCRIPTION');
  if (existsSync(baseDesc)) rYear = (parseDcf(readFileSync(baseDesc, 'utf8')).Built ?? '').match(/(20\d\d)-/)?.[1] ?? null;
} else {
  console.warn(`No R library at ${lib}: R packages left out. Bundle R first (npm run bundle-r-win) or pass the library folder.`);
}

// ---------- by hand: palettes and methods
// credits as each source asks for them (checked on their own pages); "required" marks wording a licence prescribes
const palettes = [
  { name: 'Blues, Reds, Greens, Purples, Pastel', credit: 'This product includes color specifications and designs developed by Cynthia Brewer (http://colorbrewer.org/).', required: true, url: 'https://colorbrewer2.org' },
  { name: 'Okabe–Ito colour-blind-safe palette', credit: 'Masataka Okabe and Kei Ito, Color Universal Design (CUD): how to make figures and presentations that are friendly to colorblind people (2002, revised 2008)', url: 'https://jfly.uni-koeln.de/color/' },
  { name: 'Viridis, Magma, Plasma', credit: 'Stéfan van der Walt and Nathaniel Smith, designed for matplotlib (CC0)', url: 'https://bids.github.io/colormap/' },
  { name: 'Cividis', credit: 'Nuñez JR, Anderton CR, Renslow RS (2018). Optimizing colormaps with consideration for color vision deficiency to enable accurate interpretation of scientific data. PLOS ONE 13(7): e0199239. doi:10.1371/journal.pone.0199239', url: 'https://doi.org/10.1371/journal.pone.0199239' },
  { name: 'Tol bright, muted and vibrant', credit: 'Paul Tol, Colour Schemes, SRON Netherlands Institute for Space Research technical note', url: 'https://personal.sron.nl/~pault/' },
  { name: 'Ten distinct', credit: 'Tableau 10 palette, Tableau Software (colours designed by Maureen Stone)', url: 'https://www.tableau.com/blog/colors-upgrade-tableau-10-56782' },
  { name: 'Sunset', credit: 'IBM Design Library colour-blind-safe palette', url: 'https://www.ibm.com/design/language/color/' },
  { name: 'Journal', credit: 'Colours from the ggsci R package: Xiao N. ggsci: Scientific Journal and Sci-Fi Themed Color Palettes for ggplot2 (GPL-3)', url: 'https://nanx.me/ggsci/' },
  { name: 'Vivid', credit: 'Sasha Trubetskoy, List of 20 Simple, Distinct Colors', url: 'https://sashamaps.net/docs/resources/20-colors/' },
  { name: 'ggprism palettes (only if the ggprism R package is installed on your computer)', credit: 'Dawson C. ggprism: A ggplot2 extension inspired by GraphPad Prism (GPL-3)', url: 'https://csdaw.github.io/ggprism/' },
];
// the parts of voice control (scripts/get-voice.sh); their licence texts are in the app under voice/licences
const voice = [
  { name: 'Moonshine', credit: 'speech recognition model for English (base), Copyright (c) 2025 Useful Sensors, Inc. (dba Moonshine AI), MIT', url: 'https://github.com/moonshine-ai/moonshine' },
  { name: 'sherpa-onnx 2.0.4', credit: 'runs the model, by the k2-fsa / Next-gen Kaldi project, Apache-2.0. Its library also contains espeak-ng (GPL-3.0-or-later) and other parts Tessera does not use', url: 'https://github.com/k2-fsa/sherpa-onnx' },
  { name: 'ONNX Runtime', credit: 'Copyright (c) Microsoft Corporation, MIT', url: 'https://github.com/microsoft/onnxruntime' },
  { name: 'Silero VAD', credit: 'finds where someone is speaking, Copyright (c) 2020-present Silero Team, MIT', url: 'https://github.com/snakers4/silero-vad' },
];
const methods = [
  'Aligned rank transform ANOVA: Wobbrock JO, Findlater L, Gergle D, Higgins JJ (2011). The Aligned Rank Transform for Nonparametric Factorial Analyses Using Only ANOVA Procedures. Proceedings of CHI 2011, 143–146. doi:10.1145/1978942.1978963. Results checked against Kay M, Wobbrock JO. ARTool: Aligned Rank Transform for Nonparametric Factorial ANOVAs. R package. doi:10.5281/zenodo.594511',
  'Mixed models, estimated marginal means and survival analysis use lme4, lmerTest, emmeans and survival: see the R packages for their citations.',
  'Outliers (ROUT): Motulsky HJ, Brown RE (2006). Detecting outliers when fitting data with nonlinear regression: a new method based on robust nonlinear regression and the false discovery rate. BMC Bioinformatics 7:123. doi:10.1186/1471-2105-7-123',
  'Sphericity correction: Greenhouse SW, Geisser S (1959). On methods in the analysis of profile data. Psychometrika 24:95–112.',
  'Multiple comparisons: Tukey JW (1949); Šidák Z (1967); Holm S (1979); Dunnett CW (1955); Dunn OJ (1964); Games PA, Howell JF (1976); Benjamini Y, Hochberg Y (1995).',
  "Normality: D'Agostino RB, Belanger A, D'Agostino RB Jr (1990); Anderson TW, Darling DA (1952); Shapiro SS, Wilk MB (1965). QQ plot positions: Blom G (1958).",
];

const data = { generated: new Date().toISOString().slice(0, 10), tessera: pkg.version,
  r: { version: rVersion, license: 'GPL-2 | GPL-3', authors: 'R Core Team', url: 'https://www.r-project.org',
       cite: `R Core Team (${rYear ?? new Date().getFullYear()}). R: A Language and Environment for Statistical Computing. R Foundation for Statistical Computing, Vienna, Austria. https://www.R-project.org/` },
  rPackages: rpkgs, electron: { version: ev, license: 'MIT', note: 'includes Chromium and Node.js; their licences ship with the app (LICENSES.chromium.html)' },
  js, voice, palettes, methods };
writeFileSync(path.join(root, 'THIRD_PARTY_LICENSES.txt'), [
  'Licence texts of the JavaScript libraries included in Tessera.',
  'R and the R packages carry their own licence files inside the app (R/COPYING, R/share/licenses, R/R-PACKAGE-LICENSES.txt and each package folder);',
  "Electron's, Chromium's and Node.js's licences ship with the app as LICENSE.electron.txt and LICENSES.chromium.html.", '', '',
  ...licTexts].join('\n\n') + '\n');
writeFileSync(path.join(root, 'src/acknowledgements.json'), JSON.stringify(data, null, 1) + '\n');

// ---------- markdown
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const md = [];
md.push('# Acknowledgements', '',
  'Tessera stands on the work of many people. This page lists the open-source software it includes, with each project’s preferred citation, and the methods and colour schemes it uses. Thank you to all of them.', '',
  `_Generated by \`scripts/acknowledgements.mjs\` from the Windows version. The Mac and Linux versions contain the same software, with slightly different versions of R and some packages (each app lists its own in R/R-PACKAGE-LICENSES.txt); the Linux version also carries the system libraries R uses (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). The same list is in the app under **⋯ ▸ Acknowledgements**. Full licence texts of the JavaScript libraries are in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt); R and its packages ship their own licence files inside the app._`, '',
  '## R', '',
  `Every analysis runs in **R**${rVersion ? ` ${rVersion}` : ''}, licensed GPL-2 | GPL-3. Please cite R as:`, '',
  `> ${data.r.cite}`, '',
  `### R packages bundled with Tessera (${rpkgs.length})`, '',
  '| Package | Version | Authors | Licence |', '|---|---|---|---|',
  ...rpkgs.map((p) => `| [${p.name}](${p.url}) | ${p.version} | ${esc(p.authors)} | ${esc(p.license)} |`), '',
  'The macOS and Windows installers can bundle slightly different versions; each app lists its own in `R/R-PACKAGE-LICENSES.txt`.', '',
  '### How to cite the R packages', '',
  'As each package asks to be cited: from its own CITATION file where it has one (marked ★), otherwise R’s standard citation of the package.', '',
  ...rpkgs.map((p) => `- **${p.name}**${p.ownCitation ? ' ★' : ''}: ${(p.cite ?? [`${p.authors}. ${p.name}: ${p.title}. R package version ${p.version}.`]).join(' Also: ')}`), '',
  '## JavaScript', '',
  `The app is built with **Electron** ${ev} (MIT), which includes Chromium and Node.js; their licences ship with the app.`, '',
  `Libraries the app uses, with everything they depend on (${js.length}):`, '',
  '| Library | Version | Copyright | Licence |', '|---|---|---|---|',
  ...js.map((p) => `| ${p.url ? `[${p.name}](${p.url})` : p.name} | ${p.version} | ${esc(p.copyright ?? p.authors ?? '')} | ${esc(p.license)} |`), '',
  'Development tools, not part of the installed app: ' + Object.keys(pkg.devDependencies).sort().join(', ') + '.', '',
  '## Voice control (trial)', '',
  'What listens when you click **Speak**. All of it runs on your computer. The full licence texts are in the app, in `voice/licences`.', '',
  ...voice.map((p) => `- **${p.name}**: ${p.credit}. ${p.url}`), '',
  '## Colour palettes', '',
  ...palettes.map((p) => `- **${p.name}**: ${p.credit}${p.required ? ' _(attribution required by the ColorBrewer licence)_' : ''} ${p.url}`), '',
  '## Statistical methods', '',
  ...methods.map((m) => `- ${m}`), '',
  '## Icons', '', 'The lab icons in the figure editor were drawn for Tessera.', '');
writeFileSync(path.join(root, 'ACKNOWLEDGEMENTS.md'), md.join('\n'));
console.log(`Acknowledgements: R ${rVersion ?? '?'} + ${rpkgs.length} R packages, Electron ${ev} + ${js.length} JavaScript packages, ${palettes.length} palettes, ${methods.length} method references`);
