# Tessera user guide

This guide explains how to make every kind of graph, run every kind of analysis, export your work, build figures, use R and connect an AI agent.

![An experiment: data table, graph and results](images/experiment.png)

On Windows and Linux, use **Ctrl** where this guide says **⌘**, **Shift** for **⇧** and **Alt** for **⌥**. The **⋯** button is at the top right of the window. The Linux version is new and hasn't been tested on a real Linux desktop yet; please [report](https://github.com/sarmaadithya/tessera/issues) anything that looks wrong.

## Contents

1. [Your first graph in two minutes](#1-your-first-graph-in-two-minutes)
2. [How Tessera is organised](#2-how-tessera-is-organised)
3. [Which table do I need?](#3-which-table-do-i-need)
4. [Entering data](#4-entering-data)
5. [Making every kind of graph](#5-making-every-kind-of-graph)
6. [Formatting a graph](#6-formatting-a-graph)
7. [Statistics](#7-statistics)
8. [Significance stars and brackets](#8-significance-stars-and-brackets)
9. [Changing and checking your data](#9-changing-and-checking-your-data)
10. [Exporting and sharing](#10-exporting-and-sharing)
11. [Building a figure](#11-building-a-figure)
12. [The R code behind everything](#12-the-r-code-behind-everything)
13. [The R console](#13-the-r-console)
14. [Connecting an AI agent](#14-connecting-an-ai-agent-optional)
15. [Typing or saying what you want](#15-typing-or-saying-what-you-want)
16. [Keyboard shortcuts](#16-keyboard-shortcuts)
17. [Updates, appearance and privacy](#17-updates-appearance-and-privacy)
18. [When something doesn't work](#18-when-something-doesnt-work)

---

## 1. Your first graph in two minutes

1. Open Tessera. On the home screen, tick **with example data** and click **Compare several groups**.
2. You see a table, a graph with significance brackets, and a result card. Change a number in the table: the graph and the statistics update.
3. Click a bar or a group of points. The **Format** panel opens with its colour, size and shape.
4. Click **Graph type**. A panel shows your data in every form; click one to use it.
5. Click **Export**, then **PDF**.

With your own data: click **Start from scratch**, choose **Compare groups**, copy your columns in Excel (with the group names in the first row), click the first cell and press ⌘V. Then click **Analyze** above the graph, and the test marked **Suggested**.

You can also take the **Quick Tour** (in the **Help** menu; on Windows, click **☰** first), or watch the [intro video](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-intro.mp4) and the [R code video](https://github.com/sarmaadithya/tessera/releases/latest/download/tessera-r-code.mp4).

## 2. How Tessera is organised

| Part | What it is |
|---|---|
| **Project** | One file (`.tessera`) with everything in it. Save with ⌘S; **Save As…** (⇧⌘S) makes a second file. |
| **Experiment** | One data table with its analyses, graphs and notes. Experiments are listed in the sidebar; drag them to change the order. To select several, use ⌘-click or ⇧-click (Ctrl-click on Windows and Linux); then add them all to a figure, [export them](#103-exporting-several-experiments-at-once) or delete them. |
| **Graph** | One table can have several graphs, for example bars in one and a box plot in the other. Click **＋** beside **Graph 1** above the graph to add one. See [section 5](#several-graphs-of-the-same-data). |
| **Result card** | One analysis of the table. A table can have several. |
| **Figure** | A page that combines graphs from any experiment with images and text. |

**The home screen** (⇧⌘H) has ready-made starting points, your recent projects, **Open…**, **Import a spreadsheet…** and **Explore the example project**, which holds nine example experiments. You can also drop a file onto it.

**Layout.** The buttons at the top right (⌘1 to ⌘4) show the table beside the graph, only the table, only the graph and results, or the graph below the table. Until you choose one, Tessera puts the table beside the graph in a wide window, and above it in a narrow one. Drag the dividers between the parts to change their size, and double-click a divider for the usual size.

**Menus.** On a Mac, the menus are at the top of the screen. On Windows, click **☰** at the top left or press **Alt**. On Linux, they are at the top of the window.

**Zoom.** Spread or pinch with two fingers on the graph or on a figure page, or hold ⌘ (Ctrl on Windows and Linux) and turn the scroll wheel. **Fit** shows the whole graph again. This only changes what you see, never the size of the exported graph.

**Notes** (⇧⌘N) keeps a lab-notebook text with each experiment.

**Undo.** ⌘Z undoes any change, and ⇧⌘Z brings it back. If Tessera closes unexpectedly, the home screen offers **Continue where you left off**.

## 3. Which table do I need?

Click **+** in the sidebar (or press ⌘N) and choose what your experiment looks like. The table decides which graphs and tests you can use.

| Your experiment | Choose | How to fill in the table |
|---|---|---|
| Two or more groups, one value per subject | **Compare groups** (Groups) | Each column is a group and each value is a subject. If the same subjects are in every column, each row is one subject. |
| Two things vary, e.g. day and genotype | **Two factors** | One factor is the rows, the other the columns. Replicates go side by side in each cell. |
| A measurement along time, dose or distance | **Something along an axis** (Along an axis) | X in the first column, then Y values for each data set, with replicates side by side. |
| How many subjects had each outcome | **Counts of outcomes** (Counts) | Each row is a group and each column an outcome. Enter counts, not percentages. |
| Time until something happens | **Time until an event** (Time to event) | One row per subject: the time in the first column, then **1** (it happened) or **0** (it had not happened yet) in the column of the subject's group. |
| Parts of one total | **Shares of a whole** | One row per category with its amount. |
| Several cells, slices or fields per animal | **Several samples per animal** (Samples per animal) | Each group has one column per animal, with that animal's samples below each other. |
| Many variables per subject | **Many measures per animal** (Many measures) | One row per subject and one column per variable. |

In the same window you can choose:

- **Empty, ready for my data** or **With example data**.
- For groups, what your values are: **Individual values**, **Paired** (one animal per row), or **Already averaged** (you only have the mean, the SD or SEM, and N).
- For Two factors and axis tables, the number of **replicates**. For Two factors, also whether **the same animals** were measured in every row.

> **Repeated measurements.** In a Groups table, keep each subject in the same **row**. In a Two factors table, keep each subject in the same **replicate column** (A:1, A:2, …) in every row. Paired and repeated-measures tests match subjects by these positions.

## 4. Entering data

**Type or paste.** Copy cells in Excel, click a cell in Tessera and press ⌘V. A first row with names becomes the column names. Numbers with a decimal comma (4,5) are read correctly.

**Rows and columns the wrong way round?** Use ⇧⌘V (**Paste transposed**). To always paste this way, right-click a cell and tick **Always transpose when pasting**.

**Import a file.** Press ⌘I and choose a CSV, TSV or Excel file and the kind of table. Numbers with decimal commas and columns separated by `;`, commas or tabs are recognised; the preview shows what was read. Tick **Keep linked to the file** to have Tessera update the table, graph and analyses whenever the file changes.

**Add columns and rows** with **＋ Group**, **＋ Row** or **＋ Column** at the edge of the table. In Many measures tables, **＋ Text column** adds a column with words, such as the group or the animal's name.

**Work on a block.** Drag across cells (or ⇧-click) to select them. A small bar then offers **Clear**, **Exclude**, **Copy** and **Fill**.

**Leave a value out.** Select it and press ⌘E. An excluded value stays in the table, but graphs and analyses ignore it. Press ⌘E again to bring it back.

**Calculated columns.** Click **＋ Calculated** in a Groups or Many measures table and type a formula:

| Formula | What it gives |
|---|---|
| `= B / A * 100` | column B as a percentage of column A |
| `= [Weight (g)] / 1000` | a column by its name, in square brackets |
| `= B - COLMEAN(B)` | each value minus the column's mean (also `COLSD`, `COLSEM`, `COLMEDIAN`, `COLSUM`, `COLMIN`, `COLMAX`, `COLN`) |
| `= IF([Group] = "Drug", B, NA)` | only the values of one group |
| `= B - MEANIF(B, [Group], "Vehicle")` | each value minus the mean of the vehicle group |
| `= B - LAG(B)` | the change from the row above |

`LOG`, `LN`, `SQRT`, `ABS`, `ROUND`, `RANK` and `CUMSUM` also work.

**Dates and times on X.** In an axis table, set **X is** to numbers, dates, times of day or durations. Dates are analysed as days since **Day 0**, and times as hours.

## 5. Making every kind of graph

Every graph starts the same way: make the right table (see [section 3](#3-which-table-do-i-need)), enter your data, and then choose how it looks.

- Click **Graph type** above the graph. A panel opens beside it with a small picture of **your own data** in every form this table can have. Click one, and the graph changes straight away. **Back to …** at the bottom, or ⌘Z, undoes it.
- At the bottom of the panel you choose the **Error bars**: SEM, SD, 95% CI, median with quartiles, range or none.
- Some graphs follow from the analysis, such as a PCA or a correlation matrix. Choose the analysis first. The rest of their look is in **Format**, under **Style**.
- You can also press ⌘K and type the graph's name, such as `violin` or `heat map`.

![Graph type shows your own data in every form](images/graph-types.png)

### Several graphs of the same data

One table can have as many graphs as you like, so you don't have to copy your data to show it in another way.

1. Click **＋** beside **Graph 1**, above the graph. **Graph 2** appears, and starts as a copy of the graph you were looking at.
2. Click **Graph type** and choose another kind of graph. **Graph 1** stays as it was.
3. Click a name to switch between the graphs. Double-click a name to change it, for example to “Box plot”.

Each graph keeps its own colours, titles and other formatting. They all share the table and its analyses, so when you change a value, every graph follows. **−** beside the names deletes the graph you are looking at, not the data.

### 5.1 Graphs of groups

Table: **Compare groups**.

#### Every value

| <img src="images/graphs/scatter-dot.png" alt="Dots" width="270"> | <img src="images/graphs/scatter-bar.png" alt="Bars with dots" width="270"> | <img src="images/graphs/before-after.png" alt="Paired lines" width="270"> |
|---|---|---|
| **Dots** | **Bars with dots** | **Paired lines** |

| <img src="images/graphs/before-after-mean.png" alt="Paired lines and averages" width="270"> |
|---|
| **Paired lines and averages** |

**Dots** (also called a scatter dot plot). Every value as a point, with a line at the mean and error bars. This is the best choice for small groups. In **Format**, **Spread** sets whether points spread out without overlap or stay in a narrow column.

**Bars with dots.** The same points on top of a bar at the mean.

**Paired lines** (a before-after graph). A line joins the values of each subject.
1. Enter each subject in one row.
2. Click **Graph type**, then **Paired lines**.
3. Click **Analyze** and add a **Paired t test** or **Wilcoxon** test (two columns), or a **repeated-measures ANOVA** (three or more). The one that fits is marked **Suggested**.

**Paired lines and averages.** Connected points together with each group's mean and error bar.
1. Choose **Paired lines and averages**, and the **Error bars** you want.
2. In **Format**, **Group mean** places the mean **Beside points** or **On points**.
3. **Separate equal points** moves nearly equal values apart so that none is hidden.

#### Spread of the values

| <img src="images/graphs/box.png" alt="Box plot" width="270"> | <img src="images/graphs/violin.png" alt="Violin plot" width="270"> |
|---|---|
| **Box plot** | **Violin plot** |

**Box plot.** The box runs from the 25th to the 75th percentile with a line at the median. In **Format**, **Whiskers** sets whether they reach the smallest and largest value (**Min–max**) or follow **Tukey** (1.5 times the interquartile range, with outliers as points).

**Violin plot.** Shows the shape of the distribution. It needs a fair number of values per group; with fewer than about 15, dots are more honest.

**Show points** in **Format** adds or hides the individual values.

#### Averages

| <img src="images/graphs/bar.png" alt="Bars" width="270"> | <img src="images/graphs/mean-error.png" alt="Averages only" width="270"> |
|---|---|
| **Bars** | **Averages only** |

In **Format** you can choose **Error bars** both ways or above only, and **Connect means** to join the groups with a line. Say in your figure legend whether the error bars are SD, SEM or 95% CI.

#### A closer look

| <img src="images/graphs/histogram.png" alt="Histogram" width="270"> | <img src="images/graphs/qq.png" alt="QQ plot" width="270"> | <img src="images/graphs/estimation.png" alt="Estimation plot" width="270"> |
|---|---|---|
| **Histogram** | **QQ plot** | **Estimation plot** |

- **Histogram.** How many values fall in each range. In **Format**, set the **Bin width** and **First bin**, and show **Counts**, **Percent** or **Cumulative %**.
- **QQ plot.** If the values are normally distributed, the points lie on the diagonal line.
- **Estimation plot.** For two groups: the values, and beside them the difference between the means with its 95% confidence interval. If the interval does not include 0, the groups differ.

#### Sideways graphs and rasters

| <img src="images/graphs/horizontal-bars.png" alt="Sideways bars" width="270"> | <img src="images/graphs/horizontal-dots.png" alt="Sideways dots" width="270"> | <img src="images/graphs/raster.png" alt="Raster" width="270"> |
|---|---|---|
| **Sideways bars** | **Sideways dots** | **Raster plot** |

Sideways graphs suit long group names.

**Raster plot** shows events over time, such as spikes or licks. Make one column per trial and enter the times of the events in it.

### 5.2 Graphs with two factors

Table: **Two factors**.

| <img src="images/graphs/grouped-bars.png" alt="Bars with dots" width="270"> | <img src="images/graphs/grouped-points.png" alt="Dots" width="270"> | <img src="images/graphs/grouped-lines.png" alt="Lines" width="270"> |
|---|---|---|
| **Bars with dots** | **Dots** | **Lines** |

| <img src="images/graphs/grouped-horizontal.png" alt="Sideways bars" width="270"> | <img src="images/graphs/stacked.png" alt="Stacked bars" width="270"> | <img src="images/graphs/stacked-100.png" alt="Stacked to 100%" width="270"> |
|---|---|---|
| **Sideways bars** | **Stacked bars** | **Stacked to 100%** |

| <img src="images/graphs/heatmap.png" alt="Heat map" width="270"> |
|---|
| **Heat map** |

| Graph | Good for |
|---|---|
| **Bars with dots** and **Bars** | comparing groups within each row, with or without every value |
| **Dots** | the same, showing every value without bars |
| **Lines** | learning curves and other changes over days or trials |
| **Sideways bars** | long row names |
| **Stacked bars** | parts that add up, such as time in each state |
| **Stacked to 100%** | the same as percentages of each row's total |
| **Heat map** | many rows and columns; each cell shows the mean |

For a heat map, **Format** has the **Colour scale** (Viridis, Magma, Blues or Blue–red) and **Values in cells**.

**To swap what is on the X axis and what is in the legend**, use **⋯**, then **Transpose…**.

### 5.3 Curves, time courses and correlations

Table: **Something along an axis**.

| <img src="images/graphs/xy-line.png" alt="Time course" width="270"> | <img src="images/graphs/xy-right-axis.png" alt="Two Y axes" width="270"> | <img src="images/graphs/dose-response.png" alt="Dose-response curve" width="270"> |
|---|---|---|
| **Time course** | **Two Y axes** | **Dose-response curve** |

| <img src="images/graphs/regression.png" alt="Correlation with a fitted line" width="270"> |
|---|
| **Correlation with a fitted line** |

**A time course or line graph**
1. Enter time in X and your replicates in Y.
2. In **Format**, choose whether to show **Mean & error** or **Each replicate**, and switch on **Connect means**.

**Two Y axes**
1. Enter both measurements as data sets of the same table.
2. In **Format**, open **Axes** and tick one data set under **Right Y axis**. Give that axis its own title.

**A dose-response curve**
1. Enter the concentrations in X as they are (for example `1e-8`), not as logarithms.
2. Under the graph, add an analysis and choose **Nonlinear regression**.
3. Tick **X values are concentrations: fit against log(X)** and choose an equation under **Dose-response: stimulation** or **Dose-response: inhibition**.
4. In **Format**, set the X axis to **Log10**.
5. The result card gives the EC50 or IC50 with its confidence interval. The home screen's **Dose–response curve** has all this set up already.

**A correlation with a line**
1. Enter one measurement in X and the other in Y, with one row per subject.
2. Add **Linear regression** for the line, slope and R², or **Correlation** for Pearson and Spearman r.
3. For a shaded band around the line, use **Nonlinear regression** with the equation **Straight line**, then set **Band** in **Format** to **Confidence** (where the true line lies) or **Prediction** (where new values would fall).

**A standard curve.** Fit a line or a curve, then type your unknown Y values in **Interpolate unknown Y values** to read off their X.

### 5.4 Survival and other times to an event

Table: **Time until an event**.

| <img src="images/graphs/survival-curve.png" alt="Survival curve" width="270"> | <img src="images/graphs/survival-risk.png" alt="With 95% CI and number at risk" width="270"> |
|---|---|
| **Survival curve** | **With 95% CI and number at risk** |

1. Enter one row per subject: the time, and **1** if the event happened or **0** if the subject left the study or the study ended first. Leave the other groups' columns empty.
2. The curves and the log-rank test appear by themselves.
3. In **Format**, choose percent or fraction, and switch the ticks for censored subjects, the **95% CI band** and the **number at risk** table on or off.

It works just as well for latencies, such as the time until an animal finds the platform.

### 5.5 Counts

Table: **Counts of outcomes**.

| <img src="images/graphs/counts-stacked.png" alt="Stacked, % of each group" width="270"> | <img src="images/graphs/counts-side.png" alt="Side by side, counts" width="270"> |
|---|---|
| **Stacked, % of each group** | **Side by side, counts** |

1. Enter how many subjects had each outcome.
2. In **Format**, choose bars **stacked** or **side by side**, and **% of row** or **counts**.
3. Fisher's exact test runs by itself; you can change it to chi-square.

### 5.6 Shares of a whole

Table: **Shares of a whole**.

| <img src="images/graphs/pie.png" alt="Pie" width="270"> | <img src="images/graphs/donut.png" alt="Donut" width="270"> |
|---|---|
| **Pie** | **Donut** |

In **Format**, choose **Pie** or **Donut** and label the slices with the percentage, the value or nothing. To compare shares between several groups, use a Two factors table with **Stacked to 100%** instead.

### 5.7 Several samples per animal

Table: **Several samples per animal**.

| <img src="images/graphs/nested.png" alt="Samples coloured by animal" width="270"> |
|---|
| **Samples coloured by animal** |

The points of one animal share a colour, and each animal's mean is marked. The **nested** test compares the groups by animal, so that ten cells from one mouse do not count as ten mice.

### 5.8 Many variables

Table: **Many measures per animal**.

| <img src="images/graphs/mv-scatter.png" alt="Scatter" width="270"> | <img src="images/graphs/bubble.png" alt="Bubble" width="270"> | <img src="images/graphs/volcano.png" alt="Volcano" width="270"> |
|---|---|---|
| **Scatter** | **Bubble** | **Volcano** |

| <img src="images/graphs/correlation-matrix.png" alt="Correlation matrix" width="270"> | <img src="images/graphs/pca.png" alt="PCA biplot" width="270"> | <img src="images/graphs/scree.png" alt="PCA scree plot" width="270"> |
|---|---|---|
| **Correlation matrix** | **PCA biplot** | **PCA scree plot** |

| <img src="images/graphs/kmeans.png" alt="Clusters" width="270"> |
|---|
| **Clusters** |

**Scatter, bubble or volcano.** In **Format**, set **Kind**:
- **Scatter:** choose the X and Y variables.
- **Bubble:** also choose the variable that sets the size of the points.
- **Volcano:** choose the column with the log₂ fold change and the one with the raw P values, then set the cut-offs **|Fold change| ≥** and **P below**. Add a text column with gene names to label the hits.

**Correlation matrix.** Add the analysis **Correlation matrix** (Pearson or Spearman). The graph becomes a heat map of r, with a star where P < 0.05.

**PCA.** Add **Principal component analysis**. In **Format**, **Show** switches between **Scores** (each subject), **Biplot** (subjects and variables), **Loadings** (each variable) and **Scree plot** (how much variance each component explains).

**Clusters.** Add **K-means** or **Hierarchical clustering** and set the number of **Clusters**. The points take the colour of their cluster.

### 5.9 Common graphs in papers

| <img src="images/graphs/one-sample.png" alt="Each group against 0" width="270"> | <img src="images/graphs/two-by-two.png" alt="2 × 2 with a drug row" width="270"> | <img src="images/graphs/journal.png" alt="Journal style" width="270"> |
|---|---|---|
| **Each group against 0** | **2 × 2 with a drug row** | **Journal style** |

- **A preference or discrimination index tested against 0.** Start from **Groups vs 0 and each other** on the home screen. # marks a group that differs from 0, and * marks a difference between groups.
- **Four groups in pairs with a “Drug − − + +” row.** Start from **2 × 2 with a drug**. In **Format**, **Axes** you can edit the **label row under the axis** and the **gap after a column**.
- **Journal style.** **Format**, **Style**, **Journal style** sets mean ± SEM, small black points and thin lines in one click. Click it again to go back.

## 6. Formatting a graph

**Click what you want to change.** Click a bar, axis, title, legend or bracket, and **Format** shows its settings. Click a bar once for its whole data set, and again for only that bar. You can also click one single point.

**Right-click** (two-finger click on a Mac) for the most used options: colours, patterns, hiding a data set, **Add text here**, copying and exporting.

**Double-click** a title or label to retype it. **Drag** the legend, text and brackets to move them.

**Exact sizes.** Every slider has a number beside it. Drag the slider, or type the size you want and press Return. Beside a size you choose the unit: mm, cm, pt or px. It then counts for all sizes. They are the sizes on paper when the graph is printed or exported at its own size; a graph you scale in a figure scales along. In dot plots, **Centre line** is the length of the line at the mean or median.

At the top of **Format** you choose what to change: **Everything**, or one group by its name and colour. The panel has these parts:

| Part | What you can set |
|---|---|
| **Style** | graph type, error bars, points, column width, bar direction, colours and palettes, fill, borders, opacity, symbol shapes and sizes, line width |
| **Significance & labels** | brackets or letters, stars or P values, cut-offs, the mean, median or n above each column |
| **Groups** | order, colour, and showing or hiding each one |
| **Axes** | length in cm, range, ticks, log scale, decimals, a prefix or suffix such as %, breaks, grid, frame, label angle, extra label rows |
| **Text** | titles, legend, text on the graph, font, sizes, bold |

**How do I…**

| I want to… | Do this |
|---|---|
| change one group's colour | click the group, then choose a colour |
| use colour-blind safe colours | **Style**, **Colours**, **Colour-blind safe (Okabe–Ito)** |
| make my own palette | **Style**, **Colours**, **New palette…** |
| make a bar striped | right-click the bar, then **Pattern** |
| start the Y axis at another value | click the Y axis and set the minimum |
| cut a piece out of the Y axis | click the Y axis and fill in the break, from and to |
| use a log axis | click the axis and choose **Log10** |
| write superscript or subscript | type `^2^` or `_2_` in a title, as in `cm^2^` or `CO_2_` |
| set the exact size | **Axes**, axis length in cm |
| show n above the bars | **Significance & labels**, **Above columns**, **n** |
| make several graphs look the same | right-click, **Copy formatting**, then **Paste formatting** on the other graph |

## 7. Statistics

### 7.1 Running a test

1. Click **Analyze** above the graph, or scroll down, to get to the **Add an analysis** card. The best guess for your table is marked **Suggested**, with the reason. Nothing runs until you click.
2. Click a suggested test to run it. Or click **Choose a test…** for a list of all tests for this table: pick one, check its settings and press **Run**. Nothing runs before that.
3. Read the result card: a plain sentence such as “The groups differ”, and the main numbers.
4. Click **Details & settings** for the options, the full tables, the checks and the R code.

A table can have several analyses, for example an ANOVA and its nonparametric version. Drag a card by its **⠿** handle to change the order. When you change the data, every analysis runs again.

Once a table has results, **Analyze** takes you to them.

Tessera suggests a test from the shape and names of your table. It doesn't know your design, so the choice is yours. A few tables start with their usual test, because the graph needs it or there is one standard choice: survival curves, several samples per animal, shares of a whole, and counts of outcomes (Fisher's exact test). The ready-made designs on the home screen come with their test too. You can change or remove any of these.

### 7.2 Which test should I use?

**Comparing groups with one value per subject**

| Your data | Roughly normal | Not normal, or ranks |
|---|---|---|
| One group against a fixed value (0, 0.5, 100%) | One sample t test | Wilcoxon signed-rank |
| Two separate groups | Welch's t test, or unpaired t test if the SDs are alike | Mann-Whitney |
| The same subjects twice | Paired t test | Wilcoxon (paired) |
| Three or more separate groups | One-way ANOVA, or Welch's ANOVA if the SDs differ | Kruskal-Wallis |
| The same subjects three times or more | Repeated-measures one-way ANOVA | Friedman |

**Other designs**

| Your data | Test |
|---|---|
| Two factors | Two-way ANOVA |
| Two factors, the same subjects in every row | Two-way repeated-measures ANOVA |
| Two factors, not normal | Aligned rank transform (ART) ANOVA |
| Three factors | Three-way ANOVA (name the column groups “B level / C level”) |
| Two groups compared separately in every row | Multiple t tests, with a correction for the number of rows |
| Several samples per animal | Nested t test or nested ANOVA |
| Unequal or missing repeated measurements, or several random factors | Mixed model |
| Two measurements per subject | Correlation, or linear regression |
| A curve | Nonlinear regression |
| Two methods measuring the same thing | Bland-Altman, or Deming regression |
| How well a measurement separates patients from controls | ROC curve |
| Counts of outcomes | Fisher's exact test, or chi-square for large counts |
| Time until an event | Kaplan-Meier with the log-rank test |
| Predicting one variable from several | Multiple regression, or logistic regression for yes/no |

### 7.3 Which post hoc test?

An ANOVA says whether there is a difference somewhere. A **post hoc test** (also called a multiple comparisons test) says which groups differ. When you choose an ANOVA, Tessera lists the post hoc tests that are valid after it, marks the one that fits your experiment best as **Recommended**, and says why. You can choose any of the others.

![Choosing a post hoc test: the valid ones side by side, with the recommended one marked](images/post-hoc.png)

The recommendation looks at how the experiment is set up: what you compare, the number of values, repeated measurements, and how different the spread of the groups is. It never looks at the P values.

| You want to compare | Compare | Recommended |
|---|---|---|
| every group with every other | **every pair of columns** | **Tukey** |
| every group with one control | **each column with a control**, and choose the control | **Dunnett** |
| only a few pairs you planned beforehand | **only the pairs I choose** | **Šídák** |
| groups with a very different spread | Welch's ANOVA | **Games-Howell**, or **Tamhane's T2** with fewer than 6 values in a group |
| groups after Kruskal-Wallis or Friedman | every pair, or each with a control | **Dunn** |
| Two factors tables, also with repeated measurements | **groups within each row** or **rows within each group** | **Šídák** |

For Two factors tables, **groups within each row** compares Wild type and Knockout on every day, and **rows within each group** compares Day 1 and Day 4 in each genotype. **Tukey** corrects for each row (or group) on its own, and the other tests for all comparisons together.

The result shows the test that was used, for example **Post hoc test: Tukey**. Click it to choose another one. Decide before you look at the P values: trying several tests until one is significant gives false positives.

**Fisher's LSD** does not correct for the number of comparisons, so it gives more false positives.

### 7.4 Checking the assumptions

- **Normality.** Add **Normality & lognormality** to test each group (D'Agostino-Pearson, Anderson-Darling, Shapiro-Wilk, Kolmogorov-Smirnov). For ANOVAs, Tessera also tests the **residuals** and draws their QQ plot in the details. The residuals are what the ANOVA assumes to be normal.
- **Equal SDs.** One-way ANOVA results include Brown-Forsythe and Bartlett's tests. If the SDs differ, use Welch's ANOVA.
- **Sphericity.** Repeated-measures ANOVAs use the Geisser-Greenhouse correction. The comparisons between groups don't assume sphericity either: each uses only the values of the two groups it compares.

With very small groups these tests rarely find a problem, and with very large groups they find problems that don't matter. Look at the data too.

### 7.5 Repeated measurements

1. Make sure subjects line up (rows in a Groups table, replicate columns in a Two factors table).
2. Choose **Repeated-measures one-way ANOVA**, or **Two-way ANOVA** with the setting for which factor is repeated: rows, or both.
3. If some measurements are missing, use the mixed model, which keeps the subjects that have gaps.

**Two paired measurements in every row**, such as novel and familiar on each day: choose **Multiple t tests**, set them to paired, and click **Pair by name** to find the pairs.

### 7.6 Mixed models, step by step

Choose **Linear / mixed model** and answer the questions from top to bottom:

1. **Outcome:** the variable you measured.
2. **It is…** a measurement, a skewed positive measurement, yes/no, or a count.
3. **Explained by:** click the variables that may affect it, such as Group and Day. With more than one, choose whether **Effects can depend on each other** (an interaction).
4. **Repeated on:** the animal, cell or subject that was measured more than once. Tick **own slope** if each one may also respond differently.
5. **Compare:** which groups to compare, within what, and with which correction.

Below, Tessera writes the model as a sentence and as an R formula. For this analysis, a Many measures table with text columns (Group, Mouse, Day) works best, with one row per measurement.

### 7.7 Fitting curves

In an axis table, choose **Nonlinear regression**. In the details:

- **Equation.** 60 built-in equations: dose-response, binding, enzyme kinetics, exponential growth and decay, lines and polynomials, peaks and sigmoids. Or **Type your own equation…**, such as `Y = A * exp(-K * X) + C`.
- **Parameters.** Hold one constant (for example Bottom at 0), give it a limit, or share it between all data sets (a global fit).
- **Weighting.** Choose relative weighting (1/Y²) if the scatter grows with Y.
- **Compare.** Ask whether a parameter such as LogEC50 **differs between data sets**, or whether **another equation fits better**.

The result gives every parameter with its confidence interval, R², and a graph of the residuals, which should scatter evenly around 0.

### 7.8 Planning an experiment

- **Power and Sample Size** (**Analyze** menu, or **⋯**): choose the kind of test, then ask **how many animals / samples I need**, **the power I have** or **the smallest effect I can detect**.
- **Simulate Data / Monte Carlo:** make example data from means and SDs or from a curve, or find the power by simulating your experiment many times.

### 7.9 Reporting

- **Write Methods Paragraph** writes a draft of the statistics section from the analyses in your project. Check it before you use it.
- **Correct P Values Across Analyses** corrects several separate tests as one family (Holm, Bonferroni, Hochberg or Benjamini-Hochberg).

[STATISTICS.md](STATISTICS.md) lists every test and the R function behind it.

## 8. Significance stars and brackets

Stars on the graph come from the analyses, so they change when your data changes.

| <img src="images/graphs/scatter-bar.png" alt="Brackets with stars" width="270"> | <img src="images/graphs/letters.png" alt="Letters" width="270"> | <img src="images/graphs/one-sample.png" alt="Two analyses, two symbols" width="270"> |
|---|---|---|
| **Brackets with stars** | **Letters** | **Two analyses, two symbols** |

- **Show or hide them.** Click the symbol button (such as `*`) at the top of a result card.
- **Another symbol.** Click the small arrow beside it to choose #, †, ‡, §, $, & or the P value. This keeps two analyses apart on one graph.
- **Stars or P values.** **Format**, **Significance & labels**, **Label**: symbols, the P value, or both.
- **What a star means.** By default * is P ≤ 0.05, ** ≤ 0.01, *** ≤ 0.001 and **** ≤ 0.0001. You can change the cut-offs and choose **≤** or **<**. This applies to the whole project.
- **Adjusted or unadjusted P.** After an ANOVA, stars use the P value adjusted for multiple comparisons, unless you change it.
- **Show ns** also marks comparisons that are not significant.
- **Leave one bracket out.** Right-click it and choose **Hide this bracket**. To get it back, right-click another bracket and choose **Show hidden brackets**, or use the button in **Format**.
- **Letters instead of brackets.** Groups that share a letter do not differ. This keeps graphs with many groups readable.
- **Bracket style.** Click a bracket to set the length of its tips, line thickness, spacing and label size. Drag a bracket up or down to move it.
- **A symbol above one group** (such as # after a one-sample test) can also be dragged left and right, within its column. Near the middle it snaps into place.
- **Add the key to the graph** places a text that says what each symbol means.

## 9. Changing and checking your data

These are in the **Analyze** menu and under **⋯**. Transforming, normalising and the like make a **new table**, so your original data stays as it was.

| Tool | What it does |
|---|---|
| **Transform** | log10, ln, log2, square root, 1/Y, Y², multiply or add, z score, or your own formula with Y, X and K |
| **Normalize** | to 0–100% of each data set, to its first value, or as a fraction of its total |
| **Remove Baseline** | subtracts or divides by the first value, the mean of the first rows, or a control data set |
| **Smooth, Differentiate or Integrate** | for curves in axis tables |
| **Transpose** | swaps rows and columns |
| **Identify Outliers** | ROUT or Grubbs' method in Groups tables; **Exclude outliers** then leaves them out |

Decide how you treat outliers before you look at the result, and report it in your paper.

## 10. Exporting and sharing

### 10.1 Exporting a graph

Click **Export** above the graph.

| Choose | For |
|---|---|
| **PDF** | journals and printing; stays sharp at any size |
| **SVG** | editing in Illustrator, Inkscape or Affinity |
| **PNG** | slides, web pages and Word |
| **TIFF** | journals that ask for it |
| **Copy as picture** (⇧⌘C) | pasting straight into PowerPoint, Keynote or Word |
| **R script only** | the code and the data, without a picture |

**Resolution** for PNG and TIFF is at the bottom of the same menu. 300 dpi is fine for most uses; many journals ask for 600 or more for line art.

### 10.2 The data and R script that come with it

When **Also save the R code to reproduce it** is ticked in the Export menu, you get three files. For a graph called *Body weight*:

| File | What it is |
|---|---|
| `Body weight.pdf` | the picture |
| `Body weight - Tessera data.csv` | your whole table, which also opens in Excel |
| `Body weight.R` | a script that reads the CSV file, repeats the statistics and draws the graph |

To run the script, keep it in the same folder as the CSV file, open it in RStudio, set the working directory to that folder (**Session**, **Set Working Directory**, **To Source File Location**) and click **Source**. It needs the package ggplot2, and some analyses need others, such as lme4. It saves its own picture as `Body weight (drawn by R).pdf`.

Values you excluded are still in the data file. The script leaves them out in lines you can see, such as `d[3, "KO"] <- NA  # excluded, was 9.1`.

If you change the CSV file later, the statistics in the script follow the new numbers, and so do bar, dot, box, mean-with-error and XY graphs. Before-after graphs, violins, survival curves, heat maps, pies and fitted curves keep the shapes Tessera drew, and the script warns you about that. Change the data in Tessera and export again instead.

### 10.3 Exporting several experiments at once

To save many graphs together with their data and R code:

1. Choose **File**, **Export Experiments…** (⇧⌘E), or click the small export button beside **Experiments** in the sidebar.
2. Tick the experiments you want. **Select all** ticks every one that has numbers in it.
3. Tick what to save: graphs as **PDF**, **SVG**, **PNG** or **TIFF** (you can tick more than one), **R code**, **Data tables** and **Statistics**. Tessera remembers these choices.
4. Click **Choose where to save…** and pick a place, such as your Documents folder.

![The window for exporting several experiments](images/export-many.png)

If you have already selected experiments in the sidebar, click **Export…** there, or right-click one of them. The window then opens with those ticked.

Tessera makes a new folder named after your project, with a folder for each experiment:

```
My project - export
├── Body weight
│   ├── Body weight.pdf
│   ├── Body weight - Tessera data.csv
│   └── Body weight.R
├── Training
│   ├── Training - Graph 1.pdf
│   ├── Training - Graph 1.R
│   ├── Training - Graph 2.pdf
│   ├── Training - Graph 2.R
│   └── Training - Tessera data.csv
└── Statistics.csv
```

- **Several graphs of one table** are all exported, each with its own script. They read the same data table, so keep the files of an experiment together.
- **Nothing is overwritten.** If there is already a folder with that name, the new one gets a number.
- **Statistics.csv** holds the results of every analysis, one result in each row: overall tests, effects, comparisons, effect sizes and fitted values, with confidence intervals and P values. The numbers are not rounded. It opens in Excel.
- **Names.** Signs that Windows or a Mac doesn't allow in file names, such as `/` and `:`, become a hyphen. Long names are shortened.
- Figures are not included. Export them from the figure itself.

### 10.4 Sharing a project

- **Send the `.tessera` file** to someone who has Tessera. It holds the data, analyses, graphs and figures.
- **File, Share as Read-Only Web Page…** saves one HTML file that opens in any browser, for people without Tessera.

## 11. Building a figure

![A figure with panel letters and print checks](images/figure.png)

**Make the page**
1. Click **Add to figure** above a graph and choose a figure or a new one. Or make a new figure in the sidebar and drag experiments onto the page.
2. Under **Page**, choose a journal's size as **Preset**, or type the size in mm.
3. Set the number of columns at **Arrange graphs** and click **Line up**. The axes of all panels align.

**Change a graph in the figure.** Click it and choose **Edit graph here**, or double-click it. Graphs stay linked: when the data changes, the figure changes too.

**Give all panels the same look.** Under **One style for all panels**, set the text size, line thickness and font as they should be in print, and click **Apply to every panel**.

**Panel letters** appear by themselves. Drag one to move it, or double-click it to change it. The style can be A, a or (A).

**Add more** from the toolbar: text, shapes, lines, arrows, significance brackets, icons, images and SVG drawings.

**Microscopy images.** Drag the corner to resize an image; it keeps its proportions unless you hold Shift. Select the image to crop it or change its brightness and contrast (always for the whole image). Enter the **µm per pixel** and the length of the **bar**, and Tessera draws a scale bar that stays correct when you resize or crop the image.

**Move things precisely.** Pink guides show when things line up, and arrow keys nudge. ⇧-click selects several items, which you can align, distribute, group or lock from the toolbar.

**Check before you send it.** **Preflight check** warns about text that is too small, very thin lines, red and green used together, and images with too few pixels.

**Export figure**

| Button | What you get |
|---|---|
| **PDF (vector)** | for journals and printing |
| **SVG (Illustrator layers)** | each panel and text as a named layer |
| **PNG 600 dpi** | a picture |
| **PowerPoint** | a slide with text you can still edit |
| **Source data (Excel)** | the values behind every panel, as many journals ask for |
| **R code** | a data file and a script for every graph, and `figure.R`, which draws them all on one page |

Tick **With R code** to save the R code with every PDF, SVG and PNG.

## 12. The R code behind everything

Switch on **</> Code** at the top right to see the R code of every analysis and graph.

- **The code uses your data by name.** The first lines say which table it is, for example `d <- experiments[["Body weight"]]`. `d` is that table, with one column per group. `long` is the same data with one row per value (`group`, `value`, `row`; Two factors tables also have `col` and `subject`).
- **The style list holds no data.** In the code of a graph, `bar_style` says how each bar looks: its place, width and colours. The heights, error bars and points are worked out from `long`.
- **Exact copy and Short version.** The code of a graph comes in two versions:
  - **Exact copy** draws the same picture as Tessera. It is long, because every position and size is written out. Use this one for a paper. It is what you see first, and what exports contain.
  - **Short version** is the same graph in ordinary ggplot2, easy to read and change. **It is not an exact copy:** the numbers come from the same table, but the spacing, point positions, axis ticks and any single bars or points you formatted can differ. A few graphs, such as estimation plots, PCA graphs and graphs with two Y axes, only have the exact copy.
- **Copy** the code, or **edit** and run it right there.
- **Use R's version of this graph instead** shows R's own drawing in place of Tessera's, also in figures and exports. A bar above the graph says so. Changes in **Format** are redrawn by R a moment later. If you edited the code yourself, click **Redraw with my changes**. **Use Tessera's graph** goes back.

You never need the code to use Tessera. It is there so that you and others can check and repeat your work.

## 13. The R console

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

| Look things up | |
|---|---|
| `tessera_help()` | lists all commands |
| `tessera_experiments()` | the experiments, their tables and analyses |
| `tessera_data("name")` | one experiment's data (`long = TRUE` for long form) |
| `tessera_results()` | the results of the analyses on screen, as a list you can work with |

| Graphs and analyses | |
|---|---|
| `tessera_do("box plot, SEM")` | anything you could type in the command bar |
| `tessera_graph(type = "bar", yLog = TRUE)` | change graph settings by name; `tessera_graph()` lists them all |
| `tessera_add_graph("box plot")` | another graph of the same data; `tessera_show_graph("Graph 1")` and `tessera_remove_graph("Graph 2")` show or remove one |
| `tessera_analyse("anova1", posthoc = "dunnett", control = "Vehicle")` | choose the main analysis (`add = TRUE` adds another) |
| `tessera_remove_analysis(2)` | remove the second analysis |

| Experiments and data | |
|---|---|
| `tessera_new(df, "Simulated", type = "column")` | a new experiment from a data frame |
| `tessera_select("name")` | show another experiment |
| `tessera_rename("Body weight")` | a new name; `tessera_rename("KO", column = "Knockout")` renames a group |
| `tessera_duplicate()`, `tessera_delete()` | copy or delete an experiment; Tessera asks before it deletes |
| `tessera_set_data(df)` | replace the data on screen |
| `tessera_set_value(4.2, row = 3, column = "Control")` | change one value; `NA` empties the cell |
| `tessera_exclude(3, "Control")` | leave a value out of the graph and the analyses; `tessera_include(3, "Control")` brings it back. Without a column, the whole row. |
| `tessera_outliers()` | find outliers with ROUT (or `method = "grubbs"`); `exclude = TRUE` leaves them out |
| `tessera_notes("Batch 2", add = TRUE)` | write in the notes of the experiment |

| Calculations (each makes a new table) | |
|---|---|
| `tessera_transform("log10")` | also `ln`, `log2`, `sqrt`, `reciprocal`, `square`, `zscore`, `times` and `plus` (with `k = 2`), or a formula such as `"Y * 100 / K"` |
| `tessera_normalize("0-100")` | also `"first"` and `"fraction"` |
| `tessera_baseline(result = "percent")` | against the first value, the first rows (`rows = 3`) or a group (`column = "Control"`) |
| `tessera_curve("smooth")` | also `"derivative"` and `"integral"`, for tables with X values |
| `tessera_transpose()` | swap rows and columns |

| Figures, exports and the project | |
|---|---|
| `tessera_figure(c("Weights", "Survival"), columns = 2)` | put graphs together in a figure with their axes lined up; `add_to = "Figure 1"` adds to one you have |
| `tessera_export("~/Desktop/graph.pdf")` | save the graph as PDF, SVG, PNG or TIFF, or a figure with `figure = "Figure 1"` |
| `tessera_export_all("~/Desktop")` | save [several experiments](#103-exporting-several-experiments-at-once) at once; choose with `experiments = `, `formats = c("pdf", "png")`, `r_code`, `data` and `statistics` |
| `tessera_save()`, `tessera_open("project.tessera")` | save or open a project |
| `tessera_undo()`, `tessera_redo()` | undo or redo |

Rows and columns are those of the data frame `d`: use their numbers or their names.

Most functions take `experiment = "name"` to work on an experiment that isn't on screen. Changes are made when your code has finished running. Analyses use the same names as everywhere else in Tessera, for example `unpaired_t`, `welch_t`, `paired_t`, `mann_whitney`, `wilcoxon`, `anova1`, `kruskal`, `rm_anova`, `friedman`, `anova2`, `one_sample` (with `mu = 0`), `normality`, `chisq`, `fisher` and `survival`.

The console runs in an R of its own, so long code never holds up the analyses. **Stop** (while code is running) or **Restart R** start that R again; your experiments are not touched.

**A few things to try**

```r
summary(d)
tapply(long$value, long$group, mean, na.rm = TRUE)
tessera_do("violin plot, colour-blind palette")
tessera_analyse("kruskal", add = TRUE)
sim <- data.frame(Control = rnorm(12, 10, 2), Drug = rnorm(12, 13, 2))
tessera_new(sim, "Simulated", type = "column")
```

## 14. Connecting an AI agent (optional)

If you already use an AI assistant on your computer, you can let it work in Tessera: it can read your experiments and results, enter data, choose analyses, change graphs, run R and save figures, while you watch. It is off until you switch it on.

> **Your data.** Whatever the agent reads, including your data, goes to the company that runs the agent. Don't connect one if your data may not leave your computer, for example patient data.

### 14.1 Switch it on

1. Click **Connect an agent** in the console, or **⋯**, then **Connect an AI agent…**.
2. Read the note and tick **Let agents on this computer use Tessera**.
3. Choose your agent's tab and follow the steps below.

### 14.2 Set up your agent

| Agent | What to do |
|---|---|
| **Claude Desktop** | Click **Add Tessera to Claude Desktop**. Quit Claude Desktop completely and open it again. |
| **Claude Code** | Copy the command from the **Claude Code** tab and run it once in a terminal. |
| **ChatGPT desktop app** and **Codex** | Click **Add Tessera to ChatGPT**. Quit the app completely and open it again. |
| **Cursor and others** | Use the address and key from **Other agents**, in the place where your agent lists its MCP servers. |

**ChatGPT by hand:** in the ChatGPT desktop app, open **Settings**, **MCP servers**, **Add server**, choose **STDIO**, and fill in the command, arguments and environment values that the **ChatGPT** tab shows. Save and restart ChatGPT.

ChatGPT and Claude in a **web browser or on a phone** cannot reach Tessera, because the connection stays inside your computer.

Any other agent works if it runs on your computer and supports **MCP**, the Model Context Protocol. Keep Tessera open while the agent works.

### 14.3 What to ask

- “What experiments are open in Tessera?”
- “Make the body weight graph a box plot with SEM and run a one-way ANOVA with Dunnett against Vehicle.”
- “Explain the result of this ANOVA in plain words.”
- “Make a new experiment from these numbers and choose a fitting graph.”
- “Give all my graphs the same Y axis title style and export them as PDF to my desktop.”

Agents make mistakes. Check the test it chose, the data it used and what it says about the result, as you would with a colleague's work.

### 14.4 Staying in control

- Everything the agent does appears in the console, marked **Agent**, and ⌘Z undoes changes in Tessera.
- An agent can also run R code, and R code can read and write files on your computer. Only connect one you trust.
- The toolbar shows when an agent is connected.
- Only programs on your computer that have the key can connect. **Make a new key** shuts out everything that has the old one, so set up your agent again afterwards.
- Untick the box to close the connection.

See [PRIVACY.md](../PRIVACY.md).

## 15. Typing or saying what you want

### 15.1 Typing

Press ⌘K, or click **Tell Tessera what to do…**, and type. Tessera lists what it understood, and you click to apply it. You can combine several things with commas.

| Type | Examples |
|---|---|
| graph types | `box plot`, `violin`, `stacked bars`, `connected dots with mean and SEM` |
| error bars and points | `mean and SEM`, `95% CI`, `hide points`, `bigger points`, `triangles` |
| axes | `log scale`, `y axis 0 to 100`, `ticks every 20`, `labels at 45` |
| colours | `KO red`, `black points`, `palette viridis` |
| style and size | `journal style`, `bigger text`, `8 x 6 cm`, `no legend` |
| titles | `y label Freezing (%)`, `title Grip strength` |
| statistics | `two-way RM ANOVA`, `one sample t test vs 0.5`, `show p values` |

This works with fixed rules on your computer, without internet.

### 15.2 Saying it (trial)

Click **Speak** beside **Tell Tessera what to do…**, or press ⌥Space (Ctrl+Space on Windows and Linux), and say in English what you want. A capsule at the bottom shows what Tessera heard and what it did, with an **Undo** button. The first time, your computer asks whether Tessera may use the microphone.

![Tessera listening](images/voice.png)

| You want | Say, for example |
|---|---|
| a graph | “make it a box plot”, “bars with SEM and hide the points” |
| colours and shapes | “make the first bar white, the second yellow and the third violet”, “turn the points of the control group blue”, “change the points of the second group to squares” |
| the significance brackets | “bring the significance lines closer to the bars”, “make the stars bigger”, “hide the line between the first and the second group” |
| statistics | “compare all groups with a one-way ANOVA and Tukey”, “change the post hoc test to Bonferroni” |
| data | “set row 3 of vehicle to 5.2”, “leave out row 4 of control” |
| the window | “dark mode”, “zoom in”, “open the format panel”, “press Export” |
| to go back | “undo”, or “no, I meant the second bar” |

- **Several things in one sentence** are done together, and one **Undo** takes all of them back.
- **Any button** on the screen can be pressed by saying its name.
- If Tessera isn't sure, it asks **Did you mean one of these?** Click one, or say “the first one”. A plain “t test” always asks which one you mean.
- **To stop**, say “stop”, press Esc, or click the red button. After a minute without a word it stops by itself.

**This is a trial.** It is new, it understands English only, and it sometimes gets a sentence wrong, so look at what it did. A quiet room and a microphone close to you help: while it listens, it also hears other people and may take their words for a request. To hide the button, use **⋯**, **Voice control**.

Your voice stays on your computer. A small speech model inside Tessera turns it into words, without internet, and neither the sound nor the words are saved.

## 16. Keyboard shortcuts

| Keys | What they do |
|---|---|
| ⌘N, ⌘O, ⌘S, ⇧⌘S | new experiment, open, save, save as |
| ⌘I | import CSV or Excel |
| ⇧⌘E | export several experiments |
| ⇧⌘H | home screen |
| ⌘Z, ⇧⌘Z | undo, redo |
| ⌘V, ⇧⌘V | paste, paste transposed |
| ⌘E | exclude or include the selected values |
| ⌘K | type what you want |
| ⌥Space (Ctrl+Space on Windows and Linux) | speak: say what you want, press again to stop |
| ⌘ and the scroll wheel, or two fingers | zoom the graph or the figure |
| ⇧⌘C | copy the graph as a picture |
| ⌘1, ⌘2, ⌘3, ⌘4 | table and graph, table only, graph and results only, graph below the table |
| ⇧⌘R | R console |
| ⇧⌘N | notes |
| ⌥⌘S | show or hide the sidebar |

## 17. Updates, appearance and privacy

**Updates.** Tessera looks for a new version by itself, shortly after it opens and once a day. When there is one, a window on the Home screen shows what is new. Choose **Update now** to download it (you can go on working), **Later** to be reminded the next time you open Tessera, or **Skip this version** to hear only about the one after it. While you work in a project, this is a small notice in the bottom right corner. When the download is done, click **Restart now**, or simply quit Tessera; the new version is there the next time you open it. If you have unsaved changes, Tessera offers to save them first.

After an update, **What’s new** opens once. To read it again, choose **Help**, **What’s New in Tessera**. To switch the check off, or to check now, use **⋯**, **Updates**.

**Light and dark.** Tessera follows your system. To choose yourself, use **View**, **Appearance**. Graphs and figures stay on white, as they will be printed.

**Text size.** Use **View**, **Larger Text and Buttons** (⌘ and + on a Mac, Ctrl and + on Windows and Linux) to make the whole window larger, and **Usual Size** to go back. The size of your graphs in exports stays the same.

**When Tessera feels slow.** Choose **⋯**, **Appearance** and untick **Visual effects**. That switches off the glass, the light under the cursor and all movement. When Tessera notices that it draws slowly on your computer, it asks whether you want this. On Windows and Linux they are off at first, and you can tick the same box to switch them on. Your graphs and exports stay the same.

![Dark mode](images/dark-mode.png)

**Privacy.** We collect nothing, and everything Tessera does happens on your computer. It has no accounts and no tracking. If you connect an AI agent, what that agent reads goes to the company that runs it (see [section 14](#14-connecting-an-ai-agent-optional)). The only network request is the check for updates, which you can switch off. See [PRIVACY.md](../PRIVACY.md).

## 18. When something doesn't work

| Problem | Try this |
|---|---|
| **A test I want isn't offered** | It may need another table; see [section 3](#3-which-table-do-i-need). Click **Choose a test…** to see everything this table allows. |
| **The paired test gives an error or a strange N** | Check that each subject is in the same row, with a value in every column that is compared. |
| **There are no stars** | The comparison may not be significant (switch on **Show ns** to see it), the symbol on the result card may be off, or the ANOVA does not compare the groups you expected (see [section 7.3](#73-which-comparisons-after-an-anova)). |
| **The curve doesn't fit** | Check that **fit against log(X)** matches your equation. Hold a parameter you know constant, or try a simpler equation. |
| **My changes don't show on the graph** | A bar above the graph may say that it shows R's version from edited code. Click **Redraw with my changes** or **Use Tessera's graph**. |
| **Numbers are read as text** | Remove units and other letters from the cells. |
| **The exported R script can't find the data** | Keep the CSV file beside the script and set the working directory to that folder. |
| **The agent can't reach Tessera** | Keep Tessera open, check that the box in **Connect an AI agent…** is ticked, and restart the agent completely. If you made a new key, set the agent up again. |
| **The console is stuck** | Click **Stop**, or **Restart R**. Your experiments are not affected. |
| **Tessera doesn't hear me** | Allow the microphone for Tessera in the settings of your computer, under **Privacy**, **Microphone**. Check that the right microphone is chosen in the sound settings. |
| **Tessera feels slow or the movement stutters** | Untick **Visual effects** in **⋯**, **Appearance**. |
| **Windows warns when installing** | Choose **More info**, then **Run anyway**. |
| **The AppImage doesn't open (Linux)** | Allow it to run first: right-click the file, **Properties**, **Permissions**, or `chmod +x` in a terminal. On Ubuntu and Debian the .deb package is easier. |
| **An update asks for my password (Linux)** | The .deb package is installed for the whole computer, so the system asks before replacing it. The AppImage does not ask. |

Found a bug, or a result that differs from another program? Please [open an issue](https://github.com/sarmaadithya/tessera/issues). Leave out data that you can't share publicly.
