# Third-party software

The full list, with authors, versions and preferred citations, is in [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) (also shown in the app under ⋯ → Acknowledgements). The full licence texts of the JavaScript libraries are in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt), which is also built into the app.

Tessera's own code is licensed under the GPL-3.0-or-later. The installers also contain the following software, each under its own licence.

## R and R packages (bundled in the installers)

- **R** (The R Foundation for Statistical Computing): GPL-2 | GPL-3. https://www.r-project.org. The licence text is included as `R/COPYING`. R's source code is available from CRAN: https://cran.r-project.org.
- **R packages** used by Tessera and everything they depend on, including jsonlite (MIT), survival (LGPL ≥ 2), lme4, lmerTest, emmeans, Matrix, nlme and MASS (GPL), ggplot2 (MIT), and Rcpp and RcppEigen (GPL ≥ 2).

The exact list of bundled packages, with versions and licences, is written to `R/R-PACKAGE-LICENSES.txt` inside the app when it is built (`scripts/bundle-r.sh` on macOS, `scripts/bundle-r-win.sh` for Windows, `scripts/bundle-r-linux.sh` for Linux). Each package's own licence file is included in its folder. Source code for every package is available from CRAN at `https://cran.r-project.org/package=<name>`.

**Linux only.** The bundled R is Posit's portable build (https://github.com/rstudio/r-builds). It carries the system libraries R uses, taken from AlmaLinux 8, such as cairo, pango, fontconfig, freetype, ICU, libcurl, OpenSSL, readline, PCRE and the GCC run-time libraries, and OpenBLAS (BSD-3-Clause). Each is under its own free licence. `R/sbom.cdx.json` in the app lists the libraries with their exact versions, and their source code is available from https://vault.almalinux.org and https://repo.almalinux.org.

## JavaScript libraries (bundled in the app)

| Library | Licence |
|---|---|
| React, React DOM | MIT |
| d3-scale | ISC |
| fflate | MIT |
| PptxGenJS | MIT |
| SheetJS Community Edition (xlsx) | Apache-2.0 |
| Electron (application shell, including Chromium and Node.js) | MIT, plus the licences listed in Electron's `LICENSES.chromium.html` (shipped with the app) |

## Voice control (bundled in the installers)

| Part | Licence |
|---|---|
| Moonshine, speech recognition model for English | MIT, Copyright (c) 2025 Useful Sensors, Inc. (dba Moonshine AI) |
| sherpa-onnx | Apache-2.0; its library also contains espeak-ng (GPL-3.0-or-later) and other parts Tessera does not use |
| ONNX Runtime | MIT, Copyright (c) Microsoft Corporation |
| Silero VAD | MIT, Copyright (c) 2020-present Silero Team |

The full licence texts are in the app under `voice/licences` and here in [scripts/voice-licences](scripts/voice-licences). Source code: https://github.com/k2-fsa/sherpa-onnx.

Development tools (Vite, TypeScript, Vitest, electron-builder and others) are not part of the installed app. Their licences are in `node_modules` after `npm install`.
