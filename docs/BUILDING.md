# Building Tessera

Tessera is an Electron app (React + TypeScript, built with Vite) that talks to a bundled R through a small JSON-lines bridge. A development checkout uses the R on your computer; the installers carry their own copy of R.

## Requirements

- **Node.js 20 or newer** (`node scripts/check-node.cjs` checks this before every build)
- **R 4.3 or newer** with `jsonlite`, `survival`, `lme4`, `lmerTest`, `emmeans` and `ggplot2`:
  ```r
  install.packages(c("jsonlite", "survival", "lme4", "lmerTest", "emmeans", "ggplot2"))
  ```
- For the Windows bundle: `curl`, `unzip` and `innoextract` (macOS: `brew install innoextract`; Debian/Ubuntu: `apt install innoextract`)

## Development

```bash
npm install
npm run dev     # Vite dev server + Electron, with hot reload
npm run web     # the interface alone in a browser at http://localhost:5173 (R features need the desktop app)
```

In development Tessera looks for `Rscript` in the usual install locations (CRAN's R.framework, Homebrew, `/usr/local`, `C:\Program Files\R\…`) and on your PATH. To use a specific R, set `TESSERA_R_HOME` to its home folder.

## Tests

```bash
npm test                 # all of the below
npm run test:engine      # the R engine against reference values (needs R)
npx vitest run           # unit and rendering tests
npx tsc --noEmit         # type check
```

Optional extra checks:

- `TESSERA_SAMPLES=/path/to/folder npx vitest run tests/render-gallery.test.tsx` renders every graph in your own `.tessera` projects to `GALLERY_OUT` (default `/tmp/gallery.html`).

## Installers

### macOS (Apple silicon)

```bash
npm run dist:mac        # bundles R from CRAN's R.framework into build/R, then builds the .dmg
npm run dist:mac:nor    # the same, reusing an existing build/R
```

`scripts/bundle-r.sh` copies the R installed from CRAN (`/Library/Frameworks/R.framework`) together with the packages above and everything they import, makes it relocatable, and writes `build/R/R-PACKAGE-LICENSES.txt`.

**Signing.** Release builds use `npm run dist:mac:signed`: they are signed with the Developer ID Application certificate in the login keychain and notarised by Apple with the `notarytool` keychain profile `tessera-notary` (create it once with `xcrun notarytool store-credentials`). Signed builds also make the `.zip` and `latest-mac.yml` that the Mac updater uses. Builds without a certificate (`dist:mac`, `dist:mac:nor`) are signed ad hoc after packing (`scripts/after-pack.cjs`); other Macs then open them only after **Open Anyway**, and they show an update notice instead of updating themselves.

### Windows (x64)

```bash
npm run bundle-r-win    # downloads R for Windows and the packages from CRAN into build/R-win (runs on macOS or Linux)
npm run dist:win        # builds Tessera-Setup-<version>.exe
```

The Windows installer can be built on a Mac; electron-builder takes care of it. The installer is not code-signed, so Windows SmartScreen asks before running it the first time.

### Linux (x64)

```bash
npm run bundle-r-linux   # downloads a portable R and its packages (Posit's builds for glibc 2.28) into build/R-linux
npm run dist:linux       # release/Tessera-<version>-linux-x64.AppImage and .deb, and latest-linux.yml
```

Runs on Linux, and needs `curl` and `squashfs-tools`. The app starts through `scripts/linux-start.sh`, which switches Chromium's sandbox off only where the system doesn't allow an AppImage to use it (Ubuntu 24.04, for example). The .deb sets the sandbox up when it is installed. The packages pass automatic tests on several distributions, but haven't been tested on a real Linux desktop yet.

## Voice control

```bash
bash scripts/get-voice.sh mac     # or win, or linux: fills build/voice-<system>
```

Voice control needs a speech model and a small program that runs it (about 170 MB together). The script downloads them from npm and from the sherpa-onnx releases and checks every file against a known checksum. Run it once for each system before building its installer. Without them Tessera works as usual, only without the **Speak** button. To try voice in a development checkout, set `TESSERA_VOICE` to the folder. With `TESSERA_VOICE_TEST=1`, the tests in `tests/e2e/voice*.cjs` use a sound file instead of the microphone.

## Releasing

1. Update `version` in `package.json` and add the changes to `CHANGELOG.md`.
2. Regenerate the acknowledgements after bundling R: `npm run acknowledgements` (updates `ACKNOWLEDGEMENTS.md` and the list shown in the app).
3. Run `npm test`.
4. Build: `npm run dist:mac:signed` (on a Mac), `npm run dist:win` (on a Mac or Linux) and `npm run dist:linux` (on Linux). Each needs its bundled R (`bundle-r`, `bundle-r-win`, `bundle-r-linux`) and its voice parts (`scripts/get-voice.sh`) in `build/` first.
5. Create a GitHub release tagged `v<version>` and attach, from `release/`: the `.dmg`, the Mac `.zip`, the `.exe`, the `.AppImage`, the `.deb`, the `.blockmap` files, and `latest-mac.yml`, `latest.yml` and `latest-linux.yml`. Installed copies read the `.yml` files to find updates, so publish the release only when all files are there.

## Project layout

```
electron/   main process: window, menus, file dialogs, the R bridge process
engine/     R: every analysis (engine.R reads JSON requests on stdin and answers on stdout)
src/        the interface (React + TypeScript)
  model/    tables, analyses, curve-fit equations, figure layouts, file formats
  graph/    SVG graphs
  components/  panels, dialogs and views
tests/      vitest tests and the R engine checks
scripts/    bundling R, signing, checks
build/      icons, licence text and entitlements used by electron-builder (build/R, build/R-win, build/R-linux and build/voice-* are generated)
docs/       this documentation
```
