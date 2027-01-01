# Architecture

```
┌──────────────────────── Electron ────────────────────────┐
│  main process (electron/main.cjs)                         │
│   window, menus, file dialogs, recent files               │
│   R bridge (engine/rbridge.cjs) ── JSON lines ──► R      │
│                                     stdin/stdout          │
│  console R (engine/console_engine.R) ◄── JSON lines      │
│  agent connection (electron/agent.cjs), off by default:  │
│   MCP over HTTP on 127.0.0.1, key required                │
│  renderer (src/, React + TypeScript)                       │
│   tables, graphs (SVG), figures, results, code mode,      │
│   R console                                                │
└───────────────────────────────────────────────────────────┘
                  R process (engine/engine.R)
       analyses.R, analyses2.R, analyses3.R, normality.R
               curvefit.R, simulate.R
```

## The R engine

- **One long-lived process.** `engine/rbridge.cjs` starts a single `Rscript engine/engine.R` and sends requests as one JSON object per line: `{ id, cmd, args }`. R answers with `{ id, ok, result }` or `{ id, ok: false, error }`.
- **Which R.** The bundled R inside the app comes first (and then only its own packages are used), then `TESSERA_R_HOME`, then the usual install locations and the PATH.
- **Commands** (see `dispatch()` in `engine/engine.R`): `column_test`, `grouped_test`, `xy_test` (including curve fits), `contingency_test`, `survival_test`, `nested_test`, `multivar_test` (including models), `outliers`, `power`, `simulate_column`, `simulate_xy`, `monte_carlo`, `adjust_p` and `run_r`. Each is a plain R function that takes a list and returns a list. Every result includes the R code that reproduces it (`rcode`).
- **The code names the data.** Along with the values, the app sends the R expression that reads each column (`src/model/dataRefs.ts`), and the engine puts it into `rcode`. These texts are only shown, never run by the engine.
- **No state between requests.** Every request carries its data, so results depend only on the request.

## The R console

- **A second R process** (`engine/console_engine.R`, started by the same bridge with `script: 'console_engine.R'`), so console code can take as long as it likes without holding up analyses. **Stop** and **Restart R** kill and restart only this process.
- **The workspace is R's global environment**, as in any console. Tessera's own code lives inside a `local()` block and the `tessera_*()` functions are attached on the search path, so `rm(list = ls())` can't break it.
- **State.** With each command the app sends `state` (from `controlState()` in `src/model/control.ts`): the experiments, their analyses, results and graph settings, and the data of tables that changed since the last command. R rebuilds `d`, `long` and `experiments` only when the data changed.
- **Actions.** The `tessera_*()` functions don't change anything themselves: they queue actions (`select`, `do`, `graph`, `set_value`, `figure`, `export_all` and so on; the list is `ControlAction` in `src/model/control.ts`) that come back with the command's output. `App.tsx` applies them like any other edit, so they are undoable.
- **Commands:** `console_eval` (also returns `incomplete: true` for unfinished code), `console_complete` (Tab completion through R's own completion code) and `console_vars`.

## The agent connection

- **Off by default.** When switched on, `electron/agent.cjs` listens on `127.0.0.1` (port 47815, or the next free one) and speaks MCP over HTTP (JSON-RPC in POST requests). It refuses requests without the key (`Authorization: Bearer …`, kept in the app's settings), requests whose `Host` is not local, and requests from web pages (any non-local `Origin`).
- **Tools** are defined in `engine/agent-tools.cjs`: `list_experiments`, `get_data`, `get_results`, `view_graph`, `get_graph_settings`, `do`, `change_graph`, `set_analysis`, `run_r`, `create_experiment`, `set_data`, `select_experiment`, `export_graph`, `undo`. Each call goes to the window (`agent:call`), which carries it out with the same actions as the console and shows it in the console.
- **Agents that start tools as a program** (such as Claude Desktop) run `engine/mcp-stdio.cjs` with Tessera's own executable in Node mode (`ELECTRON_RUN_AS_NODE=1`). It passes messages between standard input/output and the local server, and still answers (with "open Tessera") when the app isn't running. The Linux AppImage is unpacked to a different place each time, so there agents start the AppImage itself with `--tessera-mcp`.

## Voice control (trial)

- **Listening** happens in a process of its own (`electron/voice.cjs`): the window sends sound from the microphone, Silero VAD finds where someone speaks, and Moonshine (run by sherpa-onnx) writes it down. Nothing is saved.
- **Understanding** uses no language model. `src/voice/hear.ts` puts misheard names right by how they sound (groups, tests, colours) and hands the sentence to the same rules as the command bar (`src/model/intent.ts`, `items.ts`, `settings.ts`). `src/voice/screen.ts` presses the buttons and fills the fields that are on the screen, by their names.
- **`src/voice/VoiceBar.tsx`** is the button and the capsule. One sentence is one undo step.
- The parts are in `resources/voice`, put there by `scripts/get-voice.sh`. If they are missing, there is no button.

## The look

`src/look.css` (loaded after `styles.css`) and `src/Look.tsx` hold the glass, the light under the cursor and the movements; `src/graph/morph.ts` lets a graph change shape on the screen, never in an export. `src/effects.ts` decides whether the effects are on: on Macs from the start, elsewhere when the user ticks **Visual effects**. The class `calm` on the page switches everything off. `tests/e2e/layout.cjs` goes to every screen and looks for words that are cut off, covered or hard to read.

## The interface

| Folder | What lives there |
|---|---|
| `src/types.ts` | the data model: `Project` → `Sheet` (one experiment: table + analyses + graphs) and `FigureLayout` |
| `src/model/` | pure logic, unit-tested: table helpers (`extract.ts`), argument building for R (`analysisArgs.ts`), test suggestions (`suggest.ts`), significance symbols (`starScale.ts`), calculated columns (`formula.ts`), dates (`xdates.ts`), curve-fit equations (`equations.ts`, generated from `engine/curvefit.R`), figure layouts (`layout.ts`), exports (`figure.ts`, `pptx.ts`), generated R code (`rcode.ts`) |
| `src/graph/` | SVG graphs: `GraphSVG.tsx` (column and grouped), `OtherGraphs.tsx` (XY, survival, contingency, …), `ColumnExtras.tsx` (histogram, QQ, estimation plots), `frame.tsx` (axes, titles, legends) |
| `src/components/` | views and panels: the data grid, results (`ResultsView.tsx`, `ResultsMore.tsx`), the format panel, the figure editor (`LayoutView.tsx`), the model builder, dialogs |
| `src/App.tsx` | project state, undo/redo, running analyses, the command bar |
| `src/export.ts` | reading and writing `.tessera` files |

## Data flow

1. You edit a table. The sheet changes, and the change is recorded as one undo step.
2. Each analysis of the sheet is turned into a request (`analysisArgs`). Its key (data plus settings) is compared with the key of the last result, and only stale analyses are rerun.
3. R returns the result. The results panel shows it, and the graph reads the comparisons from it for brackets and symbols.
4. Graphs are drawn as SVG from the sheet and its results. The same SVG is used on screen and in every export (PDF, PNG, TIFF, PowerPoint, figures).

## Files

A `.tessera` file is JSON with:

- `format`: `"tessera"`, and `version`;
- `sheets`: each with its table data, analysis and results, graph settings and extra analyses;
- `layouts`: the figures;
- `palettes`: user-made colour palettes;
- `starScale`: what the significance symbols mean.

Results are stored so a file opens instantly, and they are recomputed when anything changes.

## Updates

`electron/main.cjs` looks for a new release with electron-updater shortly after the start and once a day, and `src/components/UpdateBanner.tsx` offers it. Nothing is downloaded before the user chooses **Update now**, and a skipped version is remembered in the settings. After an update, `src/components/WhatsNew.tsx` shows the new sections of `CHANGELOG.md`, which is built into the app. On Linux the AppImage replaces its own file and the .deb is installed with the system's package manager.

## Tests

| Where | What it checks |
|---|---|
| `tests/engine.test.mjs` | runs the R engine directly against reference values, and checks the console's R |
| `tests/rscript-run.test.ts` | exports data and scripts for about 60 analyses, runs them in plain R and compares the P values |
| `tests/*.test.ts(x)` | vitest: model logic, formulas, dates, rendering every graph type for every table type, typed sizes, release notes, figure letters |
