# Changelog

All notable changes to Tessera are listed here. Versions follow [semantic versioning](https://semver.org).

## [1.1.1]

- **Clearer R code for graphs.** The code starts by naming your table (`d <- experiments[["Body weight"]]`) and shows how its one-row-per-value form is made. The list of colours and positions is now called `bar_style`, with a note that it holds no measurements. Long lists of column names are shortened to one expression.
- **A short version of the code.** Beside the exact copy, most graphs now also have a short version in ordinary ggplot2, for reading and changing. It says clearly that it isn't an exact copy. The exact copy stays the standard one, and is what exports contain.
- **The exact copy is more exact.** It was compared with Tessera's own picture for 52 graphs, and these differences are gone: rows of labels under the axis (such as Drug − − + +) and row-number labels on points were missing, two-line labels under the axis sat too low, PCA arrows had no arrowheads, and the mean line of dot plots was behind the points.

- **Check for Updates** now shows what it is doing: that it is checking, how much of the new version has been downloaded, and any problem. Before, it stayed silent until the download had finished.

## [1.1.0]

- **R console.** A console along the bottom of the window (**Console** in the toolbar, or ⇧⌘R), like the one in RStudio. The experiment on screen is the data frame `d` (and `long`), every experiment is in `experiments`, variables stay between commands, plots appear in the console, ↑ and ↓ go through earlier commands, and Tab completes names. It runs in an R of its own, so long code never holds up the analyses; **Stop** and **Restart R** start that R again.
- **Control Tessera from R.** `tessera_do("box plot, SEM")`, `tessera_graph(...)`, `tessera_analyse("anova1", posthoc = "tukey")`, `tessera_new(df, "name")`, `tessera_set_data(df)`, `tessera_select()`, `tessera_export("figure.pdf")`, `tessera_results()` and more (`tessera_help()` lists them). Every change shows up straight away and can be undone.
- **The R code reads your data set.** The code behind graphs and results names the data (`d[["Control"]]`, `long`) instead of listing every number.
- **Exports include the data file.** An exported graph now saves its table as a CSV file together with the R script, and the script reads that file. Excluded values stay in the file and are left out in the script, one visible line each. Figures save a data file and a script per panel. The R code of XY graphs now draws points, error bars and straight fits from the data too.
- Corrected R code: repeated-measures two-way ANOVA scripts now treat each data set's subjects as different animals; correlation, PCA and clustering code picks the right columns when the table has text columns; several snippets that were only sketches (multiple t tests, area under the curve, Deming regression, clustering) are now complete. Tessera's own results were not affected.
- Running an exported script no longer overwrites the picture exported from Tessera.
- **Before-after graphs with the group mean.** Lines joining each subject can now be shown together with each group's mean and SEM, SD or 95% CI, beside the points or on them, and points of nearly equal value can be moved apart. Choose **Before-after with group mean** under Graph type, or type “connected dots with mean and SEM”.
- **Connect an AI agent (optional, off by default).** Tessera still has no AI of its own, but you can now let an assistant you already use, such as Claude Desktop, Claude Code, ChatGPT or Cursor, work in Tessera through MCP: read experiments and results, run R, choose analyses, change graphs, look at graphs and save figures. One click adds Tessera to Claude Desktop, or to the ChatGPT desktop app and Codex. The connection is only open to programs on your own computer with its key, and everything an agent does appears in the console. See PRIVACY.md.
- The Quick Tour has steps for the console and the agent connection, and both videos are re-recorded.
- **A full user guide.** Step-by-step instructions with a picture for every kind of graph, which test to use, exporting, figures, R and agents. Open it from **Help → User Guide**.
- Stars beside the brackets of horizontal graphs no longer touch the next bracket, and line graphs no longer show a stray tick under their stars.

## [1.0.4]

- The Mac app is signed with a Developer ID and notarised by Apple: it opens with a double-click, without the "unidentified developer" step.
- Macs now update by themselves, like Windows: a new version downloads in the background and installs when you restart Tessera.
- Removed the object exploration import from tracking files. Projects that used it still open; their tables, graphs and analyses stay as they are.

## [1.0.3]

- The Quick Tour has new steps for styling the significance brackets and for Code mode (the R behind every graph and result). It also points to both videos and says that the command bar works offline, without AI.
- Both videos are re-recorded with the new table names. Help has **Watch the Intro Video** and **Watch the R Code Video**.
- The home page link now reads "Watch the intro video".

## [1.0.2]

- New names for the kinds of data table, matching the choices in the New experiment window: **Groups**, **Two factors**, **Along an axis**, **Counts**, **Time to event**, **Shares of a whole**, **Many measures** and **Samples per animal**. Existing projects open as before.
- The automated tests check the one-way ANOVA against R with Tessera's own example data.

## [1.0.1]

- A second short video, **Reproducible in R**: how to see the R code behind a graph and an analysis, let R draw the graph, and export a graph together with the R script that rebuilds it. Open it from **Help → Watch the R Code Video**, the ⋯ menu, or the tab at the top of the video window.

## [1.0.0] – first public release

Tessera is now open source under the GPL-3.0-or-later. It is private by design: no AI, no accounts and no data collection, and your data never leaves your computer (see PRIVACY.md).

### Statistics
- Comparisons of groups: t tests (unpaired, Welch, paired, one-sample), Mann-Whitney, Wilcoxon; one-way, two-way and three-way ANOVA; repeated measures with Geisser-Greenhouse correction; Kruskal-Wallis and Friedman with Dunn's test.
- Aligned rank transform (ART) ANOVA: a nonparametric two-way ANOVA, also with repeated measures. Results match the ARTool package.
- Normality of the residuals and a QQ plot under every two-way ANOVA. QQ plots for every group in normality results.
- Two factors tables with one row or one column run the tests for groups: one-sample, paired, repeated-measures ANOVA.
- Multiple t tests per row: choose the pairs of data sets (or "pair by name", e.g. Stable vs Moving), with Wilcoxon and Mann-Whitney versions. Each pair is corrected across rows.
- One-sample t and Wilcoxon tests for every group in every row of a Two factors table, and normality tests per cell.
- Repeated-measures post tests that don't assume sphericity (separate paired t tests with Holm or Bonferroni), and a warning when sphericity is badly violated.
- Linear and generalised linear (mixed) models through a guided model builder; 60 curve-fit equations with global fitting; simulation and Monte Carlo power.
- Suggested tests for each table, from its layout, names and values. Nothing runs until you choose.

### Graphs and figures
- Significance symbols with editable cut-offs (default * P ≤ 0.05 … **** P ≤ 0.0001), ≤ or <, adjusted or unadjusted P for multiple comparisons, # for tests against a value and * between groups, and a key you can place on the graph.
- Images in figures can have panel letters. Letters are also exported to PowerPoint.
- "Connect means" is off by default.

### Reproducible exports
- Exporting a graph also saves an R script beside it: the data as entered, the statistics shown with the graph (with the results Tessera reported, for comparison) and the ggplot2 code. Exporting a figure saves one script per graph plus `figure.R`, which places them on the page with panel letters.

### Design
- A calmer "liquid glass" look: translucent panels with soft light edges over a gentle colour field, one set of rounded corners, quiet toolbars, in light and dark mode.
- Result cards lead with the answer: a plain-language headline, a P value badge (coloured when significant, with its stars), statistics set as journals print them (italic F, t, P; aligned digits; significant values picked out) and per-group results in two tidy columns.
- The graph now sits below the table by default; side by side is one click away and remembered.

### Data and interface
- Updates: checks GitHub once a day (can be switched off). Windows installs new versions on restart; macOS shows a download link.
- The command bar understands many more requests: graph types, error bars, points and shapes, axes and ranges, ticks, labels, legend, significance, colours of named data sets, fonts and sizes, plus more analyses for grouped and multiple-variable tables.
- Quick Tour on first use (and under Help), and a short intro video that fills the window (or the screen).
- Paste transposed (⇧⌘V or right-click) and Transpose when pasting. Numbers with decimal commas or thousands separators (such as 4,5 or 1.234,5) paste correctly, as do Excel's Mac line endings and semicolon-separated text.
- Right-click menus on table cells and on every part of a graph.
- Format a single bar: its own colour, border, fill pattern (hatching, dots), outline, and point colour, shape and size.
- Text boxes open ready for typing where they are placed, and Delete removes them.
- The graph can be shown below the table (⌘4).
- Result cards can be reordered (drag or right-click).
- Add to figure asks which figure.
- "Use R's version of this graph instead" (code mode) runs the R code when ticked. That code now draws every kind of graph the way Tessera does: bar, dot, box and mean-with-error graphs are rebuilt from the data step by step; violins, before-after, histograms, QQ, estimation, heat maps, stacked and horizontal bars, broken axes, XY fits, survival curves, pies and multiple-variable graphs are drawn shape by shape from Tessera's layout. Exported R scripts use the same code.
- Reorder experiments by dragging them in the sidebar.
- Dark mode throughout (tables, results, panels).

### Acknowledgements
- Every bundled R package and JavaScript library, with authors, licences and each project’s preferred citation (and how to cite R), full licence texts, plus the colour palettes (with the attribution ColorBrewer’s licence requires) and statistical methods used: in the app (⋯ → Acknowledgements, the Tessera/Help menu, and the home screen) and in ACKNOWLEDGEMENTS.md.

### Security
- Model formulas, custom equations and model families read from project files are checked, so a file cannot run other R code.
- SheetJS updated to 0.20.3 (fixes two published vulnerabilities in the npm version). Dependencies audited: no known vulnerabilities.

### Removed
- Opening files from other graphing programs. Tessera opens `.tessera` projects and imports data from CSV and Excel.
