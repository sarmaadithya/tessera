# Tessera

**Point-and-click statistics and publication-ready graphs, with R underneath. Free, open source and private.**

![An experiment in Tessera: the data table, the graph below it with significance brackets, and the results](docs/images/experiment.png)

Tessera is a free desktop app for Mac, Windows and Linux, made for scientists who want to analyse data and make figures without writing code, and without giving up the rigour of R. You paste your data into a table, Tessera suggests a test and runs the one you choose, and you get a graph you can style by clicking on it. Every result comes with the R code that reproduces it, and every export can include your data file and an R script that reads it, so nothing is a black box.

- **Statistics in R.** Every test runs in a copy of R bundled inside the app, from t tests and ANOVA to mixed models and curve fitting.
- **Graphs you edit directly.** Click any part of a graph to change it, drag labels, brackets and legends, and type exact sizes in mm, cm, pt or px.
- **Export everything at once.** Save the graphs, data tables, R scripts and statistics of as many experiments as you like, sorted into folders.
- **Figures in the same app.** Combine graphs, microscopy images, text and shapes into multi-panel figures, then export them as vector PDF, SVG, PNG, TIFF or editable PowerPoint.
- **An R console built in.** Type R code with your experiments ready as data frames, and control Tessera itself from R.
- **Say what you want (trial).** Click **Speak** and say “make it a box plot and compare all groups”. Your voice is understood on your own computer; nothing is recorded or sent.
- **Works with your AI agent, if you want.** You can let an assistant you already use, such as Claude Desktop or the ChatGPT desktop app, work in Tessera. It is off until you switch it on.
- **Nothing to install.** R and every package Tessera uses ship inside the app.
- **We collect nothing.** Tessera works on your computer and never sends your data anywhere. No accounts, no tracking. If you choose to connect an AI agent, what it reads goes to the company that runs it ([more below](#privacy)).

Tessera is made by Adithya Sarma, with [Claude](https://claude.com) (Anthropic’s AI model) as a contributor to the code, tests and documentation.

> Tessera is in active development. Results are checked against R and published reference values (see [docs/STATISTICS.md](docs/STATISTICS.md)), but please report anything that looks wrong.

## See it in action

https://github.com/user-attachments/assets/71728c66-0d71-4863-87d6-92824d65e2d1

The intro video (about three minutes) shows pasting data from Excel, going to the statistics and choosing a test, formatting the graph, styling the significance brackets, the command bar, telling Tessera what to do by voice, several graphs of the same data, exporting with the data and R code, exporting several experiments at once, building a figure, reading the full analysis, and the R console with an AI agent connected. The same video is in the app under **Help**, and you can [download it](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-intro.mp4).

**Reproducible in R.** A second video (under two minutes) shows the R code behind a graph and an analysis, R drawing the same graph, exporting a graph together with its data file and the R script that rebuilds it, and the R console ([download](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-r-code.mp4)).

https://github.com/user-attachments/assets/d18c6368-2206-44a6-8fab-633b5c71352c

| | |
|---|---|
| ![Clicking a bracket opens its settings: tip length, line weight, spacing and label size](docs/images/brackets.png) | ![The full analysis: ANOVA table, multiple comparisons, descriptive statistics, normality tests and the R code](docs/images/analysis.png) |
| **Style anything by clicking it.** Here, the significance brackets. | **See exactly how the analysis was done**, with the R code to rerun it. |
| ![A panel beside the graph with the same data as dots, bars, paired lines, box plot and violin plot](docs/images/graph-types.png) | ![The window for exporting several experiments](docs/images/export-many.png) |
| **See your own data in every form**, and click the one you want. | **Export everything at once:** graphs, data, R code and statistics. |
| ![The command bar turning “bar graph with SEM” into graph settings](docs/images/command-bar.png) | ![A multi-panel figure at journal size with panel letters and print checks](docs/images/figure.png) |
| **Type what you want** in plain words. | **Build the figure** for your paper in the same app. |
| ![Tessera listening: the spoken sentence, what was done and an Undo button](docs/images/voice.png) | ![The Home screen with ready-made starting points](docs/images/home.png) |
| **Say what you want** (a trial). | **Start from a design** that looks like your experiment. |
| ![The R console below a graph: summary(d) and a command that turned the graph into a box plot](docs/images/console.png) | ![Dark mode](docs/images/dark-mode.png) |
| **Work in R** in the built-in console, and change the graph from there. | **Light or dark**, following your system. |

## Download

Get the latest installers from the [**Releases** page](https://github.com/sarmaadithya/tessera/releases):

| Platform | File | Notes |
|---|---|---|
| macOS (Apple silicon, macOS 11+) | `Tessera-<version>-arm64.dmg` | Drag Tessera to Applications and open it. It's signed with a Developer ID and notarised by Apple, so it opens like any other app. |
| Windows 10/11 (64-bit) | `Tessera-Setup-<version>.exe` | Windows SmartScreen may warn about an unknown publisher: choose **More info → Run anyway**. |
| Ubuntu, Debian, Linux Mint (64-bit) | `Tessera-<version>-linux-x64.deb` | Open it with the software installer, or run `sudo apt install ./Tessera-<version>-linux-x64.deb` in the folder with the file. |
| Other Linux (64-bit) | `Tessera-<version>-linux-x64.AppImage` | Allow it to run (file properties, or `chmod +x`), then double-click it. For systems from about 2020 on (glibc 2.28 or later). |

> **Linux is new, and hasn't been tested by people yet.** It passes automatic tests on Ubuntu 22.04 and 24.04, Debian 12 and Fedora 41, but nobody has used it on a real Linux desktop so far. If you try it, please [tell us how it goes](https://github.com/sarmaadithya/tessera/issues), also when everything works.

**Updates.** Tessera checks this page for a new version when it starts and once a day. When there is one, it shows what is new and you choose to update, wait or skip that version; the update downloads and installs from inside Tessera, on Mac, Windows and Linux. The check sends nothing about you or your data, and you can switch it off (⋯ menu → Updates).

**New to Tessera?** The Quick Tour starts the first time you open an experiment, and the [intro video](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-intro.mp4) and the [R code video](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-r-code.mp4) show the main steps. The [**user guide**](docs/USER_GUIDE.md) explains every graph, test and export step by step. All of them are also in the app under **Help**.

## What it does

**Data tables:** Groups, Two factors, Along an axis (XY), Counts, Time to event, Shares of a whole, Many measures and Samples per animal. You can paste from Excel (optionally transposed), import CSV/Excel files (including linked files that update when the source changes), and add calculated columns, dates on the X axis, and transforms or normalisation.

**Statistics** (all run in R; each result shows its R code):
- t tests (unpaired, Welch, paired, one-sample), Mann-Whitney, Wilcoxon
- one-way, two-way and three-way ANOVA, repeated measures (Geisser-Greenhouse), mixed-design ANOVA, with Tukey, Šídák, Holm-Šídák, Bonferroni, Dunnett and Fisher LSD post hoc tests. Tessera lists the ones that are valid for your test and recommends one, with the reason
- nonparametric alternatives: Kruskal-Wallis, Friedman, Dunn's test, and the aligned rank transform ANOVA for two-way designs
- multiple t tests per row (paired or unpaired, with your choice of column pairs) with Holm-Šídák or FDR correction
- linear and generalised linear mixed models through a guided model builder (lme4, lmerTest, emmeans)
- normality tests per group and on ANOVA residuals, with QQ plots
- regression, correlation, 60 nonlinear curve-fit equations with global fitting and model comparison
- survival analysis (Kaplan-Meier, log-rank, Cox), contingency tests, ROC curves, Bland-Altman, PCA and clustering
- simulation and Monte Carlo power analysis
- a suggested test for each table, worked out from its layout and names, or a list of all tests to choose from. Nothing runs until you say so

**Graphs:** several graphs of the same data in one experiment, for example bars and a box plot. Dots, paired before-after lines (with each group's mean and error if you like), bars, box and violin plots, grouped and stacked bars, XY curves, survival curves, heat maps, histograms and QQ plots. Significance brackets and symbols come straight from the results; you set what each symbol means (by default * P ≤ 0.05, ** ≤ 0.01, *** ≤ 0.001, **** ≤ 0.0001), and tests against a value can use a different symbol (#) from comparisons between groups.

**Figures:** multi-panel layouts with automatic panel letters on graphs and images, journal presets, smart guides, image cropping and calibrated scale bars, preflight checks for small text and red-green colours, and export of the source data behind each panel.

**Code mode:** see and edit the R code behind every analysis and graph. The code reads your data set by name (`d[["Control"]]`, `aov(value ~ group, data = dat)`) instead of listing the numbers.

**Reproducible exports:** an exported graph comes with its data (a CSV file, readable anywhere) and an R script that reads that file, repeats the statistics and draws the graph again. Values you excluded stay in the data file, and the script says which ones were left out. A figure exports a script and a data file for every panel. The automated tests run these exports in plain R and check that the P values match Tessera's.

**R console:** a console along the bottom of the window (**Console** in the toolbar, or ⇧⌘R), like the one in RStudio. The experiment on screen is the data frame `d` (and `long`, in long form), and every experiment is in `experiments`. Your variables stay between commands, plots appear in the console, and Tab completes names. Functions such as `tessera_do("box plot, SEM")`, `tessera_graph(yTitle = "Weight (g)")`, `tessera_analyse("anova1", posthoc = "tukey")`, `tessera_new(df, "Simulated")` and `tessera_export("~/Desktop/figure.pdf")` change Tessera itself, and ⌘Z undoes them. Type `tessera_help()` for the full list. The console runs in its own R, so long code never holds up the analyses.

**Voice control (trial, in English):** click **Speak**, or press ⌥Space (Ctrl+Space on Windows and Linux), and say what you want: “turn the points of the control group blue”, “bring the significance lines closer to the bars”, “run a one-way ANOVA with Tukey”, “hide the legend and make the text bigger”, “undo”. You can ask for several things in one sentence, and press any button by its name. A small speech model inside the app does this on your computer. It is new: it sometimes misunderstands, and in a noisy room it hears other people too.

**AI agents (optional):** If you use an AI assistant on your computer, you can switch on **Connect an agent** (in the console or the ⋯ menu) and add Tessera to Claude Desktop, or to the ChatGPT desktop app and Codex, with one click, or to Claude Code, Cursor and other agents that support MCP (the Model Context Protocol). The agent can then read your experiments and results, run R in the console, choose analyses, change graphs and save figures while you watch. The connection is off by default, only accepts programs on your own computer that have its key, and shows everything the agent does in the console.

**Desktop app details:** a glass look with graphs that change shape before your eyes (off at first on Windows and Linux, where it needs a fast graphics card), light and dark mode, zoom with two fingers or the scroll wheel, autosave and crash recovery, undo and redo, and reordering of experiments by drag and drop.

## Privacy

Tessera is private by design.

- **Your data stays on your computer**, unless you connect an AI agent yourself. Tessera never uploads your tables, graphs, figures or notes.
- **No AI service.** Tessera doesn't send anything to an AI service. The statistics are computed by R inside the app, and the command bar works with written rules that run locally.
- **Voice control stays on your computer.** The microphone is only on after you click **Speak**. The speech recognition model is part of the app and works without internet. Neither the sound nor the words are saved.
- **Agents only if you choose.** The optional agent connection is off until you switch it on. If you connect an AI assistant, what it reads, including your data, goes to the company that runs that assistant, so only connect one you trust with your data. An agent that runs entirely on your own computer can keep your data there.
- **No data collection.** No accounts, no analytics, no telemetry, no crash reporting.
- **Works offline.** The only network request is the optional daily check for a new version on GitHub, which sends nothing about you or your data.

Details are in [PRIVACY.md](PRIVACY.md).

## Building from source

You need **Node.js 20+** and **R 4.3+** (with the packages `jsonlite`, `survival`, `lme4`, `lmerTest`, `emmeans` and `ggplot2`).

```bash
npm install
npm run dev        # run the app in development mode (uses the R on your PATH)
npm test           # engine checks in R, plus the unit and rendering tests
```

Building the installers, including the bundled R, is described in [docs/BUILDING.md](docs/BUILDING.md).

## Documentation

- [User guide](docs/USER_GUIDE.md): how to make every kind of graph, choose and run the statistics, export, build figures, and connect an AI agent, step by step
- [Statistics](docs/STATISTICS.md): every test, the R functions behind it, and how results are validated
- [Building](docs/BUILDING.md): installers for macOS, Windows and Linux, and bundling R
- [Architecture](docs/ARCHITECTURE.md): how the app is put together
- [Privacy](PRIVACY.md): what stays on your computer (everything)
- [Changelog](CHANGELOG.md)

## Contributing

Bug reports, feature requests and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md) first. Security issues: see [SECURITY.md](SECURITY.md).

## License

Tessera is free software, released under the **GNU General Public License v3.0 or later** ([LICENSE](LICENSE)). The installers include R and R packages, each under its own licence (mostly GPL); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Acknowledgements

Tessera is built on [R](https://www.r-project.org) and on the work of many open-source authors. The most visible are lme4, lmerTest, emmeans, survival and ggplot2 in R, and Electron, React, d3, PptxGenJS and SheetJS in the app, and Moonshine and sherpa-onnx for voice control. **[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md)** lists every R package and JavaScript library Tessera ships, with authors, versions, licences and each project’s preferred citation, plus the colour palettes and statistical methods it uses (full licence texts: [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)). The same list is in the app (**⋯ → Acknowledgements**). Thank you to all of them.
