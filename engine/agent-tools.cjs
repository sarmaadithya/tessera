// What a connected AI agent can do in Tessera (the Model Context Protocol "tools"). Shared by the app's local
// server (electron/main.cjs) and the stdio bridge (mcp-stdio.cjs), so an agent sees the same list either way.

const exp = { type: 'string', description: 'Name of the experiment (as in list_experiments). Leave out for the one on screen.' };

const instructions = `Tessera is a desktop app for statistics and graphs of lab data, powered by R. The person using it is working in Tessera right now and sees every change you make straight away; they can undo any change with Cmd+Z (Ctrl+Z on Windows).

How Tessera is organised: a project holds experiments. Each experiment has one data table, a graph of it, and one or more analyses whose results update by themselves whenever the data or settings change. Kinds of table: column ("Groups": one column per group), grouped ("Two factors": rows x data sets, with replicates), xy ("Along an axis"), contingency ("Counts"), survival ("Time to event"), parts ("Shares of a whole"), multivar ("Many measures"), nested ("Samples per animal").

Good ways to work:
- Start with list_experiments, then get_data or get_results.
- For a change you can describe in words, use do with the same words a person would type in Tessera's command bar, e.g. "box plot", "SEM", "log scale", "one-way ANOVA with Dunnett", "palette ocean", "title Body weight".
- run_r runs R code in Tessera's R console (the person sees it there). The experiment on screen is the data frame d (and long, in long form: group, value, row); experiments[["name"]] holds every experiment. Functions there: tessera_experiments(), tessera_data(), tessera_results(), tessera_do("words"), tessera_graph(...), tessera_analyse("test", ...), tessera_new(df, "name"), tessera_set_data(df), tessera_select("name"), tessera_export("file.pdf"), tessera_undo(). Run tessera_help() for details.
- view_graph shows you the graph as an image, so you can check how it looks.
- Explain to the person what you changed and why, in plain words. Do not change or delete their data unless they asked you to.`;

const tools = [
  { name: 'list_experiments', description: 'List the experiments in the open project: name, kind of table, columns, number of rows, analyses, and which one is on screen.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_data', description: 'Get the data of an experiment as CSV (and in long form for group tables).', inputSchema: { type: 'object', properties: { experiment: exp } } },
  { name: 'get_results', description: 'Get the results of the analyses of an experiment (test, P values, comparisons, fitted values…) as JSON. Waits until analyses that are still running finish.', inputSchema: { type: 'object', properties: { experiment: exp } } },
  { name: 'view_graph', description: 'See the graph of an experiment as a PNG image, exactly as it looks in Tessera.', inputSchema: { type: 'object', properties: { experiment: exp, dpi: { type: 'number', description: 'Resolution, 72 to 300. Default 110.' } } } },
  { name: 'get_graph_settings', description: 'Get every setting of an experiment\'s graph as JSON (type, errorBar, palette, titles, axis limits, yLog, showPoints, fonts, sizes…). Use the same names with change_graph.', inputSchema: { type: 'object', properties: { experiment: exp } } },
  { name: 'do', description: 'Do something described in words, exactly as a person would type it into Tessera\'s command bar: graph changes ("bar graph", "dot plot", "SEM", "hide points", "log scale", "y from 0 to 100", "palette viridis", "title Weight") or an analysis ("unpaired t test", "one-way ANOVA", "two-way ANOVA", "Mann-Whitney", "dose-response", "linear regression", "Kaplan-Meier"). Several graph changes can go in one request, separated by commas.', inputSchema: { type: 'object', properties: { request: { type: 'string', description: 'What to do, in words' }, experiment: exp }, required: ['request'] } },
  { name: 'change_graph', description: 'Change graph settings directly, using the names from get_graph_settings, e.g. {"type": "box", "yTitle": "Weight (g)", "yMin": 0, "yLog": false, "palette": "viridis", "showPoints": true}.', inputSchema: { type: 'object', properties: { settings: { type: 'object', description: 'Settings to change', additionalProperties: true }, experiment: exp }, required: ['settings'] } },
  { name: 'set_analysis', description: 'Choose the main analysis of an experiment (or add another with add = true), then return the results. Examples: {"test": "unpaired_t"}, {"test": "welch_t"}, {"test": "paired_t"}, {"test": "mann_whitney"}, {"test": "anova1", "posthoc": "tukey"}, {"test": "anova1", "posthoc": "dunnett", "control": "Control"}, {"test": "kruskal"}, {"test": "anova2", "posthoc": "sidak"}, {"test": "one_sample", "mu": 0}, {"test": "normality"}, {"test": "xy", "analysis": "linear"}, {"test": "xy", "analysis": "nonlinear", "model": "fpl"}, {"test": "chisq"}, {"test": "fisher"}, {"test": "survival"}. Column choices ("columns", "control") can be column names.', inputSchema: { type: 'object', properties: { analysis: { type: 'object', description: 'The analysis; "test" is required', additionalProperties: true }, add: { type: 'boolean', description: 'Keep the current analysis and add this one' }, experiment: exp }, required: ['analysis'] } },
  { name: 'run_r', description: 'Run R code in Tessera\'s R console and get back what it printed (and any plot as an image). Variables stay between calls. The experiment on screen is the data frame d; long is the same in long form; experiments[["name"]] holds every experiment. tessera_*() functions change Tessera itself (run tessera_help() to see them). Changes made by tessera_*() functions happen when the code has finished.', inputSchema: { type: 'object', properties: { code: { type: 'string', description: 'R code' } }, required: ['code'] } },
  { name: 'create_experiment', description: 'Create a new experiment from columns of data and show it. Example: {"name": "Body weight", "table": "column", "columns": {"Control": [21.2, 22.8, 20.9], "KO": [25.1, 24.3, 26.0]}}. Table kinds: column (each column a group; or one text column of group names plus one column of values), grouped (first column the row names, then data sets; A_1, A_2 become replicates of A), xy (first column X), contingency (first column row names, then counts), survival (first column time, then one column per group with 1 = event, 0 = censored), parts, multivar.', inputSchema: { type: 'object', properties: { name: { type: 'string' }, table: { type: 'string', enum: ['column', 'grouped', 'xy', 'contingency', 'survival', 'parts', 'multivar'] }, columns: { type: 'object', description: 'Column name to a list of values (numbers, or text for labels); null for an empty cell', additionalProperties: { type: 'array', items: {} } } }, required: ['name', 'columns'] } },
  { name: 'set_data', description: 'Replace the data of an experiment (same format as create_experiment). Only do this if the person asked for it.', inputSchema: { type: 'object', properties: { columns: { type: 'object', additionalProperties: { type: 'array', items: {} } }, experiment: exp }, required: ['columns'] } },
  { name: 'select_experiment', description: 'Show another experiment on screen.', inputSchema: { type: 'object', properties: { experiment: exp }, required: ['experiment'] } },
  { name: 'export_graph', description: 'Save the graph of an experiment as a file. Give a full path ending in .pdf, .svg, .png or .tiff.', inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'Full path, e.g. /Users/me/Desktop/figure.pdf' }, dpi: { type: 'number', description: 'For PNG and TIFF. Default 300.' }, experiment: exp }, required: ['file'] } },
  { name: 'undo', description: 'Undo the last change in Tessera.', inputSchema: { type: 'object', properties: {} } }
];

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const serverInfo = (version) => ({ name: 'tessera', title: 'Tessera', version: version || '1' });

/** The reply to "initialize", the same from the app and from the bridge. */
function initializeResult(params, version) {
  const asked = params && params.protocolVersion;
  return { protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: serverInfo(version), instructions };
}

module.exports = { tools, instructions, initializeResult, PROTOCOLS };
