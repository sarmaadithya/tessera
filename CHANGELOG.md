# Changelog

All notable changes to Tessera are listed here. Versions follow [semantic versioning](https://semver.org).

## [1.5.1]

**Fixed**

- In **Format**, the symbols to choose from could not be seen when the group was white or very pale. They are now shown in the colour of the points, and dark when that is too pale.
- In dark mode, black colours in menus and panels have a light edge, so that you can see them.
- In **Graph type**, the cards no longer shine through the row of error bar buttons.
- The mouse pointer is now the same hand over everything you can click. Over the experiments in the sidebar it was an arrow.

## [1.5.0]

**Post hoc tests**

- When you choose an ANOVA, the post hoc tests that are valid after it are listed next to it. The one that fits your experiment best is marked **Recommended**, with the reason. The advice looks at the design of the experiment, never at the P values.
- The result says which post hoc test was used. Click it to choose another one.
- If one group varies much more than the others, Tessera suggests Welch's ANOVA.
- Two-way repeated-measures ANOVA now has the same choice of post hoc tests. Before, it always used Šídák.
- Repeated-measures ANOVA and Friedman's test can compare each group with a control.

**Voice and the command bar**

- Many more ways of speaking about one group, one bar or its points are understood: “change the data points of the second group to rectangles”, “make the left bar red”, “all bars except the first grey”, “make the second bar lighter”.
- The significance brackets can be changed in ordinary words: “bring the significance lines closer to the bars”, “hide the line between the first and the second group”, “make the stars bigger”.
- When something can't be changed for a single bar, such as its width, Tessera says so and no longer changes something else.

**Graphs**

- Leave out a single significance bracket: right-click it and choose **Hide this bracket**.

**Fixed**

- Two-way repeated-measures ANOVA ignored the setting “rows within each group” and compared the groups within each row.
- “No outline …” or “no border …” by voice was heard without the “no”.
- The R code of a two-way ANOVA now gives exactly the P values of the post hoc test.

## [1.4.0]

**A new look**

- Tessera has been redrawn in glass. The colours behind your work come from the graph you are looking at, windows grow out of the button that opened them, and a graph changes shape before your eyes when you choose another type. Your graphs and figures themselves, and everything you export, are the same as before.
- On Mac this is on from the start. On Windows and Linux the effects are off at first, because they need a fast graphics card. Switch them on or off under **⋯**, **Visual effects**. If Tessera notices that it runs slowly on your Mac, it asks once whether to switch them off.

**Say what you want (a trial)**

- Click **Speak** beside the command field, or press ⌥Space (on Windows and Linux Ctrl+Space), and say in English what you want: “turn the points of the control group blue”, “compare all groups with a one-way ANOVA”, “make the first bar white and the second yellow”, “undo”.
- It is understood on your own computer. Nothing is recorded, saved or sent, and it works without internet.
- This is new and still being tried out, so check what it did. In a noisy room it also hears other people. You can hide the button under **⋯**, **Voice control**. Please [tell us](https://github.com/sarmaadithya/tessera/issues) how it goes.

**Zoom**

- Spread or pinch with two fingers on a graph or a figure page, or hold ⌘ (on Windows and Linux Ctrl) and turn the scroll wheel.

**Better**

- A symbol above one group, such as # after a one-sample test, can now be moved left and right as well as up and down.
- You can type several things at once in the command field, such as “first bar white, second yellow, third violet”. One undo takes all of them back.
- The Home screen has new examples, and its survival card shows curves.

**Fixed**

- In **Paired lines** with each group’s mean, a short error bar was hidden behind the mean. It is now drawn on top.
- A bracket or symbol you drag now stays exactly where you let it go. Before, it fell back a little.
- Many small things in the windows and panels: words that were cut off or on top of each other, and boxes that stayed light in dark mode.

## [1.3.7]

**Important if you type or let an agent choose your test**

- Typing **“unpaired t test”** in the command bar (⌘K, on Windows and Linux Ctrl+K), in `tessera_do()` or through a connected AI agent ran a **paired** t test instead. The same happened with “not paired” and “unmatched”, and with “unpaired t tests per row” in tables with two factors. Now they run the unpaired test. If you asked for a test in this way, please check the name of the test above its results. Tests chosen with **Analyze** were always right.
- “ANOVA, not repeated measures” now runs an ordinary ANOVA.
- “Unpaired nonparametric test” now runs the Mann-Whitney test, “paired nonparametric test” the Wilcoxon test, and “t test with unequal variances” Welch’s t test.
- Group names are only names when you ask to compare them. A group called Normal, Paired, Range or Star maze no longer brings up something else, and a group with “drug” in its name no longer turns the graph into a raster plot.

**Clearer about your privacy**

- The Home screen and the About window now say it exactly: we collect no data, and your data stays on your computer unless you connect an AI agent.

## [1.3.6]

**A new way to choose your graph**

- **Graph type** now opens a panel beside the graph with small pictures of **your own data** in every form. Click one and the graph changes straight away. There is no separate window and no preview any more: your graph is the preview. **Back to …** or ⌘Z undoes it.
- The kinds of graph have plain names, such as **Dots**, **Bars with dots**, **Paired lines** and **Averages only**, and are sorted by what they show.
- The error bars are chosen with one click in the same panel.
- **Format** starts with **Everything** and a button for each group in its own colour, instead of a menu. Its parts are now called **Style**, **Groups**, **Axes** and **Text**.
- Two factors tables have **Bars** without dots as a graph type of their own.
- The fields of **Power and Sample Size** no longer stick out of their window.
- The intro video, the pictures and the user guide show the new panel.

## [1.3.5]

**Export several experiments at once**

- Save the graphs, data tables, R code and statistics of many experiments in one go. Choose **File**, **Export Experiments…** (⇧⌘E, on Windows and Linux Ctrl+Shift+E), or click the small export button beside **Experiments** in the sidebar.
- Tick the experiments and what you want: graphs as PDF, SVG, PNG or TIFF (more than one if you like), data tables, R code and statistics. You choose the place once.
- Tessera makes a new folder with one folder for each experiment. If a table has several graphs, all of them are exported, each with its own R script. Nothing that is already there is overwritten.
- **Statistics.csv** holds every test, comparison, effect size and P value of these experiments in one table, for Excel or R.
- You can also select experiments in the sidebar with ⌘-click or ⇧-click (Ctrl-click on Windows and Linux) and click **Export…**. **Select all** is new there too.
- The intro video, the quick tour and the user guide show it.

**More commands in the R console**

- There are now commands for almost everything you do with your work, so you can repeat it, put it in a script, or let an AI agent do it:
  - change or exclude single values, find outliers, rename, copy and delete experiments, write notes
  - transform, normalize, remove a baseline, smooth and transpose
  - add, show and remove graphs of the same data, and remove an analysis
  - build a figure and export it, export several experiments, save and open projects
- Type `tessera_help()` in the console for the list. The user guide explains each one.
- Commands that follow each other in the same code now work on the table that was just made or shown.
- Tessera asks before a command deletes an experiment or replaces a project file.

## [1.3.4]

**Statistics**

- **Analyze**, above the graph beside **Export** and **Format**, takes you down to the statistics of your table. Scrolling down still works too.
- **Choose a test…** no longer runs a test that you then have to change. It shows a list of all tests for your table. Pick one, check its settings and press **Run**. The same goes for **Add an analysis** in the menus.
- A new table for repeated measurements no longer starts with a repeated-measures ANOVA. The test that fits is marked **Suggested**, and nothing runs until you click it. With two columns, that is a paired t test.

**Large windows and Windows**

- Graphs use the space they have. On a large screen a graph is drawn larger, and the table, the graph and the results share the height of the window. Exports keep the size you set.
- In a wide window the table stands beside the graph, with the results under it. Choose another arrangement at the top right and Tessera remembers it.
- **Windows:** the toolbar is now the title bar, as on a Mac, so there is more room for your work. The menus (**File**, **Edit** and so on) open from the **☰** button at the top left, or with **Alt**.
- The buttons above the graph stay together instead of spreading over a wide window.
- With the R code open, the graph is no longer drawn very small.

**Help**

- The intro video, the quick tour and the user guide show how to make several graphs of the same data: click **＋** beside **Graph 1**, then choose another **Graph type**.
- They also show the new **Analyze** button and how to choose a test.

## [1.3.3]

**Clicking on the graph**

- One click on a title, an axis title or the name of a group or row opens it for typing. A click on the line, the ticks or the numbers selects the axis. What you point at lights up.
- Rows (such as days or treatments) can be renamed on the graph, and so can the names on heat maps and the title of a pie chart.
- Clicking an axis, a title or a bracket opens its own settings in the Format panel, instead of always the first tab.
- A point can be clicked where an error bar lies over it.

**Tables**

- The names of the columns stay in view while you scroll down a long table, and the names of the rows while you scroll sideways.

**Menus**

- Right-click an experiment or a figure in the sidebar to rename, duplicate or delete it, or to add it to a figure.
- A submenu stays open while you move towards it.
- The arrow keys, Enter and the first letter of an item work in menus.
- The arrow beside the significance symbol is easier to hit.

**Dragging**

- Escape cancels a drag: the legend, a text, a star or a panel goes back to where it was.
- The divider between the table and the graph can no longer push the graph out of the window, and a loose Format panel stays inside a smaller window.

**Values that are not on the graph**

- When values fall outside the range of an axis, or are 0 or less on a log axis, a note under the graph says how many are not shown. It also says when bars don't start at 0, and when values lie inside a break in the axis.

**Windows and help**

- A click beside a window in which you typed something no longer closes it and throws that away. Escape and Cancel still close it.
- A help bubble is never cut off by the panel it is in, and the cards of the quick tour always fit in the window.
- **View**, **Larger Text and Buttons** makes the whole window larger. Tessera remembers the size.
- Drop an Excel, CSV or project file anywhere on the window to open it. Before, this only worked for projects on the home screen.
- Large tables react about five times as fast: only the points and rows that change are drawn again.
- The numbers on both sides of a break in the axis no longer touch.
- Grey text is darker, and a few texts in dark mode are lighter, so that they are easier to read.
- Select all (⌘A or Ctrl+A) outside a text field no longer marks all the words in the window.
- A project made with a newer version of Tessera says so when you open it.

**Long names**

- A long title, axis title or slanted name is no longer cut off at the edge of the graph, on screen or in an export.

**Keyboard and screen readers**

- Tab stays inside an open window instead of moving on to the page behind it.
- Every field has a name for screen readers.

**Your files are safer**

- When the disk is full, or saving is broken off, the project file you had stays whole. Before, it could be left damaged.
- When a project was changed by another computer or program since you opened it, Tessera asks before saving over it, and can save your version as a copy.
- Problems with saving and opening are explained in words: a full disk, a folder that is gone or not writable, a damaged file.

**Statistics**

- **Repeated-measures one-way ANOVA:** sphericity is not assumed, and now the comparisons between the groups don't assume it either. Each uses only its own two columns. P values can be larger than in earlier versions, so some stars may change.
- **Two-way repeated-measures ANOVA:** the comparisons within each row are Welch's t tests (different subjects) or paired t tests (the same subjects). The Šídák correction now covers all rows. With two data sets the earlier versions left the P values uncorrected.
- With both factors repeated, the comparisons within each row are shown too. There were none before.
- The Wilcoxon matched-pairs test looks for ties among the differences. A P value is called exact only when it is, and repeated raw values no longer make it approximate.

## [1.3.2]

**New**

- Every analysis has an × at the top right of its card, so you can remove it without opening the details first. It is also in the right-click menu, and “Undo” brings the analysis back.

**Fixed**

- A legend or a text that you drag past the edge of a graph is no longer cut off, on any side. The graph makes room for it, on screen, in every export and in the R code.

## [1.3.1]

The whole app was gone through again, this time on Windows.

**Fixed on Windows**

- After the questions “Start a new project?” and “Delete?”, letters no longer arrived in Tessera until you switched to another program and back. The command bar, table cells and titles seemed not to work.
- On some computers the installer stopped right after the start, without a message, when Tessera was installed for the first time.

**Questions**

- These two questions are now windows of Tessera itself. When a project has changes that are not saved, you can choose **Save first**.

**Faster without a graphics card**

- On computers without a working graphics card, as with some remote connections, Tessera now leaves out the blur behind its panels. Typing in the command bar is two to three times faster there, and windows open smoothly.
- You can choose this yourself on any computer: **⋯**, **Appearance**, **Fewer effects (faster)**.

**Smaller things**

- The **⋯** menu is no longer cut off at the bottom of the window. It scrolls, and closes with Escape or a click beside it.
- Home always offers the way back to the project you had open.
- An empty figure shows its hint again instead of a large oval, and dropping a file on Home shows where it lands.
- On Windows and Linux: thinner scroll bars, and narrow number fields no longer hide their last digit.

## [1.3.0]

**Tessera for Linux**

- Tessera now runs on Linux (64-bit Intel and AMD computers), with everything the Mac and Windows versions have. R and all its packages are inside, so there is nothing else to install.
- For Ubuntu, Debian and Linux Mint there is a **.deb** package. For other systems there is an **AppImage**, a single file that you make executable and open.
- Both check for new versions and update from inside Tessera.

**Much faster on Windows**

- The coloured background behind the glass panels moved slowly all the time, which kept Windows computers busy even when nothing happened. It now stands still. Tessera looks the same, reacts faster and uses next to no processor time while it waits, also over a remote connection.
- The logo on the Home screen no longer floats, for the same reason.

**Faster with many experiments, on every computer**

- A change redraws only the preview of the experiment it belongs to, not the previews of all of them.

## [1.2.0]

**Type the exact size**

- Every slider in the Format panel has a number beside it that you can type: column width, points, lines, brackets, labels and opacity.
- Sizes are shown in mm, cm, pt or px. Choose the unit beside any size; it then counts for all of them. The size is the one the graph has when it is printed or exported at its own size.
- Column width is the real width of the columns on the graph (in dot plots: the length of the line at the mean or median). Typed sizes can go beyond the ends of a slider.
- Crop, brightness and contrast in figures have numbers too.
- The text size in the Format panel is now in real points. It was labelled pt but counted pixels, so the number you see is smaller than before (12 is now 9). Your graphs look the same.

**Updates**

- When there is a new version, a window on the Home screen shows what is new, with **Update now**, **Later** and **Skip this version**. While you work in a project it stays a small notice in the corner.
- Nothing is downloaded before you choose **Update now**. If you have unsaved changes, Tessera offers to save them before it restarts.
- After an update, **What’s new** opens once. You can read it again from the Help menu.

## [1.1.2]

A thorough check of every menu, setting, table, analysis, figure tool and export. The bugs it found are fixed.

**Check your work if one of these applies to you**

- **Importing text files with decimal commas.** CSV and text files saved by Excel in countries that write 1,5 instead of 1.5 (files with `;` or tabs between the columns) could be read wrongly: 1,5 became 15. If you imported such a file, with or without a link to it, import it again. Pasting from Excel was not affected.
- **Remove baseline** with "the mean of the first K rows" used the first K values, which is only the same in tables without replicates.
- **Estimation plot** of paired data with a missing value: the pairs shifted, so the difference drawn on the graph was wrong. The results of the paired tests were right.
- **Deleting or moving** a column or row could leave excluded values, point and bar formatting, the columns chosen for an analysis, and formulas of calculated columns on the wrong column. They now move along.
- **Figure source data (Excel)** held no proper table for survival, counts, shares, many-measures and nested panels.
- **Methods paragraph**: it named the wrong Tessera version and described the post hoc tests and error bars inaccurately. Write it again if you used it.

**Saving**

- ⌘S saves to the same file without asking each time. **Save As…** (⇧⌘S) is new, and closing Tessera with unsaved changes offers to save them.
- Unsaved work is kept more safely: the recovery copy is a file of its own, is written while you work, and is no longer lost when you open another project or close Tessera again. Tessera asks before another project takes the place of one with unsaved changes.
- Undo after saving counts as a change, and cancelling Quit no longer stops R.

**Graphs**

- Right-click menus: **Point shape**, **Pattern** and all other submenus open again.
- Choosing some point shapes on a line graph emptied the whole window. If something cannot be drawn, Tessera now says so and offers to undo.
- An axis range smaller than the data cuts the graph at the axis instead of drawing past it. Log axes inside one power of ten have numbers.
- **Graph type** offers what fits the table: line graphs, survival curves, counts, pies and many-measures graphs have lists of their own.
- The Format panel only shows settings that do something for the graph on screen. Decimals, prefix, suffix and hiding a data set now work on survival curves; symbols and point colours on QQ and estimation plots.
- Double-click a title or label to retype it, also when the Format panel is closed.
- Clicking an entry of the legend selects the right data set, also after the order was changed or one was hidden.
- Figures with several line graphs of different sizes no longer cut them all to the size of the first.
- PNG files carry their resolution, so they open at the right size in Word and PowerPoint.

**Tables, analyses and figures**

- Pasting recognises names of rows and columns in more tables and adds the columns it needs. Cells that are not numbers are mentioned.
- Clear, Fill and Cut act on the whole selected block. Enter in the "value" box fills it.
- One row or column that cannot be tested (no values, or all the same) no longer stops the whole analysis. R's error messages are explained in plain words.
- In figures, Delete, the arrow keys and ⌘D work right after clicking an object, images keep their proportions, locked objects stay where they are, and several experiments can be added at once.
- The power calculator and simulations clear an old answer when you change a number.
- Escape closes every dialog.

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
- A calmer glass look: translucent panels with soft light edges over a gentle colour field, one set of rounded corners, quiet toolbars, in light and dark mode.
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
