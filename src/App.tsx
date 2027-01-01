import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AnalysisRequest, GraphMark, GraphSpec, Project, Sheet, TableData, TableKind, View } from './types';
import { emptyTable, newSheet, sampleProject, sampleTable, uid } from './model/defaults';
import { cellKey, effectiveData, renameSeries, seriesNames } from './model/extract';
import { desktop, rCall, rStatus } from './engine';
import ImportDialog from './components/ImportDialog';
import { parseProject, serializeProject, copyGraph, openBytes } from './export';
import { loadUserPalettes, registerPalettes, userPalettes } from './palettes';
import { allSlots, defaultSymbol, MAIN, newSlot, patchSlot, slotSheet } from './model/slots';
import Home from './components/Home';
import ResultCards, { showAnalysis } from './components/ResultCards';
import { graphSize } from './graph/GraphSVG';
import { ContextMenuHost, openContextMenu } from './components/ContextMenu';
import { pasteAt } from './components/DataGrid';
import Tour, { markTourSeen, tourSeen } from './components/Tour';
import VideoDialog from './components/VideoDialog';
import UpdateBanner from './components/UpdateBanner';
import WhatsNew, { justUpdated } from './components/WhatsNew';
import CommandBar, { type Command } from './components/CommandBar';
import { Splitter, resizer, useStoredSize } from './components/Splitter';
import { AdjustDialog, MethodsDialog, PowerDialog } from './components/Tools';
import ConsolePanel, { type ConsoleEntry } from './components/Console';
import AgentDialog from './components/AgentDialog';
import { checkGraphPatch, controlState, findSheet, guessKind, tableFromColumns, tableKind, type ControlAction } from './model/control';
import { consoleCall, consoleRestart, type AgentState } from './engine';
import { graphFile } from './export';
import ExportMany from './components/ExportMany';
import { exportMany } from './exportMany';
import { hasData, safeForAll, type PictureFormat } from './model/exportMany';
import { addView, removeView, renameView, switchView, viewList } from './model/views';
import { calculate, excludeCells, renameColumn, setCell, type Ref } from './model/commands';
import { linedUp } from './graph/arrange';
import { figureFile } from './figureFile';
import { testTitle } from './components/ResultsView';
import { shareHTML } from './model/share';
import { tableFromLinked } from './components/ImportDialog';
import { parseIntents } from './model/intent';
import VoiceBar from './voice/VoiceBar';
import { Ground, openInto, useGlassCursor, useSpringCards } from './Look';
import { templates } from './model/templates';
import { allPalettes } from './palettes';
import { exportPDF, exportPNG, exportSheetTIFF, exportSVG } from './export';
import { journalStyle, undoJournalStyle } from './components/FormatPanel';
import { applyTableChange } from './model/tableChange';
import GraphSVG from './graph/GraphSVG';
import { useMenuClose } from './components/menuClose';
import { useEffects } from './effects';
import AskHost, { ask } from './components/Ask';
import SheetThumb, { sharedLook } from './components/SheetThumb';
import Acknowledgements from './components/Acknowledgements';
import { onStarScale, setStarScale } from './model/starScale';
import DataGrid from './components/DataGrid';
import GraphView from './components/GraphView';
import NewTableDialog, { type NewTableChoice } from './components/NewTableDialog';
import SimulateDialog from './components/SimulateDialog';
import ProcessDialog, { type ProcessKind } from './components/ProcessDialog';
import LayoutView from './components/LayoutView';
import Icon from './components/Icon';
import Guard from './components/Guard';
import { analysisArgs, analysisKey } from './model/analysisArgs';
import { partsResult } from './components/ResultsMore';
import { fileProblem, openProject, saveProject } from './export';
import { clearCopy, takeOver, writeCopy } from './recovery';
import type { FigureLayout } from './model/layout';
import { autoLetterOf, newItem, newLayout } from './model/layout';
import { CodeModeContext, useCodeModeState } from './components/CodeBox';

const GUIDE_URL = 'https://github.com/sarmaadithya/tessera/blob/main/docs/USER_GUIDE.md';

const blankProject = (): Project => ({ format: 'tessera', version: 1, sheets: sampleProject().map((x) => ({ ...x, example: true })), layouts: [] });

const usedPalettes = (p: Project) => { const used = new Set(p.sheets.map((x) => x.graph.palette)); return userPalettes().filter((q) => used.has(q.name)); };

/** Adds experiments to a project. Example experiments nobody has touched are taken out first, so imports and new
 *  experiments don't sit between Tessera's samples. */
function withSheets(p: Project, add: Sheet[]): Project {
  const drop = new Set(p.sheets.filter((x) => x.example).map((x) => x.id));
  return { ...p, sheets: [...p.sheets.filter((x) => !drop.has(x.id)), ...add],
    layouts: drop.size ? (p.layouts ?? []).map((l) => ({ ...l, items: l.items.filter((it) => !it.sheetId || !drop.has(it.sheetId)) })) : p.layouts };
}

export const kindInfo: { kind: TableKind; icon: string; title: string }[] = [
  { kind: 'xy', icon: '⟋', title: 'Along an axis' },
  { kind: 'column', icon: '▥', title: 'Groups' },
  { kind: 'grouped', icon: '▦', title: 'Two factors' },
  { kind: 'contingency', icon: '⊞', title: 'Counts' },
  { kind: 'survival', icon: '⌐', title: 'Time to event' },
  { kind: 'parts', icon: '◔', title: 'Shares of a whole' },
  { kind: 'multivar', icon: '⋰', title: 'Many measures' },
  { kind: 'nested', icon: '⁂', title: 'Samples per animal' }
];

/** The table and the graph together: as the user last chose, and otherwise beside each other in a wide window and below each other in a narrow one. */
function usualPane(): 'split' | 'stack' {
  try { const v = localStorage.getItem('tessera.pane'); if (v === 'split') return 'split'; if (v === 'stack' && localStorage.getItem('tessera.paneChosen')) return 'stack'; } catch { /* no storage */ }
  return window.innerWidth >= 1800 ? 'split' : 'stack';
}

export default function App() {
  const [project, setProject] = useState<Project>(blankProject);
  const [currentId, setCurrentId] = useState(project.sheets[0].id);
  const [, setSlotId] = useState<string>(MAIN);
  const [, setView] = useState<View>('graph');
  const [layoutId, setLayoutId] = useState<string | null>(null);
  const [fileName, setFileName] = useState('Untitled.tessera');
  const [filePath, setFilePath] = useState<string | null>(null); // where ⌘S saves to; null until the project has a file
  const [dirty, setDirty] = useState(false);
  const [rInfo, setRInfo] = useState<{ ready: boolean; error?: string; r_version?: string } | null>(null);
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [toastAct, setToastAct] = useState<{ label: string; run: () => void } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [process, setProcess] = useState<ProcessKind | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [recovery, setRecovery] = useState<{ time: string; project: Project } | null>(null);
  const [screen, setScreen] = useState<'home' | 'project'>('home');
  // the graph below the table is the default (easiest to follow); side by side is one click away and remembered
  const [pane, setPaneRaw] = useState<'split' | 'stack' | 'data' | 'graph'>(usualPane);
  const setPane = (p: 'split' | 'data' | 'graph') => setPaneRaw(p === 'split' ? usualPane() : p); // 'split' here: the table and the graph together, in the usual arrangement
  const setPaneExact = (p: 'split' | 'stack') => { try { localStorage.setItem('tessera.pane', p); localStorage.setItem('tessera.paneChosen', '1'); } catch { /* ignore */ } setPaneRaw(p); };
  const [cardOpen, setCardOpen] = useState<string | null>(null);
  const [sidebar, setSidebar] = useState(true);
  useGlassCursor();
  const sideList = useRef<HTMLDivElement>(null); useSpringCards(sideList, project.sheets.map((x) => x.id).join());
  const [voiceHere, setVoiceHere] = useState(false), [voiceOn, setVoiceOnState] = useState(() => { try { return localStorage.getItem('tessera.voice') !== '0'; } catch { return true; } });
  useEffect(() => { void (window as any).tessera?.voiceHere?.().then((x: boolean) => setVoiceHere(!!x)); }, []);
  const setVoiceOn = (v: boolean) => { setVoiceOnState(v); try { localStorage.setItem('tessera.voice', v ? '1' : '0'); } catch { /* this time only */ } };
  const [voiceSpot, setVoiceSpot] = useState<HTMLElement | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [more, setMore] = useState(false);
  useMenuClose(more, () => setMore(false));
  const effects = useEffects(), lessEffects = effects.less; const setLessEffects = (v: boolean) => { effects.set(v); notify(v ? 'All visual effects are off. Switch them on again under ⋯, Appearance.' : 'Visual effects are on'); };
  /** a project has been on screen, so Home offers the way back to it */
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (screen === 'project') setOpened(true); }, [screen]);
  const [tool, setTool] = useState<null | 'power' | 'adjust' | 'methods'>(null);
  const [ackOpen, setAckOpen] = useState(false);
  /** What's new: by itself after an update, or from the menus (then with the earlier versions) */
  const [news, setNews] = useState<{ from: string | null; all?: boolean } | null>(null);
  useEffect(() => { if (desktop()) { const n = justUpdated(); if (n) setNews(n); } }, []);
  const [tourOn, setTourOn] = useState(false);
  const [videoOpen, setVideoOpen] = useState<false | 'intro' | 'r'>(false);
  const [autoUpdates, setAutoUpdates] = useState(true);
  useEffect(() => { desktop()?.updateState?.().then((u) => setAutoUpdates(u.auto)).catch(() => {}); }, []);
  // the tour starts by itself the first time an experiment is on screen (once per computer)
  useEffect(() => {
    if (tourSeen() || tourOn) return;
    const t = setTimeout(() => { if (document.querySelector('[data-tour="table"]') || document.querySelector('[data-tour="graph"]')) setTourOn(true); }, 1500);
    return () => clearTimeout(t);
  });
  /** set when something is started from the home screen: the result becomes a new project of its own */
  const freshNext = useRef(false);
  const startFresh = async (list: Sheet[], extra: Partial<Project> = {}) => {
    if (!await mayLeave('Start a new project')) return false;
    past.current = []; future.current = []; lastRun.current = {};
    setFilePath(null);
    setProject({ format: 'tessera', version: 1, sheets: list, layouts: [], ...extra }); setFileName('Untitled.tessera'); setDirty(true);
    setLayoutId(null); setScreen('project'); setCardOpen(null);
    freshNext.current = false;
    return true;
  };
  const [notesOpen, setNotesOpen] = useState(false);
  const codeMode = useCodeModeState();
  const [theme, setTheme] = useState<'light' | 'dark' | 'auto'>(() => { try { return (localStorage.getItem('tessera.theme') as 'dark') || 'auto'; } catch { return 'auto'; } });
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      void (desktop() as any)?.windowButtons?.(dark); // Windows: the colour of the window buttons in the toolbar
    };
    apply();
    try { localStorage.setItem('tessera.theme', theme); } catch { /* ignore */ }
    (desktop() as any)?.setTheme?.(theme);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [theme]);
  const [tplOpen, setTplOpen] = useState(false);
  const [inspectorSig, setInspectorSig] = useState(0);
  const [gallerySig, setGallerySig] = useState(0);
  const [textSig, setTextSig] = useState(0);
  const [renamingTitle, setRenamingTitle] = useState(false);

  // ---- undo / redo
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const lastPush = useRef(0);
  const commit = useCallback((next: Project | ((p: Project) => Project), history = true) => {
    setProject((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      if (history) {
        const now = Date.now();
        if (now - lastPush.current > 700) { past.current.push(prev); if (past.current.length > 150) past.current.shift(); }
        lastPush.current = now;
        future.current = [];
        setDirty(true);
      }
      return value;
    });
  }, []);
  // automated tests of the whole app read the project here; nothing else uses it
  useEffect(() => { const t = (window as unknown as { __tesseraTest?: { project?: Project; id?: string } }).__tesseraTest; if (t) { t.project = project; t.id = currentId; } });
  const undo = () => { const p = past.current.pop(); if (!p) return; future.current.push(latest.current); lastPush.current = 0; setProject(p); setDirty(true); };
  const redo = () => { const p = future.current.pop(); if (!p) return; past.current.push(latest.current); lastPush.current = 0; setProject(p); setDirty(true); };

  useEffect(() => { const f = (e: Event) => notify((e as CustomEvent<string>).detail); window.addEventListener('tessera-notify', f); return () => window.removeEventListener('tessera-notify', f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toastTimer = useRef<number | undefined>(undefined);
  // longer messages stay longer, and each message has its full time
  const notify = (m: string, act?: { label: string; run: () => void }) => { setToast(m); setToastAct(act ?? null); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), act ? 7000 : Math.max(2600, m.length * 55)); };
  // what the significance symbols mean is a project setting; edits in the format panel are saved with the project (and undoable)
  setStarScale(project.starScale, false);
  const look = sharedLook();
  useEffect(() => onStarScale((s) => commit((p) => ({ ...p, starScale: s }))), [commit]);
  const sheet = project.sheets.find((s) => s.id === currentId) ?? project.sheets[0];
  const layouts = project.layouts ?? [];
  const layout = layouts.find((l) => l.id === layoutId) ?? null;

  const updateSheet = useCallback((id: string, patch: Partial<Sheet> | ((s: Sheet) => Partial<Sheet>), history = true) => {
    commit((p) => {
      const old = p.sheets.find((s) => s.id === id);
      const sheets = p.sheets.map((s) => (s.id === id ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch), ...(history && s.example ? { example: false } : {}) } : s));
      const nu = sheets.find((s) => s.id === id);
      // figure panels keep their print scale: if the graph grows or shrinks (axis length, fonts, legend…), so does its panel
      let layouts = p.layouts;
      if (old && nu && old.graph !== nu.graph && (p.layouts ?? []).some((l) => l.items.some((i) => i.sheetId === id))) {
        try {
          const a = graphSize(old).width, b = graphSize(nu).width;
          if (a > 0 && b > 0 && Math.abs(a - b) > 0.5) layouts = (p.layouts ?? []).map((l) => ({ ...l, items: l.items.map((i) => (i.type === 'graph' && i.sheetId === id ? { ...i, w: Math.round(i.w * (b / a) * 10) / 10 } : i)) }));
        } catch { /* graph could not be measured; leave panels as they are */ }
      }
      return { ...p, sheets, layouts };
    }, history);
  }, [commit]);
  const updateLayout = (l: FigureLayout, history = true) => commit((p) => ({ ...p, layouts: (p.layouts ?? []).map((x) => (x.id === l.id ? l : x)) }), history);

  // ---- a copy of unsaved work (recovery.ts), written at most every 15 s; what was left unsaved is offered on the Home screen
  const projectText = (p: Project) => JSON.stringify({ time: new Date().toISOString(), name: fileName, project: serializeProject({ ...p, palettes: usedPalettes(p) }) });
  const copyReady = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    copyReady.current = takeOver().then((raw) => {
      if (!raw) return;
      const a = JSON.parse(raw); setRecovery({ time: a.time, project: parseProject(a.project) });
    }).catch(() => {});
  }, []);
  const latest = useRef(project); latest.current = project;
  const copyTimer = useRef<number | null>(null);
  const wrote = useRef(false);
  const writeNow = useRef(() => {});
  writeNow.current = () => { copyTimer.current = null; if (dirty) { const text = projectText(latest.current); copyReady.current = copyReady.current.then(() => writeCopy('current', text)).then(() => { wrote.current = true; }).catch(() => {}); } };
  useEffect(() => {
    desktop()?.setDirty?.(dirty);
    if (!dirty) {
      if (copyTimer.current) { clearTimeout(copyTimer.current); copyTimer.current = null; }
      copyReady.current = copyReady.current.then(() => { if (wrote.current) { wrote.current = false; return clearCopy('current'); } }).catch(() => {});
      return;
    }
    // counted from the first change, so steady work is copied too
    if (!copyTimer.current) copyTimer.current = window.setTimeout(() => writeNow.current(), 15000);
  }, [project, dirty, fileName]);
  /** Before another project takes the place of this one: ask when there are unsaved changes, and keep a copy of them. */
  const mayLeave = async (what: string): Promise<boolean> => {
    if (!dirty) return true;
    const a = await ask({ title: `${what}?`, text: `“${fileName.replace(/\.tessera$/, '')}” has changes that are not saved. If you go on without saving, Tessera keeps a copy that you can open from the Home screen.`, buttons: [{ id: 'go', label: 'Continue without saving' }, { id: 'save', label: 'Save first' }] });
    if (a === null) return false;
    if (a === 'save') return doSave();
    const p = latest.current, text = projectText(p);
    setRecovery({ time: new Date().toISOString(), project: p });
    copyReady.current = copyReady.current.then(() => writeCopy('previous', text)).catch(() => {});
    return true;
  };

  useEffect(() => { loadUserPalettes(); setProject((p) => ({ ...p })); }, []);

  // ---- R engine status and optional palettes
  useEffect(() => {
    rStatus().then(async (st) => {
      setRInfo(st);
      if (st.ready) {
        try {
          const pal = await rCall<{ available: boolean; palettes?: Record<string, string[]> }>('palettes');
          if (pal.available && pal.palettes) {
            registerPalettes(Object.entries(pal.palettes).map(([name, colors]) => ({ name: `ggprism_${name}`, label: `ggprism ${name.replace(/_/g, ' ')}`, colors, source: 'ggprism' })));
            setProject((p) => ({ ...p }));
          }
        } catch { /* optional */ }
      }
    });
  }, []);

  // ---- run analyses automatically whenever their data or settings change. A table can have several analyses
  // (slots); each runs on its own and its result is stored with it.
  const lastRun = useRef<Record<string, string>>({});
  // the latest result of each analysis: undo can bring back a moment before it was ready
  const done = useRef<Record<string, { key: string; result: Sheet['result']; resultError: string | null }>>({});
  const timers = useRef<Record<string, number>>({});
  const runSlot = useCallback(async (s: Sheet, id: string) => {
    const view = slotSheet(s, id);
    if (!view.analysis) return;
    const k = `${s.id}:${id}`;
    const key = analysisKey(view);
    lastRun.current[k] = key;
    const job = analysisArgs(view);
    const store = (patch: { result: Sheet['result']; resultError: string | null }) => { done.current[k] = { key, ...patch }; updateSheet(s.id, (cur) => patchSlot(cur, id, patch), false); };
    if (!job) { store({ result: partsResult(view), resultError: null }); return; }
    setRunning((r) => ({ ...r, [k]: true }));
    try {
      const result = await rCall(job.cmd, job.args);
      if (lastRun.current[k] === key) store({ result, resultError: null });
    } catch (e) {
      if (lastRun.current[k] === key) store({ result: null, resultError: (e as Error).message });
    } finally {
      setRunning((r) => ({ ...r, [k]: false }));
    }
  }, [updateSheet]);

  useEffect(() => {
    for (const s of project.sheets) {
      for (const sl of allSlots(s)) {
        const k = `${s.id}:${sl.id}`;
        const view = slotSheet(s, sl.id);
        if (!view.analysis) { if (lastRun.current[k]) delete lastRun.current[k]; continue; }
        const key = analysisKey(view);
        if (lastRun.current[k] === key) {
          const d = done.current[k];
          if (d?.key === key && (view.result !== d.result || (view.resultError ?? null) !== d.resultError)) updateSheet(s.id, (cur) => patchSlot(cur, sl.id, { result: d.result, resultError: d.resultError }), false);
          continue;
        }
        if (!rInfo?.ready && s.data.kind !== 'parts') continue;
        lastRun.current[k] = key;
        clearTimeout(timers.current[k]);
        timers.current[k] = window.setTimeout(() => runSlot(s, sl.id), 300);
      }
    }
  }, [project.sheets, rInfo, runSlot, updateSheet]);

  // ---- actions
  const go = (id: string, v: View, slot: string = MAIN) => {
    setCurrentId(id); setView(v); setLayoutId(null); setSlotId(slot); setScreen('project');
    if (v === 'results' && slot !== MAIN) setCardOpen(slot);
  };
  const addSheet = async (c: NewTableChoice) => {
    const data: TableData = c.sample ? sampleTable(c.kind) : emptyTable(c.kind, { reps: c.reps });
    const title = kindInfo.find((k) => k.kind === c.kind)!.title;
    const s = newSheet(c.sample ? `${title} sample` : `${title} data ${project.sheets.length + 1}`, data, c.sample || ['survival', 'contingency', 'parts', 'multivar'].includes(c.kind) ? undefined : 'Y axis title');
    if (c.kind === 'xy' && c.sample) { s.graph.xLog = true; s.graph.xTitle = 'Agonist (M)'; s.analysis = { test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true }; }
    if (c.kind === 'multivar' && c.sample) { s.analysis = { test: 'multivar', analysis: 'correlation_matrix' }; }
    if (c.kind === 'column' && c.repeated) { s.graph.type = 'paired'; s.repeated = true; } // no test runs: the right one is suggested
    if (c.kind === 'grouped' && c.repeated) s.repeated = true;
    if (c.kind === 'column' && c.summary && s.data.kind === 'column') {
      const d = s.data;
      const k = d.groups.length;
      s.data = c.sample
        ? { ...d, values: d.values.map((v) => [v.filter((x) => x !== null).reduce((a, b) => a + (b as number), 0) / Math.max(1, v.filter((x) => x !== null).length)]), summary: { error: c.summary, err: d.values.map((v) => { const xs = v.filter((x) => x !== null) as number[]; const m = xs.reduce((a, b) => a + b, 0) / xs.length; const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); return Number((c.summary === 'sd' ? sd : sd / Math.sqrt(xs.length)).toFixed(3)); }), n: d.values.map((v) => v.filter((x) => x !== null).length) } }
        : { ...d, values: d.groups.map(() => [null]), summary: { error: c.summary, err: Array(k).fill(null), n: Array(k).fill(null) } };
      s.graph.type = 'bar'; s.graph.errorBar = c.summary;
    }
    if (freshNext.current) { if (!await startFresh([s])) return; setCurrentId(s.id); setView('data'); setPane('split'); setNewOpen(false); setTplOpen(false); return; }
    commit((p) => withSheets(p, [s]));
    go(s.id, 'data');
    setPane('split');
    setNewOpen(false); setTplOpen(false);
  };
  const addDerived = (name: string, data: TableData, sheet: Sheet = project.sheets.find((s) => s.id === currentId) ?? project.sheets[0]) => {
    const s = newSheet(name, data, sheet.graph.yTitle);
    // the same look, without what belongs to the old numbers: axis ranges, dragged brackets, single points and bars, own R picture
    if (data.kind === sheet.data.kind) s.graph = { ...sheet.graph, yMin: null, yMax: null, yTick: null, yBreak: null, xMin: null, xMax: null, xTick: null, y2Min: null, y2Max: null, histBin: null, histStart: null,
      rPlot: undefined, pointOverrides: undefined, barOverrides: undefined, sigShift: undefined, sigSide: undefined, sigHide: undefined, notes: undefined, gapsAfter: undefined };
    commit((p) => ({ ...p, sheets: [...p.sheets, s] }));
    go(s.id, 'data');
    notify(`Created “${name}”`);
  };
  // reorder experiments in the sidebar by dragging
  const dragSheet = useRef<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const moveSheet = (from: string, to: string, after: boolean) => commit((p) => {
    const list = [...p.sheets]; const i = list.findIndex((x) => x.id === from); if (i < 0) return p;
    const [m] = list.splice(i, 1); let j = list.findIndex((x) => x.id === to); if (j < 0) return p; if (after) j++;
    list.splice(j, 0, m); return { ...p, sheets: list };
  });
  const addSimulated = (name: string, data: TableData) => {
    const s = newSheet(name, data);
    commit((p) => ({ ...p, sheets: [...p.sheets, s] }));
    go(s.id, 'data');
    notify(`Created “${name}”`);
  };
  const duplicateSheet = (s: Sheet, name = `${s.name} (copy)`) => {
    const copy: Sheet = JSON.parse(JSON.stringify(s));
    copy.id = uid();
    copy.name = name;
    commit((p) => ({ ...p, sheets: [...p.sheets, copy] }));
    setCurrentId(copy.id);
  };
  /** Add another analysis of the current table (e.g. a one-sample test next to a comparison between groups). */
  const addSlot = (a: AnalysisRequest, quiet = false) => {
    if (pane === 'data') setPane('split');
    setScreen('project'); setLayoutId(null);
    if (!sheet.analysis) { updateSheet(sheet.id, { analysis: a }); if (!quiet) setCardOpen(null); return; }
    const sl = newSlot(a);
    updateSheet(sheet.id, (s) => ({ extra: [...(s.extra ?? []), sl] }));
  };
  /** The experiment for which the list of tests is open. Tessera never picks one: nothing runs until the user presses Run. */
  const [choosing, setChoosing] = useState<string | null>(null);
  const chooseTest = () => { if (pane === 'data') setPane('split'); setScreen('project'); setLayoutId(null); setChoosing(sheet.id); };
  const changeSlot = (slot: string, analysis: AnalysisRequest | null) => {
    if (!analysis) {
      lastPush.current = 0; // a step of its own in the undo history
      const { id, analysis: a, result, resultError, mark, extra, cardOrder } = sheet;
      notify('Analysis removed.', { label: 'Undo', run: () => updateSheet(id, { analysis: a, result, resultError, mark, extra, cardOrder }) });
    }
    if (slot === MAIN && !analysis && sheet.extra?.length) {
      const [first, ...rest] = sheet.extra; // removing the main analysis: the next one takes its place
      updateSheet(sheet.id, { analysis: first.analysis, result: first.result, resultError: first.resultError, mark: first.mark, extra: rest,
        cardOrder: sheet.cardOrder?.filter((x) => x !== MAIN).map((x) => (x === first.id ? MAIN : x)) });
    } else if (slot === MAIN) updateSheet(sheet.id, (s) => {
      if (!analysis) return { analysis: null, result: null, resultError: null };
      // # for tests against a value, * between groups: follow the new test unless the user picked another symbol
      const sym = s.mark?.symbol;
      return { analysis, mark: s.mark && sym === defaultSymbol(s.analysis) ? { ...s.mark, symbol: defaultSymbol(analysis) } : s.mark };
    });
    else updateSheet(sheet.id, (s) => {
      const e = s.extra?.find((x) => x.id === slot);
      const mark = e && e.mark.symbol === defaultSymbol(e.analysis) && analysis ? { ...e.mark, symbol: defaultSymbol(analysis) } : e?.mark;
      return patchSlot(s, slot, mark ? { analysis, mark } : { analysis });
    });
    if (!analysis) setCardOpen(null);
  };
  const markSlot = (slot: string, m: Partial<GraphMark>) => {
    if (slot === MAIN) updateSheet(sheet.id, (s) => ({ graph: m.show !== undefined ? { ...s.graph, showSig: m.show } : s.graph, mark: { show: m.show ?? s.graph.showSig, symbol: m.symbol ?? s.mark?.symbol ?? defaultSymbol(s.analysis) } }));
    else updateSheet(sheet.id, (s) => { const e = s.extra?.find((x) => x.id === slot); return e ? patchSlot(s, slot, { mark: { ...e.mark, ...m } }) : {}; });
  };
  const [dropFig, setDropFig] = useState<string | null>(null);
  // several experiments picked in the sidebar (⌘-click adds one, ⇧-click adds a range)
  const [picked, setPicked] = useState<string[]>([]);
  const [exportIds, setExportIds] = useState<string[] | null>(null); // the window that exports several experiments
  const openExport = (ids?: string[]) => { setScreen('project'); setExportIds(ids ?? latest.current.sheets.map((x) => x.id)); };
  const anchor = useRef<string | null>(null);
  const pickSheet = (e: React.MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      const base = picked.length ? picked : currentId ? [currentId] : [];
      setPicked(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
      anchor.current = id;
      return true;
    }
    if (e.shiftKey) {
      e.preventDefault();
      const ids = project.sheets.map((x) => x.id);
      const a = ids.indexOf(anchor.current ?? currentId ?? id), b = ids.indexOf(id);
      setPicked(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      return true;
    }
    setPicked([]); anchor.current = id;
    return false;
  };
  const deleteSheets = async (ids: string[]) => {
    if (!ids.length) return;
    const names = latest.current.sheets.filter((x) => ids.includes(x.id)).map((x) => `“${x.name}”`);
    if (!await ask(ids.length === 1 ? { title: `Delete ${names[0]}?`, buttons: [{ id: 'yes', label: 'Delete', danger: true }] } : { title: `Delete these ${ids.length} experiments?`, text: names.join(', '), buttons: [{ id: 'yes', label: 'Delete', danger: true }] })) return;
    const project = latest.current;
    const left = project.sheets.filter((x) => !ids.includes(x.id));
    const keep = left.length ? left : [newSheet('Data 1', emptyTable('column', {}), 'Y axis title')];
    commit((p) => ({ ...p, sheets: keep, layouts: (p.layouts ?? []).map((l) => ({ ...l, items: l.items.filter((it) => !it.sheetId || !ids.includes(it.sheetId)) })) }));
    if (!keep.some((x) => x.id === currentId)) setCurrentId(keep[0].id);
    setPicked([]);
    notify(ids.length === 1 ? 'Deleted — ⌘Z brings it back' : `Deleted ${ids.length} experiments — ⌘Z brings them back`);
  };
  // resizable areas
  const [sideW, setSideW, resetSideW] = useStoredSize('tessera.sidebarW', 250, 150, 520);
  const [dataWSet, setDataW, resetDataW] = useStoredSize('tessera.dataW', 420, 220, 1400);
  const dataW = dataWSet === 420 && window.innerWidth >= 1800 ? 520 : dataWSet; // 420 is the usual width
  const roomForData = () => (document.querySelector('.exp-body')?.clientWidth ?? 1400) - 360; // the graph always keeps a place beside the table
  const [dataHSet, setDataH, resetDataH] = useStoredSize('tessera.dataH', 300, 140, 1200);
  const [graphHSet, setGraphH, resetGraphH] = useStoredSize('tessera.graphH', 560, 220, 1600);
  // until the user drags the dividers, the table and the graph share the height of a large window (300 and 560 are the usual sizes)
  const [winH, setWinH] = useState(() => window.innerHeight);
  useEffect(() => { const f = () => setWinH(window.innerHeight); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const large = winH >= 880;
  const dataH = dataHSet === 300 && large ? Math.round(winH * 0.24) : dataHSet;
  const graphH = graphHSet === 560 && large ? Math.max(560, Math.min(1100, Math.round(pane === 'stack' ? winH - dataH - 162 : winH * 0.7))) : graphHSet;
  const addSheetToFigure = (which: string | string[], layoutId?: string, open = true) => {
    const list = ([] as string[]).concat(which).map((id) => project.sheets.find((x) => x.id === id)).filter((x): x is Sheet => !!x);
    if (!list.length) return;
    const target = (layoutId ? layouts.find((l) => l.id === layoutId) : layouts[layouts.length - 1]) ?? newLayout(`Figure ${layouts.length + 1}`);
    const items = [...target.items];
    for (const sh of list) {
      const n = items.filter((i) => i.type === 'graph').length;
      items.push(newItem('graph', 6 + (n % 2) * 86, 6 + Math.floor(n / 2) * 70, { sheetId: sh.id, w: 80 }));
    }
    const next = { ...target, items };
    commit((p) => ({ ...p, layouts: (p.layouts ?? []).some((l) => l.id === next.id) ? (p.layouts ?? []).map((l) => (l.id === next.id ? next : l)) : [...(p.layouts ?? []), next] }));
    if (open) { setLayoutId(next.id); setView('layout'); setScreen('project'); }
    notify(list.length === 1 ? `Added “${list[0].name}” to ${next.name}` : `Added ${list.length} graphs to ${next.name}`);
  };
  // with figures already there, ask which one (or a new one) instead of guessing
  const addToFigure = (e?: React.MouseEvent) => {
    if (!layouts.length) { addSheetToFigure(sheet.id); return; }
    const r = (e?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect();
    const x = r ? r.left : window.innerWidth / 2 - 120, y = r ? r.bottom + 4 : 120;
    const graphs = (l: (typeof layouts)[number]) => l.items.filter((i) => i.type === 'graph').length;
    openContextMenu(x, y, [
      { heading: `Add “${sheet.name}” to…` },
      ...layouts.map((l) => ({ label: `${l.name} (${graphs(l)} panel${graphs(l) === 1 ? '' : 's'})${l.items.some((i) => i.sheetId === sheet.id) ? '  (has this graph)' : ''}`, onClick: () => addSheetToFigure(sheet.id, l.id) })),
      'sep',
      { label: 'New figure', onClick: () => { const l = newLayout(`Figure ${layouts.length + 1}`); const it = newItem('graph', 6, 6, { sheetId: sheet.id, w: 80 }); const next = { ...l, items: [it] }; commit((p) => ({ ...p, layouts: [...(p.layouts ?? []), next] })); setLayoutId(next.id); setView('layout'); setScreen('project'); notify(`Added “${sheet.name}” to ${next.name}`); } }
    ]);
  };
  const startTemplate = async (s: Sheet, fresh: boolean, from: Element | null = null) => {
    if (fresh) {
      if (!await mayLeave('Start a new project')) return;
      past.current = []; future.current = []; lastRun.current = {};
    }
    // the card grows into its experiment
    openInto(from, () => {
      if (fresh) { setProject({ format: 'tessera', version: 1, sheets: [s], layouts: [] }); setFilePath(null); setFileName('Untitled.tessera'); setDirty(false); }
      else commit((p) => withSheets(p, [s]));
      setCurrentId(s.id); setLayoutId(null); setScreen('project'); setPane('split'); setCardOpen(null); setTplOpen(false);
    });
  };
  const goHome = () => openInto(null, () => setScreen('home'), true);
  const openRecent = async (path: string) => {
    try {
      const f = await desktop()?.recentOpen?.(path);
      if (!f) { notify('That file is no longer there'); await desktop()?.recentRemove?.(path); return; }
      const r = openBytes(f.name, Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)));
      if (await mayLeave(`Open “${r.name}”`)) loadProject(r.project, r.name, f.path);
    } catch (e) { notify((e as Error).message); }
  };
  // a file dropped on the window: a table goes to Import (as a new experiment, or a new project from the home screen), a project opens
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const openDropped = async (f: File, fresh = false) => {
    if (/\.(csv|tsv|txt|xlsx|xls|ods)$/i.test(f.name)) { freshNext.current = fresh; setDroppedFile(f); setImportOpen(true); return; }
    try { const r = openBytes(f.name, new Uint8Array(await f.arrayBuffer())); if (await mayLeave(`Open “${r.name}”`)) loadProject(r.project, r.name); }
    catch (e) { notify((e as Error).message); }
  };
  const dropRef = useRef(openDropped); dropRef.current = openDropped;
  useEffect(() => {
    const files = (e: DragEvent) => !e.defaultPrevented && !!e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (files(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = document.querySelector('.modal-bg') ? 'none' : 'copy'; } };
    const drop = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); const f = e.dataTransfer!.files[0]; if (f && !document.querySelector('.modal-bg')) void dropRef.current(f); };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
  const addLayout = () => {
    const l = newLayout(`Figure ${layouts.length + 1}`);
    commit((p) => ({ ...p, layouts: [...(p.layouts ?? []), l] }));
    setLayoutId(l.id); setView('layout');
  };
  const deleteLayout = (id: string) => { commit((p) => ({ ...p, layouts: (p.layouts ?? []).filter((l) => l.id !== id) })); if (layoutId === id) { setLayoutId(null); setView('graph'); } };
  const renameGroup = (index: number, name: string) => updateSheet(sheet.id, (s) => applyTableChange(s, renameSeries(s.data, index, name)));
  const doSave = async (as = false): Promise<boolean> => {
    try {
    const r = await saveProject({ ...project, palettes: usedPalettes(project) }, fileName, as ? null : filePath, async () => {
      const a = await ask({ title: 'This file was changed somewhere else', text: `“${fileName.replace(/\.tessera$/, '')}” is no longer the version you opened: another computer or program saved it in the meantime. Saving over it would remove those changes.`, buttons: [{ id: 'over', label: 'Save over it', danger: true }, { id: 'copy', label: 'Save as a copy…' }] });
      return a === 'over' || a === 'copy' ? a : null;
    });
    if (!r) return false;
    setFileName(r.split(/[\\/]/).pop()!); if (/[\\/]/.test(r)) setFilePath(r);
    if (latest.current === project) setDirty(false); // changes made while the save dialog was open are still unsaved
    notify('Project saved'); return true;
    } catch (e) { notify(`Could not save: ${fileProblem(e)}.`); return false; }
  };
  const doOpen = async () => {
    try {
      const r = await openProject();
      if (!r) return;
      if (await mayLeave(`Open “${r.name}”`)) loadProject(r.project, r.name, r.path);
    } catch (e) { notify((e as Error).message); }
  };

  const doShare = () => {
    try {
      const html = shareHTML(project, fileName.replace(/\.[^.]+$/, '') || 'Tessera project');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      a.download = `${(fileName.replace(/\.[^.]+$/, '') || 'tessera-project')}.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      notify('Saved a read-only HTML copy — anyone can open it in a web browser');
    } catch (e) { notify(String(e)); }
  };

  // live links: watch the files of linked tables and re-read them when they change
  const linkedPaths = project.sheets.map((s) => s.link?.path).filter(Boolean).join('|');
  useEffect(() => {
    const d = desktop() as any;
    if (!d?.linkWatch) return;
    project.sheets.forEach((s) => {
      if (!s.link) return;
      d.linkWatch(s.link.path);
      // catch up with changes made while the project was closed
      d.linkRead(s.link.path).then((f: any) => { if (f?.base64 && f.mtime !== s.link!.mtime) applyLinked(s.link!.path, f.base64, f.mtime, true); });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedPaths]);
  const applyLinked = (path: string, base64: string, mtime: number, quiet = false) => {
    let n = 0;
    commit((p) => ({ ...p, sheets: p.sheets.map((s) => {
      if (s.link?.path !== path) return s;
      try { n++; return { ...s, data: tableFromLinked(base64, s.link), link: { ...s.link, mtime } }; } catch { return s; }
    }) }));
    if (n && !quiet) notify(`Updated from ${path.split(/[\\/]/).pop()}`);
  };
  const applyLinkedRef = useRef(applyLinked); applyLinkedRef.current = applyLinked;
  useEffect(() => { (desktop() as any)?.onLinkChanged?.((x: any) => applyLinkedRef.current(x.path, x.base64, x.mtime)); }, []);

  const openRef = useRef((_p: Project, _n: string, _f?: string) => {});
  openRef.current = async (p, n, f) => { if (await mayLeave(`Open “${n}”`)) loadProject(p, n, f); };
  const loadProject = (p: Project, name: string, path?: string) => {
    if ((p.version as number) > 1) notify('This project was made with a newer version of Tessera. Update Tessera before you save it, or save it as a copy.');
    setFilePath(path && /\.tessera$/i.test(path) ? path : null);
    past.current = []; future.current = []; lastRun.current = {};
    loadUserPalettes(p.palettes ?? []);
    setSlotId(MAIN);
    setProject({ ...p, layouts: p.layouts ?? [] }); setCurrentId(p.sheets[0].id); setFileName(name); setDirty(false); setView('graph'); setLayoutId(null); setScreen('project'); setCardOpen(null);
  };
  const menuRef = useRef<(a: string) => void>(() => {});
  menuRef.current = (a: string) => {
    setMore(false);
    const inField = ['INPUT', 'TEXTAREA'].includes((document.activeElement as HTMLElement)?.tagName);
    switch (a) {
      case 'new': setTplOpen(true); break;
      case 'simulate': setSimOpen(true); break;
      case 'home': goHome(); break;
      case 'command': setCmdOpen(true); break;
      case 'sidebar': setSidebar((v) => !v); break;
      case 'view-split': setPaneExact('split'); setLayoutId(null); break;
      case 'view-stack': setPaneExact('stack'); setLayoutId(null); break;
      case 'paste-transposed': pasteAt(null, true).then((ok) => { if (!ok) { if (inField) document.execCommand('paste'); else notify('Click the cell where the pasted block should start, then choose Paste Transposed (⇧⌘V)'); } }); break;
      case 'tour': setTourOn(true); break;
      case 'effects': setLessEffects(!lessEffects); break;
      case 'video': setVideoOpen('intro'); break;
      case 'video-r': setVideoOpen('r'); break;
      case 'open': doOpen(); break;
      case 'save': doSave(); break;
      case 'save-as': doSave(true); break;
      case 'save-and-close': doSave().then((ok) => { if (ok) desktop()?.closeWindow?.(); }); break;
      case 'import': setImportOpen(true); break;
      case 'copy-graph': copyGraph(sheet).then(() => notify('Graph copied — paste it into PowerPoint, Keynote or Word')).catch((e) => notify(String(e))); break;
      case 'undo': if (inField) document.execCommand('undo'); else undo(); break;
      case 'redo': if (inField) document.execCommand('redo'); else redo(); break;
      case 'analyze': setLayoutId(null); setScreen('project'); if (pane === 'data') setPane('split'); setTimeout(showAnalysis, 60); break;
      case 'transform': case 'normalize': case 'outliers': case 'baseline': case 'curve': case 'transpose': setProcess(a); break;
      case 'layout': addLayout(); break;
      case 'power': setTool('power'); break;
      case 'adjust': setTool('adjust'); break;
      case 'methods': setTool('methods'); break;
      case 'acknowledgements': setAckOpen(true); break;
      case 'whats-new': setNews({ from: null, all: true }); break;
      case 'rconsole': setConsoleOpen((v) => !v); break;
      case 'agent': setAgentOpen(true); break;
      case 'export-many': openExport(picked.length > 1 ? picked : undefined); break;
      case 'share': doShare(); break;
      case 'theme-light': setTheme('light'); break;
      case 'theme-dark': setTheme('dark'); break;
      case 'theme-auto': setTheme('auto'); break;
      case 'notes': setNotesOpen((v) => !v); break;
      case 'view-data': setPane('data'); setLayoutId(null); break;
      case 'view-results': case 'view-graph': setPane('graph'); setLayoutId(null); break;
    }
  };
  useEffect(() => {
    const d = desktop();
    d?.onMenu?.((a) => menuRef.current(a));
    d?.onOpenContent?.((f: { path?: string; name: string; content?: string; base64?: string }) => {
      try {
        const bytes = f.base64 ? Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)) : new TextEncoder().encode(f.content ?? '');
        const r = openBytes(f.name, bytes);
        openRef.current(r.project, r.name, f.path);
      } catch (e) { notify((e as Error).message); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // “select all” outside a text field would mark every word in the window
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && !e.defaultPrevented && !(e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable], .con-out, pre')) { e.preventDefault(); return; }
      if (desktop()?.onMenu) return; // the native menu handles shortcuts in the desktop app
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName);
      if (e.key.toLowerCase() === 's') { e.preventDefault(); doSave(e.shiftKey); }
      else if (e.key.toLowerCase() === 'o') { e.preventDefault(); doOpen(); }
      else if (e.key.toLowerCase() === 'n') { e.preventDefault(); setTplOpen(true); }
      else if (e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdOpen(true); }
      else if (e.key.toLowerCase() === 'z' && !inField) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (e.key === '1') { e.preventDefault(); setPaneExact('split'); setLayoutId(null); }
      else if (e.key === '4') { e.preventDefault(); setPaneExact('stack'); setLayoutId(null); }
      else if (e.key === '2') { e.preventDefault(); setPane('data'); setLayoutId(null); }
      else if (e.key === '3') { e.preventDefault(); setPane('graph'); setLayoutId(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Escape closes the dialog on top, as a click beside it does
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const all = document.querySelectorAll('.modal-bg');
      all[all.length - 1]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    };
    // Tab goes round inside the dialog on top, not to the page behind it
    const tab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const all = document.querySelectorAll<HTMLElement>('.modal-bg'), top = all[all.length - 1]; if (!top) return;
      const its = [...top.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')].filter((n) => !(n as HTMLButtonElement).disabled && n.tabIndex >= 0 && n.getClientRects().length);
      if (!its.length) { e.preventDefault(); return; }
      const at = document.activeElement as HTMLElement, first = its[0], last = its[its.length - 1];
      if (!top.contains(at)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey ? at === first : at === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    // a click beside a window in which something was typed doesn't throw that away: the window stays, and shows that it does (Escape and Cancel close it)
    const typed = (e: Event) => { const m = (e.target as HTMLElement).closest?.('.modal-bg') as HTMLElement | null; if (m && e.isTrusted) m.dataset.typed = '1'; };
    const beside = (e: MouseEvent) => {
      const m = e.target as HTMLElement; if (!e.isTrusted || !m.classList?.contains('modal-bg') || !m.dataset.typed) return;
      e.stopPropagation(); e.preventDefault(); m.classList.remove('stay'); void m.offsetWidth; m.classList.add('stay');
    };
    window.addEventListener('input', typed, true); window.addEventListener('mousedown', beside, true);
    window.addEventListener('keydown', f); window.addEventListener('keydown', tab, true);
    return () => { window.removeEventListener('input', typed, true); window.removeEventListener('mousedown', beside, true); window.removeEventListener('keydown', f); window.removeEventListener('keydown', tab, true); };
  }, []);

  const icon = (s: Sheet) => kindInfo.find((k) => k.kind === s.data.kind)?.icon ?? '▥';
  const isMac = desktop()?.platform === 'darwin', isWin = desktop()?.platform === 'win32';
  useEffect(() => {
    if (desktop()?.platform !== 'win32') return;
    let alone = false; // Alt pressed and let go, with nothing else in between: opens the menus, as in other Windows programs
    const down = (e: KeyboardEvent) => { alone = e.key === 'Alt' && !e.ctrlKey && !e.shiftKey && !e.metaKey && !e.repeat; if (alone) e.preventDefault(); };
    const up = (e: KeyboardEvent) => { if (e.key === 'Alt' && alone) { alone = false; e.preventDefault(); document.querySelector<HTMLElement>('.tb-menu')?.click(); } };
    const off = () => { alone = false; };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('mousedown', off, true); window.addEventListener('blur', off);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('mousedown', off, true); window.removeEventListener('blur', off); };
  }, []);
  // Windows: the toolbar is the title bar, and the menus open from this button or with Alt
  const menuButton = isWin && <button className="tb-icon tb-menu" aria-label="Menu" title="Menu (Alt)" onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); void (desktop() as any)?.windowMenu?.({ x: b.left, y: b.bottom + 4 }); }}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" /></svg></button>;
  const nAnalyses = (s: Sheet) => allSlots(s).filter((l) => l.analysis).length;
  const anyRunning = Object.values(running).some(Boolean);

  // ---- command bar: fixed commands plus requests typed in words (model/intent.ts)
  const applyGraph = (patch: Partial<GraphSpec>, label: string) => { updateSheet(sheet.id, (s) => ({ graph: { ...s.graph, ...patch } })); setLayoutId(null); setScreen('project'); if (pane === 'data') setPane('split'); notify(label); };
  const exportGraph = (fmt: 'pdf' | 'svg' | 'png' | 'tiff') => {
    const f = fmt === 'pdf' ? exportPDF(sheet) : fmt === 'svg' ? exportSVG(sheet) : fmt === 'png' ? exportPNG(sheet, 300) : exportSheetTIFF(sheet, 300);
    f.then((r) => r && notify(`${fmt.toUpperCase()} saved`)).catch((e) => notify(`Export failed: ${fileProblem(e)}.`));
  };
  const commands: Command[] = [
    { id: 'home', group: 'Go to', title: 'Home', keywords: 'start recent templates', run: goHome },
    ...project.sheets.map((s) => ({ id: `go-${s.id}`, group: 'Go to', title: s.name, hint: 'experiment', keywords: 'open experiment table', run: () => go(s.id, 'graph') })),
    ...layouts.map((l) => ({ id: `fig-${l.id}`, group: 'Go to', title: l.name, hint: 'figure', keywords: 'figure layout', run: () => { setLayoutId(l.id); setView('layout'); setScreen('project'); } })),
    { id: 'to-analysis', group: 'Analyze', title: 'Show the analysis', keywords: 'results scroll down statistics analyze', run: () => { if (pane === 'data') setPane('split'); setTimeout(showAnalysis, 60); } },
    { id: 'add-analysis', group: 'Analyze', title: 'Add an analysis of this table…', keywords: 'test statistics compare new', run: chooseTest },
    { id: 'transform', group: 'Analyze', title: 'Transform values…', keywords: 'log normalize process', run: () => setProcess('transform') },
    { id: 'normalize', group: 'Analyze', title: 'Normalize / fraction of total…', keywords: 'percent', run: () => setProcess('normalize') },
    { id: 'simulate', group: 'Analyze', title: 'Simulate data / Monte Carlo power…', keywords: 'simulate random fake monte carlo power sample size', run: () => setSimOpen(true) },
    { id: 'baseline', group: 'Analyze', title: 'Remove baseline…', keywords: 'subtract control background baseline ratio', run: () => setProcess('baseline') },
    { id: 'curveop', group: 'Analyze', title: 'Smooth, differentiate or integrate a curve…', keywords: 'smooth moving average derivative slope integral cumulative area', run: () => setProcess('curve') },
    { id: 'transpose', group: 'Analyze', title: 'Transpose (swap rows and columns)…', keywords: 'swap rows columns flip', run: () => setProcess('transpose') },
    { id: 'outliers', group: 'Analyze', title: 'Identify outliers…', keywords: 'remove find grubbs rout exclude', run: () => setProcess('outliers') },
    { id: 'power', group: 'Analyze', title: 'Power and sample size…', keywords: 'how many animals n sample size power calculation', run: () => setTool('power') },
    { id: 'adjust', group: 'Analyze', title: 'Correct P values across analyses…', keywords: 'holm bonferroni benjamini fdr multiple family', run: () => setTool('adjust') },
    { id: 'effects-off', group: 'View', title: 'Switch off all visual effects (faster)', keywords: 'blur glass slow speed fast remote performance graphics animation fewer', run: () => setLessEffects(true) }, { id: 'effects-on', group: 'View', title: 'Switch on visual effects', keywords: 'blur glass animation show all', run: () => setLessEffects(false) },
    { id: 'whats-new', group: 'Help', title: 'What’s new in Tessera', keywords: 'release notes changes changelog version update history', run: () => setNews({ from: null, all: true }) },
    { id: 'acknowledgements', group: 'Help', title: 'Acknowledgements', keywords: 'credits licences open source packages thanks about', run: () => setAckOpen(true) },
    { id: 'methods', group: 'Analyze', title: 'Write the methods paragraph', keywords: 'statistics section manuscript text', run: () => setTool('methods') },
    { id: 'rconsole', group: 'Analyze', title: 'R console: run my own R code', keywords: 'script code r lme4 custom console terminal repl', run: () => setConsoleOpen(true) },
    { id: 'agent', group: 'Analyze', title: 'Connect an AI agent…', keywords: 'ai agent claude mcp assistant chatgpt openai codex cursor connect llm', run: () => setAgentOpen(true) },
    { id: 'notes', group: 'Go to', title: 'Notes for this experiment', keywords: 'lab notebook comments protocol', run: () => setNotesOpen(true) },
    { id: 'share', group: 'File', title: 'Share as a read-only web page (HTML)…', keywords: 'send collaborator export html', run: () => doShare() },
    { id: 'dark', group: 'View', title: theme === 'dark' ? 'Light appearance' : 'Dark appearance', keywords: 'dark mode theme night', run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
    { id: 'rerun', group: 'Analyze', title: 'Run the analyses again', keywords: 'refresh rerun', run: () => { lastRun.current = {}; setProject((p) => ({ ...p })); } },
    { id: 'gallery', group: 'Graph', title: 'Change graph type…', keywords: 'bar dot box violin gallery', run: () => { setScreen('project'); setLayoutId(null); if (pane === 'data') setPane('split'); setGallerySig((x) => x + 1); } },
    { id: 'format', group: 'Graph', title: 'Format graph…', keywords: 'colours axes fonts inspector', run: () => { setScreen('project'); setLayoutId(null); if (pane === 'data') setPane('split'); setInspectorSig((x) => x + 1); } },
    sheet.graph.beforeJournal
      ? { id: 'journal', group: 'Graph', title: 'Switch off journal style', keywords: 'publication undo revert', run: () => applyGraph(undoJournalStyle(sheet.graph), 'Journal style switched off') }
      : { id: 'journal', group: 'Graph', title: 'Journal style', keywords: 'publication sem black points paper', run: () => applyGraph(journalStyle(sheet.graph), 'Journal style applied') },
    { id: 'text', group: 'Graph', title: 'Add text to the graph', keywords: 'label annotation note write', run: () => { setScreen('project'); setLayoutId(null); if (pane === 'data') setPane('split'); setTextSig((x) => x + 1); } },
    ...allPalettes().map((p) => ({ id: `pal-${p.name}`, group: 'Colours', title: `Colours: ${p.label}`, keywords: 'palette color colour', run: () => applyGraph({ palette: p.name, colorOverrides: {} }, `Colours: ${p.label}`) })),
    { id: 'exp-pdf', group: 'Export', title: 'Export graph as PDF', keywords: 'save vector', run: () => exportGraph('pdf') },
    { id: 'exp-svg', group: 'Export', title: 'Export graph as SVG', keywords: 'save vector illustrator', run: () => exportGraph('svg') },
    { id: 'exp-png', group: 'Export', title: 'Export graph as PNG (300 dpi)', keywords: 'save picture image', run: () => exportGraph('png') },
    { id: 'exp-tif', group: 'Export', title: 'Export graph as TIFF (300 dpi)', keywords: 'save picture image', run: () => exportGraph('tiff') },
    { id: 'exp-many', group: 'Export', title: 'Export several experiments…', keywords: 'all everything batch graphs data tables csv r code statistics folder save', run: () => openExport(picked.length > 1 ? picked : undefined) },
    { id: 'copy', group: 'Export', title: 'Copy graph as a picture', keywords: 'clipboard powerpoint keynote word', run: () => copyGraph(sheet).then(() => notify('Graph copied')).catch((e) => notify(String(e))) },
    { id: 'fig-new', group: 'Figures', title: 'New figure', keywords: 'layout panels multi illustrator', run: addLayout },
    { id: 'fig-add', group: 'Figures', title: 'Add this graph to a figure', keywords: 'layout panel', run: addToFigure },
    { id: 'new', group: 'File', title: 'New experiment…', keywords: 'template table create', run: () => setTplOpen(true) },
    ...templates.map((t) => ({ id: `tpl-${t.id}`, group: 'File', title: `New experiment: ${t.title}`, keywords: 'template', run: () => startTemplate(t.make(), false) })),
    { id: 'open', group: 'File', title: 'Open…', keywords: 'tessera project file', run: doOpen },
    { id: 'save', group: 'File', title: 'Save', keywords: 'write file', run: doSave },
    { id: 'import', group: 'File', title: 'Import CSV or Excel…', keywords: 'data spreadsheet xlsx', run: () => setImportOpen(true) },
    { id: 'v-split', group: 'View', title: 'Show data and graph side by side', keywords: 'layout pane beside', run: () => { setPaneExact('split'); setLayoutId(null); } },
    { id: 'v-stack', group: 'View', title: 'Show the graph below the table', keywords: 'layout pane under stacked vertical', run: () => { setPaneExact('stack'); setLayoutId(null); } },
    { id: 'guide', group: 'Help', title: 'User guide (opens in your browser)', keywords: 'help manual documentation how to every graph', run: () => { window.open(GUIDE_URL, '_blank'); } },
    { id: 'tour', group: 'Help', title: 'Quick tour of Tessera', keywords: 'help intro tutorial how guide onboarding', run: () => setTourOn(true) },
    { id: 'video', group: 'Help', title: 'Watch the intro video', keywords: 'help intro tutorial video how paste transpose', run: () => setVideoOpen('intro') },
    { id: 'video-r', group: 'Help', title: 'Watch the R code video', keywords: 'help video r code reproduce script export reproducible', run: () => setVideoOpen('r') },
    { id: 'paste-t', group: 'Data', title: 'Paste transposed (⇧⌘V)', keywords: 'paste transpose rows columns excel', run: () => notify('Click the cell where the block should start and press ⇧⌘V') },
    { id: 'v-data', group: 'View', title: 'Show data only', keywords: 'table', run: () => { setPane('data'); setLayoutId(null); } },
    { id: 'v-graph', group: 'View', title: 'Show graph and results only', keywords: 'results', run: () => { setPane('graph'); setLayoutId(null); } },
    { id: 'sidebar', group: 'View', title: 'Show or hide the sidebar', run: () => setSidebar((v) => !v) },
    { id: 'undo', group: 'Edit', title: 'Undo', run: undo }, { id: 'redo', group: 'Edit', title: 'Redo', run: redo }
  ];
  const dynamic = (q: string): Command[] => {
    const its = parseIntents(q, sheet, project.sheets.map((x) => x.name));
    const graphs = its.filter((it): it is Extract<typeof it, { kind: 'graph' }> => it.kind === 'graph');
    // several graph changes in one request ("hide the points, triangles, mean and SD"): one choice does them all
    const all: Command[] = graphs.length > 1 ? [{ id: 'ig-all', group: `Do this on “${sheet.name}”`, title: `Do all of these: ${graphs.map((g) => g.label.toLowerCase()).join(', ')}`, hint: 'graph', run: () => applyGraph(Object.assign({}, ...graphs.map((g) => g.patch)), `${graphs.length} changes made`) }] : [];
    return [...all, ...dynamicOne(its)];
  };
  const dynamicOne = (its: ReturnType<typeof parseIntents>): Command[] => its.flatMap((it, i) => it.kind === 'analysis'
    ? [{ id: `ia-${i}`, group: `Do this on “${sheet.name}”`, title: `Add: ${it.label}`, hint: 'new analysis', run: () => { addSlot(it.analysis, true); notify(`Added ${it.label}`); } },
       ...(sheet.analysis ? [{ id: `ir-${i}`, group: `Do this on “${sheet.name}”`, title: `Use instead of ${sheet.result?.test_label ?? 'the main analysis'}: ${it.label}`, run: () => { changeSlot(MAIN, it.analysis); notify(`Main analysis: ${it.label}`); } }] : [])]
    : it.kind === 'graph' ? [{ id: `ig-${i}`, group: `Do this on “${sheet.name}”`, title: it.label, hint: 'graph', run: () => applyGraph(it.patch, it.label) }]
    : it.kind === 'sheet' ? [{ id: `is-${i}`, group: `Do this on “${sheet.name}”`, title: it.label, run: () => { updateSheet(sheet.id, it.change); notify(it.label); } }]
    : it.kind === 'action' ? [{ id: `id-${i}`, group: `Do this on “${sheet.name}”`, title: it.label, run: () => { void applyActions([it.action]).then((n) => notify(n[0] ?? it.label)); } }] : []);

  // ---- R console and agents (model/control.ts): both end in the same actions, applied like any other edit
  const commandsRef = useRef<Command[]>([]); commandsRef.current = commands;
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [conEntries, setConEntries] = useState<ConsoleEntry[]>([]);
  const [conBusy, setConBusy] = useState(false);
  const [consoleH, setConsoleH, resetConsoleH] = useStoredSize('tessera.consoleH', 260, 120, 900);
  const [agent, setAgent] = useState<AgentState | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  const projectRef = useRef(project); projectRef.current = project;
  const currentRef = useRef(currentId); currentRef.current = currentId;
  const runningRef = useRef(running); runningRef.current = running;
  const sentKeys = useRef(new Map<string, string>());
  const conSeq = useRef(0);
  const conQueue = useRef<Promise<unknown>>(Promise.resolve());
  const addEntries = (list: Omit<ConsoleEntry, 'id'>[]) => setConEntries((es) => [...es, ...list.map((e) => ({ ...e, id: ++conSeq.current }))].slice(-600));
  const tick = () => new Promise((r) => setTimeout(r, 30));

  const wordsDone = useRef<Promise<void>>(Promise.resolve()); // the last wish that takes a moment (new row, figure…)
  const voiceTest = useRef(false); // a test was already asked for in this spoken sentence
  /** Graph change, analysis or command typed in words ("box plot, log scale"), as in the command bar. */
  const doInWords = (s: Sheet, text: string, later = false): string => {
    const its = parseIntents(text, s, projectRef.current.sheets.map((x) => x.name));
    const graphs = its.filter((it): it is Extract<typeof it, { kind: 'graph' }> => it.kind === 'graph');
    const tests = its.filter((it): it is Extract<typeof it, { kind: 'analysis' }> => it.kind === 'analysis'), an = later && s.analysis && voiceTest.current ? undefined : tests[0], more = tests.filter((x) => x !== an); voiceTest.current = (later && voiceTest.current) || tests.length > 0;
    const no = its.find((i) => i.kind === 'sorry'); if (no && its.length === 1) throw new Error(no.label);
    its.forEach((it) => { if (it.kind === 'sheet') updateSheet(s.id, it.change); else if (it.kind === 'action') wordsDone.current = applyActions([it.action]).then((n) => { if (n.length) notify(n[0].replace(/^Error: /, '')); }); });
    if (graphs.length) updateSheet(s.id, (cur) => ({ graph: { ...cur.graph, ...Object.assign({}, ...graphs.map((g) => g.patch)) } }));
    if (an) updateSheet(s.id, { analysis: an.analysis });
    // "a one-way ANOVA and check normality": the others are added below the first
    if (more.length) updateSheet(s.id, (cur) => ({ extra: [...(cur.extra ?? []), ...more.map((m) => newSlot(m.analysis))] }));
    const done = its.map((i) => i.label);
    if (done.length) return `Done on “${s.name}”: ${done.join(', ')}`;
    // otherwise one of the fixed commands, by its name
    const q = text.toLowerCase().trim();
    const c = commandsRef.current.find((x) => x.title.toLowerCase() === q) ?? commandsRef.current.find((x) => x.title.toLowerCase().replace(/…$/, '').includes(q));
    if (c) { c.run(); return `Done: ${c.title.replace(/…$/, '')}`; }
    throw new Error(`Tessera did not understand “${text}”. Try words like “bar graph”, “SEM”, “log scale”, “one-way ANOVA” or “palette ocean”, as in the command bar (⌘K).`);
  };

  const saveRef = useRef(doSave); saveRef.current = doSave;
  const fileNameRef = useRef(fileName); fileNameRef.current = fileName;
  const need = (s: Sheet | null): Sheet => { if (!s) throw new Error('No experiment is open'); return s; };
  const figureOf = (r: Ref) => { const all = projectRef.current.layouts ?? [], l = typeof r === 'number' ? all[r - 1] : all.find((x) => x.name.toLowerCase() === r.toLowerCase()); if (!l) throw new Error(all.length ? `No figure called “${r}”. The figures are: ${all.map((x) => x.name).join(', ')}` : 'There are no figures yet. Make one with tessera_figure()'); return l; };

  const applyActions = async (actions: ControlAction[]): Promise<string[]> => {
    const notes: string[] = [];
    for (const a of actions) {
      await tick();
      const p = projectRef.current, cur = currentRef.current;
      const target = 'experiment' in a ? findSheet(p, a.experiment, cur) : findSheet(p, null, cur);
      try {
        switch (a.type) {
          case 'select': if (target) go(target.id, 'graph'); break;
          case 'undo': undo(); break;
          case 'redo': redo(); break;
          case 'do': if (!target) throw new Error('No experiment is open'); if (target.id !== cur) go(target.id, 'graph'); await tick(); notes.push(doInWords(target, a.text)); break;
          case 'graph': {
            if (!target) throw new Error('No experiment is open');
            const { patch, unknown } = checkGraphPatch(target.graph, a.patch ?? {});
            if (unknown.length) notes.push(`Not graph settings, so left alone: ${unknown.join(', ')}. tessera_graph() lists the settings.`);
            if (Object.keys(patch).length) updateSheet(target.id, (s) => ({ graph: { ...s.graph, ...patch } }));
            break;
          }
          case 'analyse': {
            if (!target) throw new Error('No experiment is open');
            const req: AnalysisRequest = { ...a.analysis };
            const names = seriesNames(target.data);
            const idx = (v: unknown): number => { if (typeof v === 'string') { const i = names.findIndex((n) => n.toLowerCase() === v.toLowerCase()); if (i < 0) throw new Error(`No column called “${v}”. The columns are: ${names.join(', ')}`); return i; } return Number(v) - 1; };
            if (req.columns !== undefined) req.columns = ([] as unknown[]).concat(req.columns).map(idx);
            if (req.control !== undefined) req.control = idx(req.control);
            if (req.x !== undefined) req.x = ([] as unknown[]).concat(req.x).map(idx);
            if (req.y !== undefined) req.y = idx(req.y);
            // vs a control column: Dunnett (or a control named) compares each group with it, not every pair
            if (!req.family && (req.posthoc === 'dunnett' || req.control !== undefined) && ['anova1', 'kruskal', 'rm_anova', 'friedman', 'welch_anova'].includes(req.test)) req.family = 'control';
            if (a.add && target.analysis) updateSheet(target.id, (s) => ({ extra: [...(s.extra ?? []), newSlot(req)] }));
            else changeSlotOf(target.id, req);
            break;
          }
          case 'new': {
            const kind = tableKind(a.table) ?? guessKind(a.columns);
            if (a.table && !tableKind(a.table)) throw new Error(`Unknown kind of table “${a.table}”. Use column, grouped, xy, contingency, survival, parts or multivar.`);
            const s = newSheet(a.name || 'From R', tableFromColumns(kind, a.columns));
            commit((pp) => withSheets(pp, [s])); go(s.id, 'graph');
            break;
          }
          case 'set_data': {
            if (!target) throw new Error('No experiment is open');
            const data = tableFromColumns(target.data.kind, a.columns);
            updateSheet(target.id, { data, excluded: [] });
            break;
          }
          case 'export': {
            if (!target) throw new Error('No experiment is open');
            const f = await graphFile(target, a.format, a.dpi ?? 300);
            const r = await desktop()?.writeExport?.({ path: a.file, ...f });
            if (!r) throw new Error('Saving files from the console needs the desktop app');
            if (!r.ok) throw new Error(r.error ?? 'Could not save the file');
            break;
          }
          case 'set_value': { const s = need(target), r = setCell(s, a.column, a.row, a.value); updateSheet(s.id, r.patch); notes.push(r.said); break; }
          case 'exclude': {
            const s = need(target), r = excludeCells(s, ([] as Ref[]).concat(a.rows), a.column ?? null, a.on);
            updateSheet(s.id, r.patch); notes.push(`${r.n} value${r.n === 1 ? '' : 's'} of “${s.name}” ${a.on ? 'left out' : 'brought back'}.`); break;
          }
          case 'outliers': {
            const s = need(target), d = effectiveData(s);
            if (d.kind !== 'column' || d.summary) throw new Error('Outliers can be found in Groups tables with single values');
            const r = await rCall<{ groups: { name: string; outliers: number[]; values: number[] }[] }>('outliers', { method: a.method, level: a.level, groups: d.groups.map((name, i) => ({ name, values: d.values[i] ?? [] })) });
            const found = r.groups.map((g) => ({ name: g.name, at: ([] as number[]).concat(g.outliers), values: ([] as number[]).concat(g.values) }));
            const keys = found.flatMap((g, i) => g.at.map((q) => cellKey(i, q))), words = found.filter((g) => g.at.length).map((g) => `${g.name}: ${g.values.map((v, i) => `${v} (row ${g.at[i] + 1})`).join(', ')}`).join('; ');
            if (a.exclude && keys.length) updateSheet(s.id, (q) => ({ excluded: [...new Set([...(q.excluded ?? []), ...keys])] }));
            notes.push(keys.length ? `Outliers in “${s.name}”: ${words}.${a.exclude ? ' They are now left out.' : ''}` : `No outliers found in “${s.name}”.`); break;
          }
          case 'rename': { const s = need(target); updateSheet(s.id, a.column !== null && a.column !== undefined ? renameColumn(s, a.column, a.name) : { name: a.name }); break; }
          case 'duplicate': { const s = need(target); duplicateSheet(s, a.name ?? undefined); break; }
          case 'delete': { const s = need(target); await deleteSheets([s.id]); await tick(); if (latest.current.sheets.some((x) => x.id === s.id)) notes.push(`“${s.name}” was not deleted.`); break; }
          case 'remove_analysis': {
            const s = need(target), slots = allSlots(s).filter((l) => l.analysis), l = slots[a.which - 1];
            if (!l) throw new Error(slots.length ? `“${s.name}” has ${slots.length} analys${slots.length === 1 ? 'is' : 'es'}: ${slots.map((x, i) => `${i + 1}. ${x.result?.test_label ?? testTitle(x.analysis!.test)}`).join('; ')}` : `“${s.name}” has no analysis`);
            updateSheet(s.id, l.id === MAIN ? { analysis: null, result: null, resultError: null } : (q) => patchSlot(q, l.id, { analysis: null })); break;
          }
          case 'add_graph': {
            const s = need(target); updateSheet(s.id, (q) => { const v = addView(q); return a.name ? { ...v, ...renameView({ ...q, ...v } as Sheet, a.name) } : v; }); go(s.id, 'graph'); await tick();
            if (a.look) doInWords(findSheet(projectRef.current, s.id, s.id)!, a.look); break;
          }
          case 'show_graph': case 'remove_graph': {
            const s = need(target), vs = viewList(s), i = typeof a.graph === 'number' ? a.graph - 1 : vs.findIndex((v) => v.name.toLowerCase() === String(a.graph).toLowerCase());
            if (!vs[i]) throw new Error(`No graph called “${a.graph}”. The graphs of “${s.name}” are: ${vs.map((v) => v.name).join(', ')}`);
            if (a.type === 'remove_graph' && vs.length < 2) throw new Error('A table always keeps one graph');
            const back = Math.min(s.viewIndex ?? 0, vs.length - 1);
            updateSheet(s.id, (q) => { const at = { ...q, ...switchView(q, i) } as Sheet; if (a.type === 'show_graph') return switchView(q, i); const left = { ...at, ...removeView(at) } as Sheet, keep = back === i ? left.viewIndex! : back > i ? back - 1 : back; return { ...removeView(at), ...switchView(left, keep) }; }); go(s.id, 'graph'); break;
          }
          case 'calculate': { const s = need(target), r = calculate(s, a); addDerived(a.name || r.name, r.data, s); break; }
          case 'notes': { const s = need(target); updateSheet(s.id, (q) => ({ notes: a.add && q.notes?.trim() ? `${q.notes}\n${a.text}` : a.text })); break; }
          case 'figure': {
            const list = ([] as string[]).concat(a.experiments).map((r) => { const s = findSheet(p, r, cur); if (!s) throw new Error(`No experiment called “${r}”`); return s; }), all = p.layouts ?? [];
            const old = a.add_to !== null && a.add_to !== undefined ? figureOf(a.add_to) : null, base = old ?? { ...newLayout(a.name || `Figure ${all.length + 1}`), ...(a.width ? { widthMm: a.width } : {}), ...(a.height ? { heightMm: a.height } : {}) };
            let fig = { ...base, items: [...base.items, ...list.map((s) => newItem('graph', 6, 6, { sheetId: s.id, w: 80 }))] };
            const g = linedUp(fig, p.sheets, Math.max(1, Math.round(a.columns || 2))); fig = { ...fig, items: g.items, ...(!a.height && (!old || g.bottom > fig.heightMm) ? { heightMm: Math.ceil(g.bottom) } : {}) };
            commit((q) => ({ ...q, layouts: old ? (q.layouts ?? []).map((l) => (l.id === old.id ? fig : l)) : [...(q.layouts ?? []), fig] }));
            setLayoutId(fig.id); setView('layout'); setScreen('project'); notes.push(`“${fig.name}” now has ${fig.items.filter((i) => i.type === 'graph').length} graphs, ${fig.widthMm} × ${fig.heightMm} mm.`); break;
          }
          case 'export_figure': {
            const l = figureOf(a.figure), r = await desktop()?.writeExport?.({ path: a.file, ...(await figureFile(l, p.sheets, a.format, a.dpi ?? 300)) });
            if (!r) throw new Error('Saving files from the console needs the desktop app');
            if (!r.ok) throw new Error(r.error ?? 'Could not save the file');
            break;
          }
          case 'export_all': {
            const d = desktop(), ids = a.experiments ? ([] as string[]).concat(a.experiments).map((r) => { const s = findSheet(p, r, cur); if (!s) throw new Error(`No experiment called “${r}”`); return s.id; }) : null;
            if (!d?.consoleExportFolder || !d.exportFolderWrite) throw new Error('Saving files from the console needs the desktop app');
            const title = fileNameRef.current.replace(/\.[^.]+$/, ''), get = () => latest.current.sheets.filter((s) => (ids ? ids.includes(s.id) : hasData(s)));
            if (!get().length) throw new Error('There is nothing to export yet');
            const m = await d.consoleExportFolder({ parent: a.folder, name: `${safeForAll(title || 'Tessera')} - export` }); if (!m.dir) throw new Error(m.error ?? 'Could not make a folder there');
            const r = await exportMany({ get, title, rReady: !!rInfo?.ready, write: (f) => d.exportFolderWrite!({ dir: m.dir!, ...f }), options: { formats: ([] as string[]).concat(a.formats) as PictureFormat[], dpi: a.dpi, data: a.data, rcode: a.r_code, stats: a.statistics } });
            notes.push(`${r.experiments} experiment${r.experiments === 1 ? '' : 's'} saved in ${m.dir}`, ...r.problems.map((x) => `Error: not saved: ${x}`)); break;
          }
          case 'save': {
            if (!a.file) { if (!await saveRef.current()) notes.push('The project was not saved.'); else notes.push('Project saved.'); break; }
            const d = desktop(); if (!d?.consoleSaveProject) throw new Error('Saving files from the console needs the desktop app');
            const content = serializeProject({ ...p, palettes: usedPalettes(p) }), name = a.file.split(/[\\/]/).pop()!;
            let r = await d.consoleSaveProject({ path: a.file, content });
            if (r.exists) { if (await ask({ title: `Replace “${name}”?`, text: 'There is already a file with this name in that folder.', buttons: [{ id: 'yes', label: 'Replace', danger: true }] }) !== 'yes') { notes.push('The project was not saved.'); break; } r = await d.consoleSaveProject({ path: a.file, content, over: true }); }
            if (!r.path) throw new Error(r.error ?? 'Could not save the project');
            setFilePath(r.path); setFileName(name); if (latest.current === p) setDirty(false); notes.push(`Project saved as ${r.path}`); break;
          }
          case 'open': {
            const d = desktop(); if (!d?.consoleOpenProject) throw new Error('Opening files from the console needs the desktop app');
            const r = await d.consoleOpenProject({ path: a.file }); if (!r.base64) throw new Error(r.error ?? 'Could not open the project');
            await openRef.current(openBytes(r.name!, Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))).project, r.name!, r.path); break;
          }
          default: throw new Error(`Tessera does not know “${(a as { type: string }).type}”`);
        }
      } catch (e) { notes.push(`Error: ${(e as Error).message}`); }
    }
    return notes;
  };
  /** set the main analysis of any experiment (changeSlot works on the one on screen) */
  const changeSlotOf = (id: string, analysis: AnalysisRequest) => updateSheet(id, (s) => {
    const sym = s.mark?.symbol;
    return { analysis, mark: s.mark && sym === defaultSymbol(s.analysis) ? { ...s.mark, symbol: defaultSymbol(analysis) } : s.mark };
  });

  /** Run R code in the console. Calls are queued, so code from you and from an agent never runs at the same time. */
  const runConsole = (code: string, by: 'you' | 'agent' = 'you') => {
    const job = conQueue.current.then(async () => {
      setConsoleOpen(true);
      setConBusy(true);
      try {
        const state = controlState(projectRef.current, currentRef.current, sentKeys.current);
        const r = await consoleCall<{ incomplete?: boolean; output?: string; error?: string | null; image?: string | null; actions?: ControlAction[] }>('console_eval', { code, state, width: 6.5, height: 4.5 });
        if (r.incomplete) { if (by === 'agent') addEntries([{ kind: 'input', text: code, by }, { kind: 'error', text: 'The code is not complete (a bracket or quote is not closed).' }]); return { ...r, notes: [] as string[] }; }
        const list: Omit<ConsoleEntry, 'id'>[] = [{ kind: 'input', text: code, by }];
        if (r.output) list.push({ kind: 'output', text: r.output });
        if (r.error) list.push({ kind: 'error', text: r.error.startsWith('in ') ? `Error ${r.error}` : `Error: ${r.error}` });
        if (r.image) list.push({ kind: 'image', text: r.image });
        addEntries(list);
        const notes = r.actions?.length ? await applyActions(r.actions) : [];
        if (notes.length) addEntries(notes.map((n) => ({ kind: n.startsWith('Error') ? 'error' : 'note', text: n })));
        return { ...r, notes };
      } catch (e) {
        const msg = (e as Error).message;
        sentKeys.current.clear(); // R may have restarted: send all the data again
        addEntries([{ kind: 'input', text: code, by }, { kind: 'error', text: /stopped/.test(msg) ? 'Stopped. The console’s R was restarted, so variables you made are gone (your experiments are fine).' : msg }]);
        return { error: msg, notes: [] as string[] };
      } finally { setConBusy(false); }
    });
    conQueue.current = job.catch(() => {});
    return job;
  };
  const restartConsole = async (quiet = false) => {
    sentKeys.current.clear();
    await consoleRestart().catch(() => {});
    if (!quiet) addEntries([{ kind: 'note', text: 'R restarted. Your variables are gone; your experiments are untouched.' }]);
  };

  // ---- agents: the main process passes on each request from the local connection (electron/agent.cjs)
  useEffect(() => {
    const d = desktop();
    d?.agentState?.().then(setAgent).catch(() => {});
    d?.onAgentState?.((s) => setAgent(s));
    d?.onAgentCall?.((c) => { agentRef.current(c.tool, c.args).then((content) => d.agentReply?.(c.id, { ok: true, content }), (e) => d.agentReply?.(c.id, { ok: false, error: (e as Error).message })); });
  }, []);
  const waitForResults = async (id: string) => {
    await new Promise((r) => setTimeout(r, 500));
    for (let i = 0; i < 240 && Object.entries(runningRef.current).some(([k, v]) => v && k.startsWith(`${id}:`)); i++) await new Promise((r) => setTimeout(r, 250));
    await tick();
  };
  const text = (t: string) => ({ type: 'text', text: t });
  const agentRef = useRef<(tool: string, args: Record<string, unknown>) => Promise<unknown[]>>(async () => []);
  agentRef.current = async (tool, args) => {
    const exp = (args.experiment as string | undefined) ?? null;
    const sheetOf = () => { const s = findSheet(projectRef.current, exp, currentRef.current); if (!s) throw new Error(exp ? `No experiment called “${exp}”` : 'No experiment is open'); return s; };
    const st = () => controlState(projectRef.current, currentRef.current);
    const one = (s: Sheet) => st().experiments.find((e) => e.id === s.id)!;
    const csv = (cols: { name: string; values: unknown[] }[]) => {
      const n = Math.max(0, ...cols.map((c) => c.values.length));
      const q = (v: unknown) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
      return [cols.map((c) => q(c.name)).join(','), ...Array.from({ length: n }, (_, r) => cols.map((c) => q(c.values[r])).join(','))].join('\n');
    };
    const afterChange = async (s: Sheet, notes: string[], wait = false) => {
      if (wait) await waitForResults(s.id); else await tick();
      const now = findSheet(projectRef.current, s.id, currentRef.current) ?? s;
      return [text([...notes, `Done. “${now.name}” now has: ${allSlots(now).filter((x) => x.analysis).map((x) => x.result?.test_label ?? testTitle(x.analysis!.test)).join('; ') || 'no analysis'}.`].join('\n'))];
    };
    const on = exp ? ` of “${exp}”` : '';
    const said: Record<string, string> = {
      list_experiments: 'looked at the list of experiments', get_data: `read the data${on}`, get_results: `read the results${on}`, view_graph: `looked at the graph${on}`,
      get_graph_settings: `read the graph settings${on}`, do: `asked for “${String(args.request ?? '')}”${exp ? ` on “${exp}”` : ''}`,
      change_graph: `changed the graph${on}: ${Object.keys((args.settings as object) ?? {}).join(', ')}`, set_analysis: `chose the analysis${on}: ${testTitle((args.analysis as AnalysisRequest | undefined)?.test)}${(args.analysis as AnalysisRequest | undefined)?.posthoc ? ` (${String((args.analysis as AnalysisRequest).posthoc)})` : ''}`,
      create_experiment: `created the experiment “${String(args.name ?? '')}”`, set_data: `replaced the data${on}`, select_experiment: `showed “${exp}”`,
      export_graph: `saved the graph${on} to ${String(args.file ?? '')}`, undo: 'undid the last change'
    };
    if (said[tool]) addEntries([{ kind: 'note', text: `Agent ${said[tool]}`, by: 'agent' }]);
    switch (tool) {
      case 'list_experiments': {
        const s = st();
        return [text(JSON.stringify(s.experiments.map((e) => ({ name: e.name, table: e.table, kind: e.kind, on_screen: e.id === s.current, analyses: e.analyses, columns: e.columns?.map((c) => c.name), rows: Math.max(0, ...(e.columns ?? []).map((c) => c.values.length)) })), null, 1))];
      }
      case 'get_data': { const s = sheetOf(); const e = one(s); return [text(`“${s.name}” (${e.table} table)\n${csv(e.columns ?? [])}${e.long ? `\n\nLong form (group, value, row):\n${csv([{ name: 'group', values: e.long.group }, { name: 'value', values: e.long.value }, ...(e.long.row ? [{ name: 'row', values: e.long.row }] : [])])}` : ''}`)]; }
      case 'get_results': { const s = sheetOf(); await waitForResults(s.id); return [text(JSON.stringify(one(s).results, null, 1))]; }
      case 'get_graph_settings': return [text(JSON.stringify(one(sheetOf()).graph, null, 1))];
      case 'view_graph': {
        const s = sheetOf();
        const f = await graphFile(s, 'png', Number(args.dpi) || 110);
        return [{ type: 'image', data: f.base64, mimeType: 'image/png' }, text(`The graph of “${s.name}” as it looks now.`)];
      }
      case 'run_r': {
        const r = await runConsole(String(args.code ?? ''), 'agent');
        const out: unknown[] = [];
        const t = [r.output, r.error ? (r.error.startsWith('in ') ? `Error ${r.error}` : `Error: ${r.error}`) : '', ...(r.notes ?? [])].filter(Boolean).join('\n');
        out.push(text(t || '(no output)'));
        if (r.image) out.push({ type: 'image', data: r.image, mimeType: 'image/png' });
        return out;
      }
      case 'do': { const s = sheetOf(); if (s.id !== currentRef.current) { go(s.id, 'graph'); await tick(); } const n = doInWords(s, String(args.request ?? '')); return afterChange(s, [n], true); }
      case 'change_graph': { const s = sheetOf(); const notes = await applyActions([{ type: 'graph', experiment: s.id, patch: (args.settings as Record<string, unknown>) ?? {} }]); return afterChange(s, notes); }
      case 'set_analysis': { const s = sheetOf(); const notes = await applyActions([{ type: 'analyse', experiment: s.id, analysis: args.analysis as AnalysisRequest, add: !!args.add }]); await waitForResults(s.id); return [...(notes.length ? [text(notes.join('\n'))] : []), text(JSON.stringify(one(findSheet(projectRef.current, s.id, currentRef.current)!).results, null, 1))]; }
      case 'create_experiment': {
        const cols = Object.entries((args.columns as Record<string, unknown[]>) ?? {}).map(([name, values]) => ({ name, values: ([] as unknown[]).concat(values) as (number | string | null)[], text: ([] as unknown[]).concat(values).some((v) => typeof v === 'string' && v !== '' && !isFinite(Number(v))) }));
        const notes = await applyActions([{ type: 'new', name: String(args.name ?? 'From an agent'), table: (args.table as string) ?? null, columns: cols }]);
        await waitForResults(currentRef.current);
        return [text([...notes, `Created “${String(args.name ?? 'From an agent')}”. It is on screen now.`].join('\n'))];
      }
      case 'set_data': {
        const s = sheetOf();
        const cols = Object.entries((args.columns as Record<string, unknown[]>) ?? {}).map(([name, values]) => ({ name, values: ([] as unknown[]).concat(values) as (number | string | null)[], text: ([] as unknown[]).concat(values).some((v) => typeof v === 'string' && v !== '' && !isFinite(Number(v))) }));
        const notes = await applyActions([{ type: 'set_data', experiment: s.id, columns: cols }]);
        return afterChange(s, notes, true);
      }
      case 'select_experiment': { const s = sheetOf(); go(s.id, 'graph'); return [text(`Showing “${s.name}”.`)]; }
      case 'export_graph': {
        const s = sheetOf(); const file = String(args.file ?? '');
        const fmt = (file.split('.').pop() ?? '').toLowerCase();
        if (!['pdf', 'svg', 'png', 'tif', 'tiff'].includes(fmt)) throw new Error('Give a full path ending in .pdf, .svg, .png or .tiff');
        const notes = await applyActions([{ type: 'export', experiment: s.id, file, format: fmt, dpi: Number(args.dpi) || 300 }]);
        if (notes.length) throw new Error(notes.join('\n').replace(/^Error: /, ''));
        return [text(`Saved the graph of “${s.name}” to ${file}`)];
      }
      case 'undo': undo(); return [text('Undone.')];
      default: throw new Error(`Unknown tool ${tool}`);
    }
  };

  const logo = <svg width="18" height="18" viewBox="0 0 18 18"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7aa7ff" /><stop offset="1" stopColor="#7b5cff" /></linearGradient></defs><path d="M9 1.5l6.5 3.75v7.5L9 16.5l-6.5-3.75v-7.5z" fill="url(#lg)" /><path d="M9 1.5v15M2.5 5.25l13 7.5M15.5 5.25l-13 7.5" stroke="#fff" strokeOpacity=".45" strokeWidth=".8" /></svg>;

  return (
    <CodeModeContext.Provider value={codeMode}>
    <div className={`app${isMac ? ' mac' : isWin ? ' win' : ''}${sidebar ? '' : ' no-sidebar'}${codeMode.on ? ' code-mode' : ''}`} style={{ ['--side-w' as string]: `${sideW}px` } as React.CSSProperties}>
      <Ground sheet={screen === 'home' ? null : sheet} />
      {screen === 'home' ? (
        <>
          <div className="home-drag" />{menuButton}
          <Home onAcknowledgements={() => setAckOpen(true)} onVideo={() => setVideoOpen('intro')} onTemplate={(s, from) => startTemplate(s, true, from)} onBlank={() => { freshNext.current = true; setNewOpen(true); }}
            onImport={() => { freshNext.current = true; setImportOpen(true); }} onOpen={doOpen} onOpenRecent={openRecent} onDropFile={(f) => void openDropped(f, true)}
            onExample={async () => { if (!await mayLeave('Open the example project')) return; past.current = []; future.current = []; lastRun.current = {}; const p = blankProject(); setProject(p); setCurrentId(p.sheets[0].id); setFilePath(null); setFileName('Example.tessera'); setDirty(false); setScreen('project'); }}
            recovery={recovery} onRecover={async () => { const rec = recovery; if (rec && await mayLeave('Open the unsaved work')) { loadProject(rec.project, 'Recovered.tessera'); setDirty(true); if (!dirty) { setRecovery(null); copyReady.current = copyReady.current.then(() => clearCopy('previous')).catch(() => {}); } } }}
            hasProject={opened || dirty || fileName !== 'Untitled.tessera'} onBack={() => setScreen('project')} />
        </>
      ) : (
        <>
          <header className="toolbar">
            {menuButton}
            <button className="tb-icon" onClick={() => setSidebar((v) => !v)} title="Show or hide the sidebar"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><rect x="2" y="3" width="12" height="10" rx="2" /><path d="M6 3v10" /></svg></button>
            <button className="tb-icon" onClick={goHome} title="Home (⇧⌘H)"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"><path d="M2.5 7.5L8 3l5.5 4.5V13h-3.5V9.5h-4V13H2.5z" /></svg></button>
            <div className="tb-title"><span className="logo">{logo}</span><div><div className="app-name">{fileName.replace(/\.tessera$/, '')}</div><div className="file">{dirty ? 'Edited' : !filePath && fileName === 'Untitled.tessera' ? 'Not saved yet' : 'Saved'}{anyRunning ? ', running R…' : ''}</div></div></div>
            <div className="tb-spacer" />
            <button className="cmd-launch" data-tour="command" onClick={() => setCmdOpen(true)}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" strokeLinecap="round" /></svg>
              <span>Tell Tessera what to do…</span><kbd>⌘K</kbd>
            </button>
            <span className="voice-spot" ref={setVoiceSpot} />
            <div className="tb-spacer" />
            <div className="capsule">
              <button onClick={undo} disabled={!past.current.length} title="Undo (⌘Z)"><Icon name="undo" /></button>
              <button onClick={redo} disabled={!future.current.length} title="Redo (⇧⌘Z)"><Icon name="redo" /></button>
            </div>
            <div className="menuwrap">
              <button className="tb-more" onClick={() => setMore((m) => !m)} title="All commands"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" /></svg></button>
              {more && (
                <div className="dropmenu right" onMouseLeave={() => setMore(false)}>
                  <div className="dm-sec">File</div>
                  <button onClick={() => { setMore(false); setTplOpen(true); }}>New experiment… <kbd>⌘N</kbd></button>
                  <button onClick={() => { setMore(false); doOpen(); }}>Open… <kbd>⌘O</kbd></button>
                  <button onClick={() => { setMore(false); doSave(); }}>Save <kbd>⌘S</kbd></button>
                  <button onClick={() => { setMore(false); doSave(true); }}>Save as… <kbd>⇧⌘S</kbd></button>
                  <button onClick={() => { setMore(false); setImportOpen(true); }}>Import CSV or Excel… <kbd>⌘I</kbd></button>
                  <button onClick={() => { setMore(false); openExport(picked.length > 1 ? picked : undefined); }}>Export experiments… <kbd>⇧⌘E</kbd></button>
                  <button onClick={() => { setMore(false); doShare(); }}>Share as a read-only web page…</button>
                  <div className="dm-sec">Analyze</div>
                  <button onClick={() => { setMore(false); chooseTest(); }}>Add an analysis…</button>
                  <button onClick={() => { setMore(false); setProcess('transform'); }}>Transform…</button>
                  <button onClick={() => { setMore(false); setProcess('normalize'); }}>Normalize / fraction of total…</button>
                  <button onClick={() => { setMore(false); setProcess('baseline'); }}>Remove baseline…</button>
                  <button onClick={() => { setMore(false); setSimOpen(true); }}>Simulate data / Monte Carlo power…</button>
                  {sheet?.data.kind === 'xy' && <button onClick={() => { setMore(false); setProcess('curve'); }}>Smooth / derivative / integral…</button>}
                  {sheet && ['column', 'grouped', 'multivar'].includes(sheet.data.kind) && <button onClick={() => { setMore(false); setProcess('transpose'); }}>Transpose…</button>}
                  <button onClick={() => { setMore(false); setProcess('outliers'); }}>Identify outliers…</button>
                  <button onClick={() => { setMore(false); setTool('power'); }}>Power and sample size…</button>
                  <button onClick={() => { setMore(false); setTool('adjust'); }}>Correct P values across analyses…</button>
                  <button onClick={() => { setMore(false); setTool('methods'); }}>Write the methods paragraph</button>
                  <button onClick={() => { setMore(false); setConsoleOpen(true); }}>R console <kbd>⇧⌘R</kbd></button>
                  {desktop()?.agentState && <button onClick={() => { setMore(false); setAgentOpen(true); }}>Connect an AI agent…</button>}
                  <div className="dm-sec">Figures</div>
                  <button onClick={() => { setMore(false); addToFigure(); }}>Add this graph to a figure</button>
                  <button onClick={() => { setMore(false); addLayout(); }}>New figure</button>
                  <div className="dm-sec">About</div>
                  <button onClick={() => { setMore(false); window.open(GUIDE_URL, '_blank'); }}>User guide</button>
                  <button onClick={() => { setMore(false); setTourOn(true); }}>Quick tour</button>
                  <button onClick={() => { setMore(false); setNews({ from: null, all: true }); }}>What’s new</button>
                  <button onClick={() => { setMore(false); setVideoOpen('intro'); }}>Intro video</button>
                  <button onClick={() => { setMore(false); setVideoOpen('r'); }}>R code video</button>
                  <button onClick={() => { setMore(false); setAckOpen(true); }}>Acknowledgements</button>
                  {desktop()?.updateCheck && <>
                    <div className="dm-sec">Updates</div>
                    <button onClick={() => { setMore(false); desktop()!.updateCheck!(); }}>Check for updates now</button>
                    <label className="dm-check" title="Tessera asks GitHub once a day whether there is a newer version. Nothing about you or your data is sent."><input type="checkbox" checked={autoUpdates} onChange={(e) => { setAutoUpdates(e.target.checked); desktop()!.updateSetAuto!(e.target.checked); }} /> Check automatically</label>
                  </>}
                  <div className="dm-sec">Appearance</div>
                  <div className="dm-row">{(['light', 'dark', 'auto'] as const).map((t) => <button key={t} className={theme === t ? 'on' : ''} onClick={() => { setTheme(t); setMore(false); }}>{t === 'auto' ? (isMac ? 'Match Mac' : 'Match system') : t === 'dark' ? 'Dark' : 'Light'}</button>)}</div>
                  <label className="dm-check" title="The glass, the light under the cursor and all movement. They need a fast graphics card: switch them off when Tessera feels slow, for example over a remote connection. Your graphs stay the same."><input type="checkbox" checked={!lessEffects} onChange={(e) => setLessEffects(!e.target.checked)} /> Visual effects</label>
                  {voiceHere && <>
                    <div className="dm-sec">Voice control <em className="trial">Trial</em></div>
                    <label className="dm-check" title="Shows the Speak button. The microphone is only on after you click it. A small speech model on this computer writes down what you say; nothing is saved or sent."><input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} /> Show the Speak button</label>
                  </>}
                </div>
              )}
            </div>
            <button data-tour="console-button" className={`code-toggle${consoleOpen ? ' on' : ''}`} onClick={() => setConsoleOpen((v) => !v)} title="R console: type R code with your experiments as data frames (⇧⌘R)">{'>_'} Console</button>
            <button data-tour="code" className={`code-toggle${codeMode.on ? ' on' : ''}`} onClick={() => codeMode.set(!codeMode.on)} title={codeMode.on ? 'Code mode is on: every result and graph shows the R code behind it, which you can edit and run. Click to turn off.' : 'Code mode: see and edit the R code behind every result and graph'}>{'</>'} Code</button>
            {agent?.on && <button className="tb-agent" onClick={() => setAgentOpen(true)} title="An AI agent on this computer may use Tessera. Click to see or switch this off."><i />{agent.clients ? 'Agent connected' : 'Agent on'}</button>}
            <div className={`rstatus ${rInfo?.ready ? 'ok' : rInfo ? 'bad' : ''}`} title={rInfo?.error ?? rInfo?.r_version ?? 'Starting R…'}><i />R</div>
          </header>

          {rInfo && !rInfo.ready && <div className="banner"><b>Statistics need R.</b> {rInfo.error ?? 'R could not be started.'} Graphs and data entry still work.</div>}

          <Guard of={project} onUndo={undo} onSave={() => { void doSave(true); }}>
          <div className="body">
            {sidebar && (
              <nav className="sidebar" data-tour="experiments" style={{ width: sideW }} tabIndex={-1}
                onKeyDown={(e) => { if (document.querySelector('.modal-bg')) return; if ((e.key === 'Backspace' || e.key === 'Delete') && picked.length && !(e.target as HTMLElement).closest('input,textarea')) { e.preventDefault(); deleteSheets(picked); } if (e.key === 'Escape') setPicked([]); if ((e.metaKey || e.ctrlKey) && e.key === 'a' && !(e.target as HTMLElement).closest('input,textarea')) { e.preventDefault(); setPicked(project.sheets.map((x) => x.id)); } }}>
                <div className="nav-scroll" ref={sideList}>
                  <div className="side-head"><span>Experiments</span><button className="side-add side-export" title="Export experiments: graphs, data tables and R code (⇧⌘E)" aria-label="Export experiments" onClick={() => openExport(picked.length > 1 ? picked : undefined)}><Icon name="import" size={12} /></button><button className="side-add" title="New experiment (⌘N)" onClick={() => setTplOpen(true)}><Icon name="plus" size={12} /></button></div>
                  {picked.length > 1 && (
                    <div className="pick-bar">
                      <b>{picked.length} selected</b>
                      {picked.length < project.sheets.length && <button className="link" title="Select all experiments (⌘A)" onClick={() => setPicked(project.sheets.map((x) => x.id))}>Select all</button>}
                      <button className="link" onClick={() => setPicked([])}>Clear</button>
                      <span className="pick-break" />
                      <button onClick={() => { addSheetToFigure(project.sheets.filter((x) => picked.includes(x.id)).map((x) => x.id)); setPicked([]); }} title="Add them all to the last figure">Add to figure</button>
                      <button onClick={() => openExport(picked)} title="Save their graphs, data tables and R code in one go">Export…</button>
                      <button className="danger" onClick={() => deleteSheets(picked)}>Delete</button>
                    </div>
                  )}
                  {project.sheets.map((s) => (
                    <div key={s.id} data-card={s.id} className={`exp-item${s.id === currentId && !layout ? ' current' : ''}${picked.includes(s.id) ? ' picked' : ''}${dropAt?.id === s.id ? (dropAt.after ? ' drop-after' : ' drop-before') : ''}`} onClick={(e) => { if (!pickSheet(e, s.id)) go(s.id, 'graph'); }} onContextMenu={(e) => { if ((e.target as HTMLElement).closest('input')) return; e.preventDefault(); const many = picked.length > 1 && picked.includes(s.id), ids = many ? picked : [s.id]; openContextMenu(e.clientX, e.clientY, [
                        ...(many ? [{ heading: `${ids.length} experiments` }] : [{ label: 'Rename', onClick: () => setRenaming(s.id) }, { label: 'Duplicate', onClick: () => duplicateSheet(s) }]),
                        { label: 'Add to figure', onClick: () => { addSheetToFigure(ids); setPicked([]); } }, { label: many ? `Export ${ids.length} experiments…` : 'Export…', onClick: () => openExport(ids) }, ...(project.sheets.length > 1 && ids.length < project.sheets.length ? [{ label: 'Select all experiments', onClick: () => setPicked(project.sheets.map((x) => x.id)) }] : []), 'sep', { label: many ? `Delete ${ids.length} experiments` : 'Delete', danger: true, onClick: () => { void deleteSheets(ids); } }]); }} onDoubleClick={() => setRenaming(s.id)}
                      draggable onDragStart={(e) => { e.dataTransfer.setData('application/x-tessera-sheet', s.id); e.dataTransfer.effectAllowed = 'copyMove'; dragSheet.current = s.id; }}
                      onDragEnd={() => { dragSheet.current = null; setDropAt(null); }}
                      // drop on another experiment to move it there (above or below, by where the pointer is)
                      onDragOver={(e) => { if (!dragSheet.current || dragSheet.current === s.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = e.currentTarget.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2; if (dropAt?.id !== s.id || dropAt.after !== after) setDropAt({ id: s.id, after }); }}
                      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt((d) => (d?.id === s.id ? null : d)); }}
                      onDrop={(e) => { const from = dragSheet.current; const at = dropAt; setDropAt(null); dragSheet.current = null; if (!from || !at || from === s.id) return; e.preventDefault(); moveSheet(from, at.id, at.after); }}
                      title="Drag up or down to reorder, or onto a figure to add this graph">
                      <SheetThumb sheet={s} shared={look} />
                      <div className="exp-meta">
                        {renaming === s.id ? (
                          <input autoFocus defaultValue={s.name} onClick={(e) => e.stopPropagation()} onBlur={(e) => { updateSheet(s.id, { name: e.target.value || s.name }); setRenaming(null); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
                        ) : <b>{s.name}</b>}
                        <span>{kindInfo.find((k) => k.kind === s.data.kind)?.title}, {nAnalyses(s) === 0 ? 'no analysis' : `${nAnalyses(s)} analys${nAnalyses(s) === 1 ? 'is' : 'es'}`}</span>
                      </div>
                      <span className="sheet-btns">
                        <button title="Duplicate" onClick={(e) => { e.stopPropagation(); duplicateSheet(s); }}><Icon name="copy" size={13} /></button>
                        <button title={picked.length > 1 && picked.includes(s.id) ? `Delete the ${picked.length} selected` : 'Delete'} onClick={(e) => { e.stopPropagation(); deleteSheets(picked.length > 1 && picked.includes(s.id) ? picked : [s.id]); }}><Icon name="trash" size={13} /></button>
                      </span>
                    </div>
                  ))}
                  <div className="side-head"><span>Figures</span><button className="side-add" title="New figure" onClick={addLayout}><Icon name="plus" size={12} /></button></div>
                  {layouts.length === 0 && <div className={`side-empty${dropFig === 'new' ? ' drop' : ''}`}
                    onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-tessera-sheet')) { e.preventDefault(); setDropFig('new'); } }} onDragLeave={() => setDropFig(null)}
                    onDrop={(e) => { setDropFig(null); const sid = e.dataTransfer.getData('application/x-tessera-sheet'); if (sid) { e.preventDefault(); addSheetToFigure(sid); } }}>Combine graphs, images and text into a journal-ready figure.<button className="link" onClick={addToFigure}>Start with this graph</button></div>}
                  {layouts.map((l) => (
                    <div key={l.id} className={`nav-item${layoutId === l.id ? ' current' : ''}${dropFig === l.id ? ' drop' : ''}`} onClick={() => { setLayoutId(l.id); setView('layout'); }}
                      onContextMenu={(e) => { e.preventDefault(); openContextMenu(e.clientX, e.clientY, [{ label: 'Open', onClick: () => { setLayoutId(l.id); setView('layout'); } }, { label: 'Delete figure', danger: true, onClick: () => deleteLayout(l.id) }]); }}
                      onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-tessera-sheet')) { e.preventDefault(); setDropFig(l.id); } }} onDragLeave={() => setDropFig(null)}
                      onDrop={(e) => { setDropFig(null); const sid = e.dataTransfer.getData('application/x-tessera-sheet'); if (sid) { e.preventDefault(); addSheetToFigure(sid, l.id); } }}>
                      <span className="kind"><Icon name="layout" size={14} /></span><span className="nm">{l.name}</span><span className="of">{l.items.filter((i) => i.type === 'graph').length === 1 ? '1 panel' : `${l.items.filter((i) => i.type === 'graph').length} panels`}</span>
                      <span className="sheet-btns"><button title="Delete figure" onClick={(e) => { e.stopPropagation(); deleteLayout(l.id); }}><Icon name="trash" size={13} /></button></span>
                    </div>
                  ))}
                </div>
              </nav>
            )}
            {sidebar && <Splitter onDrag={resizer(() => sideW, setSideW)} onReset={resetSideW} title="Drag to make the sidebar wider or narrower. Double-click for the usual width." />}

            <main className="main">
              {layout ? (
                <div className="view-anim" key={`fig:${layout.id}`}>
                  <LayoutView layout={layout} sheets={project.sheets} onChange={updateLayout} notify={notify}
                    onSheet={(id, patch) => updateSheet(id, patch)} onOpenSheet={(id) => go(id, 'graph')} />
                </div>
              ) : (
                <div className="exp-page view-anim" key={`exp:${sheet.id}`}>
                  <div className="exp-head">
                    <span className="exp-kind">{icon(sheet)} {kindInfo.find((k) => k.kind === sheet.data.kind)?.title}</span>
                    {renamingTitle
                      ? <input className="exp-title-in" autoFocus defaultValue={sheet.name} onBlur={(e) => { updateSheet(sheet.id, { name: e.target.value || sheet.name }); setRenamingTitle(false); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenamingTitle(false); }} />
                      : <h2 onDoubleClick={() => setRenamingTitle(true)} title="Double-click to rename">{sheet.name}</h2>}
                    {sheet.link && <span className="link-badge" title={sheet.link.path}>⟲ Linked to {sheet.link.path.split(/[\\/]/).pop()}<button className="link" onClick={() => updateSheet(sheet.id, { link: undefined })}>Unlink</button></span>}
                    <span style={{ flex: 1 }} />
                    <button className={`ghost${notesOpen ? ' on' : ''}`} onClick={() => setNotesOpen((v) => !v)} title="Notes for this experiment">Notes{sheet.notes?.trim() ? ' •' : ''}</button>
                    <button className="ghost" data-tour="figure" onClick={addToFigure} title="Place this graph in a multi-panel figure"><Icon name="layout" size={14} /> Add to figure</button>
                    <div className="pane-switch four" data-tour="layout" style={{ ['--i' as string]: ['split', 'stack', 'data', 'graph'].indexOf(pane) } as React.CSSProperties}>
                      <span className="seg-thumb" />
                      <button className={pane === 'split' ? 'on' : ''} onClick={() => setPaneExact('split')} title="Table and graph side by side (⌘1)"><svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeWidth="1.2"><rect x="1" y="1" width="14" height="12" rx="2" /><path d="M6 1v12" /></svg></button>
                      <button className={pane === 'stack' ? 'on' : ''} onClick={() => setPaneExact('stack')} title="Graph below the table (⌘4)"><svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeWidth="1.2"><rect x="1" y="1" width="14" height="12" rx="2" /><path d="M1 6h14" /></svg></button>
                      <button className={pane === 'data' ? 'on' : ''} onClick={() => setPane('data')} title="Table only (⌘2)"><Icon name="table" size={14} /></button>
                      <button className={pane === 'graph' ? 'on' : ''} onClick={() => setPane('graph')} title="Graph and results only (⌘3)"><Icon name="graph" size={14} /></button>
                    </div>
                  </div>
                  {notesOpen && (
                    <div className="exp-notes">
                      <textarea autoFocus placeholder="Protocol, animal IDs, what changed, what to check next… Saved with the project." value={sheet.notes ?? ''}
                        onChange={(e) => updateSheet(sheet.id, { notes: e.target.value })} />
                    </div>
                  )}
                  <div className={`exp-body pane-${pane}`} style={pane === 'split' ? { gridTemplateColumns: `min(${dataW}px, calc(100% - 360px)) 0 minmax(0, 1fr)` } : pane === 'stack' ? { gridTemplateRows: `${dataH}px 0 auto` } : undefined}>
                    {pane !== 'graph' && (
                      <section className="exp-data" data-tour="table">
                        <DataGrid data={sheet.data} excluded={sheet.excluded ?? []} onChange={(data, change) => updateSheet(sheet.id, (s) => applyTableChange(s, data, change))} onExcluded={(excluded) => updateSheet(sheet.id, { excluded })} />
                      </section>
                    )}
                    {pane === 'split' && <Splitter onDrag={resizer(() => Math.min(dataW, roomForData()), (v) => setDataW(Math.min(v, roomForData())))} onReset={resetDataW} title="Drag to give the table or the graph more room. Double-click for the usual size." />}
                    {pane === 'stack' && <Splitter dir="y" onDrag={resizer(() => dataH, setDataH)} onReset={resetDataH} title="Drag to make the table taller or shorter. Double-click for the usual size." />}
                    {pane !== 'data' && (
                      <section className="exp-right" style={{ ['--graph-h' as string]: `${graphH}px` }}>
                        <GraphView sheet={sheet} onGraph={(graph: GraphSpec) => updateSheet(sheet.id, { graph })} onSheet={(patch) => updateSheet(sheet.id, patch)} onRenameGroup={renameGroup} notify={notify}
                          onAnalyze={showAnalysis} inspectorSignal={inspectorSig} gallerySignal={gallerySig} textSignal={textSig} />
                        <Splitter dir="y" onDrag={resizer(() => graphH, setGraphH)} onReset={resetGraphH} title="Drag to give the graph or the results more room. Double-click for the usual size." />
                        <ResultCards sheet={sheet} running={running} open={cardOpen} setOpen={setCardOpen}
                          onChangeAnalysis={changeSlot} onMark={markSlot} onAdd={(a) => addSlot(a)} choosing={choosing === sheet.id} setChoosing={(on) => setChoosing(on ? sheet.id : null)} onReorder={(cardOrder) => updateSheet(sheet.id, { cardOrder })}
                          onRun={(id) => { lastRun.current[`${sheet.id}:${id}`] = ''; runSlot(sheet, id); }} />
                      </section>
                    )}
                  </div>
                </div>
              )}
              {consoleOpen && <Splitter dir="y" onDrag={resizer(() => consoleH, setConsoleH, -1)} onReset={resetConsoleH} title="Drag to make the console taller or shorter. Double-click for the usual size." />}
              {consoleOpen && <ConsolePanel entries={conEntries} busy={conBusy} sheetName={sheet.name} height={consoleH}
                onRun={(c) => runConsole(c)} onStop={() => restartConsole(true)} onRestart={() => restartConsole()} onClear={() => setConEntries([])} onClose={() => setConsoleOpen(false)}
                agent={{ on: !!agent?.on, clients: agent?.clients ?? 0 }} onAgent={() => setAgentOpen(true)} />}
            </main>
          </div>
          </Guard>
        </>
      )}

      <ContextMenuHost />
      <AskHost />
      <UpdateBanner notify={notify} quiet={screen !== 'home' || !!news || tourOn || newOpen || !!videoOpen || ackOpen} />
      {exportIds && <ExportMany sheets={project.sheets} latest={() => latest.current.sheets} initial={exportIds} title={fileName.replace(/\.[^.]+$/, '')} rReady={!!rInfo?.ready} onClose={() => setExportIds(null)} />}
      {news && <WhatsNew {...news} onGuide={() => window.open(GUIDE_URL, '_blank')} onClose={() => setNews(null)} />}
      {tourOn && <Tour onClose={() => { setTourOn(false); markTourSeen(); }} onVideo={() => setVideoOpen('intro')} />}
      {videoOpen && <VideoDialog which={videoOpen} onClose={() => setVideoOpen(false)} />}
      {/* on Home, a spoken request goes to the experiment that was open last */}
      <VoiceBar sheet={sheet} experiments={project.sheets.map((x) => ({ id: x.id, name: x.name }))} undo={undo} place={voiceSpot} hidden={!voiceOn} run={async (st, later) => {
        await tick(); lastPush.current = later ? Date.now() : 0; // one sentence is one step for Undo
        if (st.kind === 'command') { const c = commandsRef.current.find((x) => x.id === st.id); if (!c) throw new Error('That is not possible here'); c.run(); }
        else {           // in a figure: the graph that is being edited there, or "the bars of panel B"; the figure stays open
          const fig = layoutId ? (projectRef.current.layouts ?? []).find((l) => l.id === layoutId) : undefined, letter = /\b(?:(?:in|of|on|for) )?(?:the )?panel ([a-h])\b/i.exec(st.text), editing = document.querySelector<HTMLElement>('.edit-panel')?.dataset.sheet;
          const item = fig && letter ? fig.items.find((i) => i.type === 'graph' && (i.label ?? autoLetterOf(fig, i)).toLowerCase() === letter[1].toLowerCase()) : undefined, inFigure = item?.sheetId ?? (fig ? editing : undefined);
          if (letter && fig && !item) throw new Error(`There is no panel ${letter[1].toUpperCase()} in this figure`);
          const s = projectRef.current.sheets.find((x) => x.id === (inFigure ?? currentRef.current)) ?? projectRef.current.sheets[0];
          if (!inFigure) { setScreen('project'); setLayoutId(null); if (pane === 'data') setPane('split'); }
          doInWords(s, letter && item ? st.text.replace(letter[0], ' ') : st.text, later); await wordsDone.current;
        }
        await tick(); lastPush.current = Date.now(); // the result of a test that arrives now belongs to this step
      }} />
      <CommandBar open={cmdOpen} onClose={() => setCmdOpen(false)} commands={commands} dynamic={dynamic} />
      {tplOpen && (
        <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setTplOpen(false); }}>
          <div className="modal tpl-modal" onClick={(e) => e.stopPropagation()}>
            <h3>New experiment</h3>
            <div className="tpl-grid small">
              <button className="tpl blank" onClick={() => { setTplOpen(false); setNewOpen(true); }}><div className="thumb blank-thumb"><Icon name="plus" size={24} /></div><b>Start from scratch…</b><span>Describe your experiment</span></button>
              {templates.map((t) => <button key={t.id} className="tpl" onClick={() => startTemplate(t.make(), false)}><div className="thumb"><GraphSVG sheet={t.make()} forExport /></div><b>{t.title}</b><span>{t.blurb}</span></button>)}
            </div>
            <div className="wbtns"><button onClick={() => setTplOpen(false)}>Cancel</button></div>
          </div>
        </div>
      )}
      {importOpen && <ImportDialog dropped={droppedFile} onCreate={async (name, data, link) => { const s = newSheet(name, data, data.kind === 'multivar' ? undefined : 'Y axis title'); if (link) { s.link = link; (desktop() as any)?.linkWatch?.(link.path); } if (freshNext.current) { if (!await startFresh([s])) return; setCurrentId(s.id); notify(`Imported “${name}”`); return; } commit((p) => withSheets(p, [s])); go(s.id, 'data'); notify(`Imported “${name}”`); }} onClose={() => { setImportOpen(false); setDroppedFile(null); setTimeout(() => { freshNext.current = false; }, 0); }} />}
      {newOpen && <NewTableDialog onCreate={addSheet} onClose={() => { setNewOpen(false); freshNext.current = false; }} />}
      {tool === 'power' && <PowerDialog onClose={() => setTool(null)} />}
      {tool === 'adjust' && <AdjustDialog project={project} onClose={() => setTool(null)} />}
      {tool === 'methods' && <MethodsDialog project={project} rVersion={rInfo?.r_version} onClose={() => setTool(null)} />}
      {agentOpen && <AgentDialog state={agent} onChange={setAgent} onClose={() => setAgentOpen(false)} />}
      {simOpen && <SimulateDialog onCreate={addSimulated} onClose={() => setSimOpen(false)} />}
      {process && <ProcessDialog kind={process} sheet={sheet} onCreate={addDerived} onExclude={(keys) => { updateSheet(sheet.id, { excluded: Array.from(new Set([...(sheet.excluded ?? []), ...keys])) }); notify(`${keys.length} value(s) excluded`); }} onClose={() => setProcess(null)} />}
      {ackOpen && <Acknowledgements onClose={() => setAckOpen(false)} />}
      {effects.ask && <div className="slow-ask" role="alertdialog" aria-label="Tessera is running slowly"><div><b>Tessera is running slowly on this computer</b><span>Switching off the visual effects makes it faster. Your graphs and results stay the same.</span></div><button onClick={() => effects.set(false)}>Keep effects</button><button className="primary" onClick={() => setLessEffects(true)}>Switch off</button></div>}
      {toast && <div className="toast">{toast}{toastAct && <button className="toast-act" onClick={() => { setToast(null); toastAct.run(); }}>{toastAct.label}</button>}</div>}
    </div>
    </CodeModeContext.Provider>
  );
}
