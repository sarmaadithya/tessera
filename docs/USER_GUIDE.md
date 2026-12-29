# Tessera user guide

Tessera keeps each **experiment** together: a data table, its analyses and its graphs. Experiments are listed in the sidebar of a project (a `.tessera` file); **figures** combine graphs from any experiment into a multi-panel page.

![An experiment: data table, graph and results](images/experiment.png)

**New to Tessera?** Take the **Quick Tour** (it starts the first time you open an experiment, and is under **Help** any time) or watch the [short intro video](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-intro.mp4) and the [R code video](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-r-code.mp4).

## 1. Start

- **New experiment** (+ in the sidebar): choose a table type. Each type shows a sketch and sample data.
- **Explore**, on the home screen, opens example experiments for every table type.
- **Open…** opens a `.tessera` project. Projects are autosaved, and unsaved work can be recovered after a crash.
- **Reorder experiments** by dragging them up or down in the sidebar.

## 2. Data tables

| Table | Use it for |
|---|---|
| Groups | groups to compare (one value per subject per group) |
| Two factors | two factors: rows (e.g. days) × data sets (e.g. genotypes), with replicates (subcolumns) |
| Along an axis | curves: dose-response, time courses, standard curves |
| Counts | counts in categories |
| Time to event | survival or latency, with censoring |
| Shares of a whole | fractions of a total |
| Many measures | one row per subject, many measured variables (regression, PCA, clustering) |
| Samples per animal | subjects within groups (e.g. cells within animals) |

**Entering data**
- Type values in, or paste them from Excel (⌘V / Ctrl+V in the first cell). Numbers with a decimal comma (4,5 or 1.234,5) are read correctly.
- **Paste transposed** (⇧⌘V / Ctrl+Shift+V, or right-click a cell) turns copied rows into columns. Tick **Transpose when pasting** to always do this.
- Drag across cells to select a block, then clear, exclude, copy or fill it.
- **Right-click** a value (two-finger click on a Mac) to cut, copy, paste, paste transposed, clear, or **exclude** it from graphs and analyses without deleting it (⌘E / Ctrl+E).
- **Import** CSV or Excel files, optionally **linked** so the table updates when the file changes.
- **Calculated columns** use formulas such as `= B / A * 100`, `= [Weight (g)] / 1000` or `= B - COLMEAN(B)`. Dates work on the X axis.

**Matching.** In Two factors tables, the k-th replicate (subcolumn) is the same subject in every row. Repeated-measures and paired tests rely on this, so keep each animal in the same subcolumn.

## 3. Analyses

Under the graph, the **Add an analysis** card suggests tests for this table. The best guess is marked **Suggested**, with the reason. Nothing runs until you click.

Each analysis shows:
- a **plain-language summary** ("The groups differ"), then the full results under **Details & settings**;
- the **R code** that reproduces it (Code mode shows it everywhere);
- checks: normality of the groups, and for ANOVAs the **normality of the residuals** with a **QQ plot**, plus equal variances and sphericity.

**A table can have several analyses**, for example a repeated-measures ANOVA plus its nonparametric check (Friedman or ART ANOVA). Each analysis can put its own symbols on the graph, or stay hidden. **Drag** a result card by its ⠿ handle, or right-click it, to change the order, e.g. to show the normality tests before the ANOVA.

**Two factors tables with one row or one column** behave like Groups tables. A 1-row table with Stable and Moving columns can run a paired t test; a 1-column table with Day 1…5 rows can run a repeated-measures ANOVA or one-sample tests per day.

**Multiple t tests per row.** Choose which pairs of data sets to compare, e.g. Stable vs Moving for every group. **Pair by name** finds the pairs automatically.

**Models.** The model builder sets up linear and generalised linear (mixed) models step by step: outcome, factors, random effects, family. It shows the formula it builds.

See [STATISTICS.md](STATISTICS.md) for every test and the R behind it.

## 4. Graphs

- **Graph type** changes how the table is drawn, with a live preview. One table can have several graphs (**Graph 1 +**).
- **Click anything** on the graph to format it: a data set, an axis, a title, a bracket, a single point. Click a bar once to select its data set, and again to format **just that bar** (its own colour, border, pattern such as hatching, outline, and point colour, shape and size).
- **Right-click** (two-finger click) any part of the graph for its options: colours, patterns, hide a data set, **Add text here**, change the graph type, copy or export.
- **Add text** opens a text box ready for typing; drag it to move it, double-click to retype, press Delete to remove it.
- **Drag** labels, brackets and legends. Double-click text to edit it.
- **Format** holds everything in one place: colours and palettes (including colour-blind-safe ones), points, error bars, axes (log, breaks, ranges), fonts and sizes in cm.
- **Significance** comes from the analyses:
  - Set what * to **** mean (default * P ≤ 0.05 … **** P ≤ 0.0001) and whether multiple comparisons use the adjusted P.
  - Tests against a value use # and comparisons between groups use *, by default.
  - **Add the key to the graph** places a legend for the symbols.
- **Before-after graphs** join each subject's values with a line. Choose **Before-after with group mean** under **Graph type** to add each group's mean and error bar; in **Format** you can put them beside the points or on them, choose SEM, SD or 95% CI, and separate points of nearly equal value.
- **Export** as PDF, SVG, PNG or TIFF, or copy the graph to paste into slides. Each export also saves two files next to the picture (switch this off in the Export menu), so anyone can reproduce the graph in R without Tessera:
  - **the data** as a CSV file (`<name> - Tessera data.csv`): the whole table as you entered it, which also opens in Excel;
  - **an R script** (`<name>.R`) that reads that file, repeats the statistics and draws the graph with ggplot2. Keep the two together in one folder. Values you excluded in Tessera are still in the data file; the script leaves them out in lines you can see, such as `d[3, "KO"] <- NA  # excluded, was 9.1`. If the data file is changed later, the script warns you.
- The table can sit beside the graph or **above it** (the layout buttons at the top right, ⌘1–⌘4).

## 5. Figures

![A figure with panel letters and print checks](images/figure.png)

1. Click **Add to figure** on a graph and choose which figure it goes into, or a new one (or **+** next to Figures).
2. Add more **graphs, images, text, shapes, arrows and brackets**. Graphs stay live: change the data and the figure updates.
3. **Panel letters** are added automatically to graphs and to images with **Panel letter** ticked. Drag a letter to move it; double-click to change it.
4. **Images** can be cropped and adjusted, and get calibrated **scale bars**.
5. **Preflight** warns about text under 6 pt, very thin lines, red-green colour pairs and low-resolution images.
6. **Export** as vector PDF, SVG (with named layers for Illustrator), PNG, or PowerPoint with editable text. You can also export the **source data** behind every panel as an Excel workbook.
7. Exports also save a folder of **R code**: for each graph its data (CSV) and a script that reads it (statistics, ggplot2), and `figure.R`, which runs them all and places the graphs on the page with their panel letters. **R code** exports only these files.

## 6. Code mode

**</> Code** (top right) shows the R code behind every analysis and graph:

- The code **names your data** instead of copying the numbers: `d` is the table, one column per data set, and `long` is the same with one row per value (`group`, `value`, `row`; Two factors tables also have `col` and `subject`). For bar, dot, box, mean-with-error and XY graphs, R works out every bar, error bar and point from the data. For other graphs (before-after, violins, survival curves, heat maps, pies and so on), and for fitted curves, the statistics come from the data and the shapes are written in where Tessera drew them.
- **Copy** it into a script or a methods supplement.
- **Edit** it and run it right there, on the current table.
- **Use R's version of this graph instead** runs the graph's ggplot2 code and shows R's picture in place of Tessera's (also in figures and exports). The code draws the graph exactly as Tessera lays it out, so the two look the same. While it's on, a bar above the graph says so. Formatting changes are redrawn by R a moment later; if you edited the R code yourself, the bar offers **Redraw with my changes** instead. **Use Tessera's graph** (also on right-click) switches back.
- **Methods text:** Tessera can write a methods paragraph from your analyses.

## 7. The R console

**Console** in the toolbar (or ⇧⌘R) opens an R console along the bottom of the window. Type R code and press Return; Shift+Return starts a new line, ↑ and ↓ go through what you typed before, and Tab completes names. Unfinished code (an open bracket or quote) waits for the rest, shown with a `+`.

![The R console](images/console.png)

Your data is already there:

| Name | What it is |
|---|---|
| `d` | the experiment on screen, as a data frame (one column per group or variable) |
| `long` | the same in long form: `group`, `value`, `row` (for Groups, Two factors and Samples per animal tables; Two factors tables also have `col` and `subject`) |
| `experiments` | every experiment, by name: `experiments[["Body weight"]]` |

They are updated whenever the data changes or you show another experiment. Your own variables stay until you click **Restart R**. Plots appear in the console. Every R package that comes with Tessera can be used (for example `library(lme4)`).

Functions that change Tessera itself (each one shows up straight away, and ⌘Z undoes it):

| Function | What it does |
|---|---|
| `tessera_help()` | lists all of these |
| `tessera_experiments()` | the experiments, their tables and analyses |
| `tessera_data("name")` | one experiment's data (`long = TRUE` for long form) |
| `tessera_results()` | the results of the analyses on screen, as a list you can work with |
| `tessera_do("box plot, SEM")` | anything you could type in the command bar |
| `tessera_graph(type = "bar", yLog = TRUE)` | change graph settings by name; `tessera_graph()` lists them all |
| `tessera_analyse("anova1", posthoc = "dunnett", control = "Vehicle")` | choose the main analysis (`add = TRUE` adds another) |
| `tessera_new(df, "Simulated", type = "column")` | a new experiment from a data frame |
| `tessera_set_data(df)` | replace the data on screen |
| `tessera_select("name")` | show another experiment |
| `tessera_export("~/Desktop/figure.pdf")` | save the graph as PDF, SVG, PNG or TIFF |
| `tessera_undo()`, `tessera_redo()` | undo or redo |

Every function takes `experiment = "name"` to work on an experiment that isn't on screen. Changes are made when your code has finished running. Analyses use the same names as everywhere else in Tessera, for example `unpaired_t`, `welch_t`, `paired_t`, `mann_whitney`, `wilcoxon`, `anova1`, `kruskal`, `rm_anova`, `friedman`, `anova2`, `one_sample` (with `mu = 0`), `normality`, `chisq`, `fisher` and `survival`.

The console runs in an R of its own, so long code never holds up the analyses. **Stop** (while code is running) or **Restart R** start that R again; your experiments are not touched.

## 8. Connecting an AI agent (optional)

Tessera has no AI in it. If you already use an AI assistant on your computer, you can let it work in Tessera: it can read your experiments and results, run R in the console, choose analyses, change graphs and save figures, while you watch.

1. Click **Connect an agent** in the console (or ⋯ → **Connect an AI agent…**).
2. Read the note, then tick **Let agents on this computer use Tessera**.
3. For **Claude Desktop**, click **Add Tessera to Claude Desktop**, then quit Claude Desktop and open it again. For **Claude Code**, copy the command and paste it into a terminal once. Other agents that support MCP (the Model Context Protocol) get an address and a key under **Other agents**.
4. Ask your agent something like “What experiments are open in Tessera?” or “Make the body weight graph a box plot with SEM and run a one-way ANOVA with Dunnett against Vehicle.”

Everything the agent does appears in the console, marked **Agent**, and ⌘Z undoes it. When an agent is connected, the toolbar says so. The connection only accepts programs on your own computer that have the key; **Make a new key** shuts out any program using the old one. Untick the box to close the connection.

Whatever the agent reads, including your data, goes to the company that runs the agent. See [PRIVACY.md](../PRIVACY.md).

## 9. Asking in words

Type in **Tell Tessera what to do…** (⌘K): “bar graph”, “show individual points”, “mean and SEM”, “log scale”, “y axis 0 to 100”, “ticks every 20”, “no legend”, “triangles”, “KO red”, “black and white”, “journal style”, “8 x 6 cm”, “two-way RM ANOVA”, “one sample t test vs 0.5”… Tessera lists what it understood; click to apply. It is rule-based and works offline.

## 10. Updates

Tessera checks for a new version once a day (⋯ menu → Updates to switch this off or check now). The update downloads in the background and installs the next time you restart Tessera.

## 11. Dark mode

Tessera follows the system's light or dark mode, and you can also set it in the app. Graphs and figures stay on white, as they will be printed.

![Dark mode](images/dark-mode.png)

## Privacy

Everything happens on your computer. Tessera has no built-in AI, collects no data and has no accounts; the only network request is the optional daily update check. An AI agent can only use Tessera if you switch on the agent connection. See [PRIVACY.md](../PRIVACY.md).
