// The graph canvas. Formatting lives in a floating glass inspector that slides in when you click part of the
// graph (or press Format), and export options sit in a menu until needed.
import { useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMenuClose } from './menuClose';
import { createPortal } from 'react-dom';
import { openContextMenu, key, type MenuItem } from './ContextMenu';
import { renameRow, seriesNames } from '../model/extract';
import { applyTableChange } from '../model/tableChange';
import { editAt } from '../graph/frame';
import { valuesNotShown } from '../model/unseen';
import { groupColor, paletteColors } from '../palettes';
import { journalStyle, undoJournalStyle } from './FormatPanel';
import { Splitter, resizer, useStoredSize } from './Splitter';
import GraphSVG, { graphSize, type EditTarget } from '../graph/GraphSVG';
import FormatPanel, { newNote } from './FormatPanel';
import LookPanel from './LookPanel';
import { HOW_TO_ZOOM, usePinchZoom, ZOOM_MAX } from '../pinch';
import { after, before, drawBrackets, type Before } from '../graph/morph';
import Icon from './Icon';
import type { GraphSpec, Selection, Sheet } from '../types';
import { copyGraph, fileProblem, exportPDF, exportPNG, exportSheetTIFF, exportSVG, exportRCode, setExportRCode, saveScriptsBeside } from '../export';
import { graphFiles, fileSafe } from '../model/rscript';
import { moveOnGraph, addView, copiedFormat, copyFormat, pasteFormat, removeView, renameView, switchView, viewList } from '../model/views';
import CodeBox, { runR, useCodeMode } from './CodeBox';
import { marksToComparisons } from '../model/rcode';
import { graphCode, graphInches } from '../model/rscript';

interface Props {
  sheet: Sheet;
  onGraph: (g: GraphSpec) => void;
  onSheet: (patch: Partial<Sheet>) => void;
  onRenameGroup: (index: number, name: string) => void;
  notify: (msg: string) => void;
  /** open the inspector from outside (command bar) */
  /** goes down to the results */
  onAnalyze?: () => void;
  inspectorSignal?: number;
  gallerySignal?: number;
  textSignal?: number;
}

/** the zoom at which the graph and its white paper fit inside the canvas (canvas padding 40 px a side, paper 18 px) */
function fitZoom(c: HTMLElement, sz: { width: number; height: number }) {
  // 40 px of canvas padding on each side plus the paper's own 18 px margin
  return Math.min((c.clientWidth - 120) / sz.width, (c.clientHeight - 120) / sz.height);
}

/** the largest a graph is drawn on the screen by itself (100% is its printed size) */
const MAX_FIT = 1.8;

export default function GraphView({ sheet, onGraph, onSheet, onRenameGroup, notify, onAnalyze, inspectorSignal = 0, gallerySignal = 0, textSignal = 0 }: Props) {
  const codeMode = useCodeMode();
  const [codePanel, setCodePanel] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [zoom, setZoom] = useState(1.1);
  const canvasRef = useRef<HTMLDivElement>(null);
  // another type of graph: the old shapes stretch into the new ones (graph/morph.ts). The old graph is read here, while it still stands on the canvas.
  const live = () => canvasRef.current?.querySelector<SVGSVGElement>('.paper > svg:not([data-ghost])');
  const g0 = sheet.graph, kindOf = [g0.type, g0.showPoints, g0.stack, g0.horizontal, g0.pairedMean, g0.mvPlot, g0.donut, g0.stacked, g0.percent].join(), whose = `${sheet.id}:${sheet.viewIndex ?? 0}`;
  const shape = useRef<{ whose: string; kind: string; old: Before | null; brackets: number }>({ whose, kind: kindOf, old: null, brackets: -1 });
  if (shape.current.whose !== whose) shape.current = { whose, kind: kindOf, old: null, brackets: -1 };
  else if (shape.current.kind !== kindOf) shape.current = { ...shape.current, kind: kindOf, old: before(live()) };
  useLayoutEffect(() => { const s = shape.current; if (s.old) { after(live(), s.old); s.old = null; } }, [kindOf, whose]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { const s = shape.current, n = live()?.querySelectorAll('[data-sig]').length ?? 0; if (s.brackets === 0 && n > 0) drawBrackets(live()); s.brackets = n; });
  const manualZoom = useRef(false);
  const fit = () => {
    const c = canvasRef.current; if (!c) return;
    let sz = { width: 400, height: 300 };
    try { sz = graphSize(sheet); } catch { /* keep default */ }
    const z = fitZoom(c, sz);
    setZoom(Math.max(0.3, Math.min(MAX_FIT, Math.floor(z * 20) / 20)));
  };
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [dpi, setDpi] = useState(300);
  const [gallery, setGallery] = useState(false);
  const [inspector, setInspector0] = useState(false);
  const setInspector = (v: boolean | ((o: boolean) => boolean)) => { setGallery(false); setInspector0(v); }; // Format and Graph type share the place beside the graph
  const openLooks = () => { window.clearTimeout(opening.current); setSelection(null); setGallery(true); };
  const beside = inspector || gallery;
  const [inspW, setInspW, resetInspW] = useStoredSize('tessera.inspectorW', 330, 270, 620);
  usePinchZoom(canvasRef, zoom, setZoom, () => { manualZoom.current = true; });
  // keep the graph fitted when the space around it changes (panels resized), unless the user zoomed by hand
  useEffect(() => {
    const c = canvasRef.current; if (!c || typeof ResizeObserver === 'undefined') return;
    let t = 0;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(() => { if (manualZoom.current) return; try { const sz = graphSize(sheet); const z = fitZoom(c, sz); setZoom(Math.max(0.3, Math.min(MAX_FIT, Math.floor(z * 20) / 20))); } catch { /* ignore */ } }, 60); });
    ro.observe(c);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [sheet]);
  // the graph fills the space it has when it is opened: smaller in a small window, larger on a large screen
  useEffect(() => { const t = setTimeout(() => { const c = canvasRef.current; if (!c) return; try { fit(); } catch { /* ignore */ } }, 0); return () => clearTimeout(t); }, [sheet.id, beside]); // eslint-disable-line react-hooks/exhaustive-deps
  // the format panel sits beside the graph (never over it) unless the user pops it out and drags it somewhere
  const [floatAt, setFloatAt] = useState<{ x: number; y: number } | null>(() => { try { const t = localStorage.getItem('tessera.inspectorFloat'); return t ? JSON.parse(t) : null; } catch { return null; } });
  useEffect(() => { try { localStorage.setItem('tessera.inspectorFloat', JSON.stringify(floatAt)); } catch { /* ignore */ } }, [floatAt]);
  const dragPanel = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const box = (e.currentTarget.closest('.inspector') as HTMLElement).getBoundingClientRect();
    const host = (e.currentTarget.closest('.graph-view') as HTMLElement).getBoundingClientRect();
    const ox = e.clientX - box.left, oy = e.clientY - box.top;
    const move = (ev: PointerEvent) => setFloatAt({ x: Math.max(0, Math.min(host.width - 120, ev.clientX - host.left - ox)), y: Math.max(0, Math.min(host.height - 60, ev.clientY - host.top - oy)) });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    if (!floatAt) setFloatAt({ x: box.left - host.left, y: box.top - host.top });
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  // scrolling the page would leave the typing field behind: the text is saved and the field closes
  useEffect(() => {
    if (!editing) return;
    // only when the picture really moved: the end of a scroll from just before the click must not close the field
    const at = () => { const r = document.querySelector('.canvas .paper')?.getBoundingClientRect(); return r ? [r.left, r.top] : null; };
    const from = at();
    const away = (e: Event) => { if ((e.target as HTMLElement).classList?.contains('inline-edit')) return; const now = at(); if (!from || !now || Math.hypot(now[0] - from[0], now[1] - from[1]) > 3) inputRef.current?.blur(); };
    window.addEventListener('scroll', away, true); return () => window.removeEventListener('scroll', away, true);
  }, [editing]);
  const unseen = useMemo(() => valuesNotShown(sheet), [sheet]);
  const [exportMenu, setExportMenu] = useState(false);
  useMenuClose(exportMenu, () => setExportMenu(false));
  const [exportLeft, setExportLeft] = useState(false); // open the menu to the right when the button is near the left edge
  const [rWanted, setRWanted] = useState(false);
  const [runSig, setRunSig] = useState(0);
  const [renamingView, setRenamingView] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setSelection(null); setEditing(null); }, [sheet.id]);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  useEffect(() => { if (inspectorSignal) setInspector(true); }, [inspectorSignal]);
  useEffect(() => { if (gallerySignal) openLooks(); }, [gallerySignal]);

  // a new text goes where it was asked for (right-click → Add text here) or in a free spot near the top, and opens for typing
  const [editNote, setEditNote] = useState<string | null>(null);
  const addText = (at?: { x: number; y: number }) => {
    const notes = sheet.graph.notes ?? [];
    let x = 0.5, y = 0.07;
    if (at) { x = Math.min(0.97, Math.max(0.03, at.x)); y = Math.min(0.97, Math.max(0.03, at.y)); }
    else while (notes.some((m) => Math.abs(m.x - x) < 0.15 && Math.abs(m.y - y) < 0.045) && y < 0.9) y += 0.06;
    const n = { ...newNote('Text', x, y) };
    onGraph({ ...sheet.graph, notes: [...notes, n] });
    setSelection({ kind: 'note', id: n.id }); setInspector(true); setEditNote(n.id);
  };
  // Escape closes the graph types, like a menu
  useEffect(() => {
    if (!gallery) return;
    const f = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.modal-bg, .dropmenu, .ctx-menu, .cmd-bg, .inline-edit')) return; const a = document.activeElement?.tagName; if (a === 'INPUT' || a === 'TEXTAREA' || a === 'SELECT') return; setGallery(false); setInspector0(false); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [gallery]);
  // open the inline editor on a text once it is drawn
  useEffect(() => {
    if (!editNote) return;
    const t = setTimeout(() => {
      const el = canvasRef.current?.querySelector(`[data-note="${editNote}"]`) as SVGGraphicsElement | null;
      const n = (sheet.graph.notes ?? []).find((m) => m.id === editNote);
      if (el && n) { const r = el.getBoundingClientRect(); setEditing({ key: `note:${n.id}`, x: r.left, y: r.top, w: Math.max(140, r.width + 40), value: n.text }); }
      setEditNote(null);
    }, 60);
    return () => clearTimeout(t);
  }, [editNote, sheet.graph.notes]);
  const deleteNote = (id: string) => { onGraph({ ...sheet.graph, notes: (sheet.graph.notes ?? []).filter((m) => m.id !== id) }); setSelection(null); };
  // Delete or Backspace removes the selected text; Escape lets go of the selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || a.isContentEditable)) return;
      if (!selection) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.kind === 'note') { e.preventDefault(); deleteNote(selection.id); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.kind === 'bar') { e.preventDefault(); const o = { ...(sheet.graph.barOverrides ?? {}) }; delete o[`${selection.group}:${selection.row}`]; onGraph({ ...sheet.graph, barOverrides: o }); }
      else if (e.key === 'Escape') setSelection(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const selRef = useRef<Selection>(null);
  selRef.current = selection;
  useEffect(() => { if (textSignal) addText(); }, [textSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  // a right-click only selects: opening the Format panel would move the graph away from under the menu
  const quiet = useRef(false);
  // with the panel closed, wait a moment before opening it: the graph moves when it opens, and the second click of a double-click would miss
  const opening = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(opening.current), []);
  const select = (s: Selection) => { setSelection(s); selRef.current = s; if (s && !quiet.current && (!inspector || gallery)) { window.clearTimeout(opening.current); opening.current = window.setTimeout(() => setInspector(true), 280); } };
  const commitEdit = (value: string) => {
    if (!editing) return;
    const named = editing.key.startsWith('group:') || editing.key.startsWith('row:');
    if (value === editing.value || (named && !value.trim())) { setEditing(null); return; } // a group or a row keeps a name
    if (editing.key.startsWith('row:')) onSheet?.(applyTableChange(sheet, renameRow(sheet.data, Number(editing.key.slice(4)), value)));
    else if (editing.key.startsWith('group:')) onRenameGroup(Number(editing.key.split(':')[1]), value);
    else if (editing.key.startsWith('note:')) { const id = editing.key.slice(5); onGraph({ ...sheet.graph, notes: (sheet.graph.notes ?? []).flatMap((n) => (n.id !== id ? [n] : value.trim() ? [{ ...n, text: value }] : [])) }); }
    else onGraph({ ...sheet.graph, [editing.key]: value });
    setEditing(null);
  };
  const [withR, setWithR] = useState(exportRCode());
  const run = async (f: () => Promise<unknown>, what: string) => {
    setExportMenu(false);
    try {
      const r = await f();
      if (!r) return;
      // the R script that reproduces the graph goes next to it, under the same name
      const base = typeof r === 'string' ? r.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '') : fileSafe(sheet.name);
      const saved = withR ? await saveScriptsBeside(r, graphFiles(sheet, base)) : null;
      notify(saved ? `${what} saved, with its data and ${base}.R to reproduce it in R` : `${what} saved`);
    } catch (e) { notify(`Export failed: ${fileProblem(e)}.`); }
  };
  // ---------------------------------------------------------------- right-click (two-finger click) menus
  const menuAt = useRef({ x: 0, y: 0 });
  const pickColor = (initial: string, done: (c: string) => void) => {
    const inp = document.createElement('input'); inp.type = 'color'; inp.value = initial;
    inp.style.cssText = `position:fixed;left:${menuAt.current.x}px;top:${menuAt.current.y}px;width:1px;height:1px;opacity:0;pointer-events:none`; document.body.appendChild(inp);
    inp.addEventListener('input', () => done(inp.value)); inp.addEventListener('change', () => { done(inp.value); inp.remove(); });
    inp.addEventListener('blur', () => setTimeout(() => inp.remove(), 300));
    inp.click();
  };
  const onContextMenu = (e: React.MouseEvent) => { quiet.current = true; menuAt.current = { x: e.clientX, y: e.clientY }; try { graphMenu(e); } finally { quiet.current = false; } };
  const graphMenu = (e: React.MouseEvent) => {
    if (sheet.graph.rPlot?.on && sheet.graph.rPlot.image) {
      e.preventDefault(); e.stopPropagation();
      openContextMenu(e.clientX, e.clientY, [{ label: "Use Tessera's graph instead of R's version", onClick: () => { const r = sheet.graph.rPlot!; onGraph({ ...sheet.graph, rPlot: { ...r, on: false } }); } }]);
      return;
    }
    e.preventDefault(); e.stopPropagation();
    const g = sheet.graph;
    const names = seriesNames(sheet.data);
    const t = e.target as Element;
    const svg = canvasRef.current?.querySelector('.paper svg') as SVGSVGElement | null;
    const box = svg?.getBoundingClientRect();
    const here = box && box.width ? { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height } : undefined;
    const swatches = [...new Set([...paletteColors(g.palette).slice(0, 8), '#1a1a1a', '#7f7f7f', '#bfbfbf', '#ffffff'])];
    const setStyle = (name: string, patch: object) => onGraph({ ...g, seriesStyle: { ...g.seriesStyle, [name]: { ...(g.seriesStyle?.[name] ?? {}), ...patch } } });
    const setBar = (k: string, patch: object | null) => { const all = { ...(g.barOverrides ?? {}) }; if (patch === null) delete all[k]; else all[k] = { ...(all[k] ?? {}), ...patch }; onGraph({ ...g, barOverrides: all }); };
    const open = (s: Selection) => { select(s); setInspector(true); };
    const common: MenuItem[] = [
      { label: 'Add text here', onClick: () => addText(here) },
      { label: 'Change graph type…', onClick: openLooks },
      { label: 'Format graph…', onClick: () => { setSelection(null); setInspector(true); } },
      g.beforeJournal ? { label: 'Journal style', checked: true, onClick: () => onGraph(undoJournalStyle(g)) } : { label: 'Journal style', checked: false, onClick: () => onGraph(journalStyle(g)) },
      'sep',
      { label: 'Copy graph as picture', shortcut: key('⇧⌘C'), onClick: () => { copyGraph(sheet).then(() => notify('Graph copied — paste it into PowerPoint, Keynote or Word')).catch((er) => notify(String(er))); } },
      { label: 'Export', submenu: [
        { label: 'PDF (vector, for journals)', onClick: () => run(() => exportPDF(sheet), 'PDF') },
        { label: 'SVG (vector)', onClick: () => run(() => exportSVG(sheet), 'SVG') },
        { label: `PNG, ${dpi} dpi`, onClick: () => run(() => exportPNG(sheet, dpi), 'PNG') },
        { label: `TIFF, ${dpi} dpi`, onClick: () => run(() => exportSheetTIFF(sheet, dpi), 'TIFF') }
      ] },
      { label: 'Copy formatting', onClick: () => { copyFormat(g); notify('Formatting copied — open another graph and paste it'); } },
      { label: 'Paste formatting', disabled: !copiedFormat(), onClick: () => { const f = copiedFormat(); if (f) { onGraph(pasteFormat(sheet, f)); notify('Formatting pasted'); } } }
    ];
    const dataSetItems = (gi: number): MenuItem[] => {
      const name = names[gi] ?? '';
      const col = groupColor(g.palette, g.colorOverrides, name, gi);
      return [
        { swatches, label: `Colour of ${name}`, current: col, onPick: (c) => onGraph({ ...g, colorOverrides: { ...g.colorOverrides, [name]: c } }), onCustom: () => pickColor(col, (c) => onGraph({ ...sheet.graph, colorOverrides: { ...sheet.graph.colorOverrides, [name]: c } })) },
        { label: 'Format entire data set…', onClick: () => open({ kind: 'group', index: gi }) },
        { label: 'Format all data sets…', onClick: () => { setSelection(null); setInspector(true); } },
        { label: 'Use palette colour', disabled: !g.colorOverrides[name], onClick: () => { const o = { ...g.colorOverrides }; delete o[name]; onGraph({ ...g, colorOverrides: o }); } },
        ...(!['column', 'grouped', 'nested', 'xy', 'survival'].includes(sheet.data.kind) ? [] : [{ label: 'Hide this data set', onClick: () => setStyle(name, { hidden: true }) }]),
        ...(names.some((n) => g.seriesStyle?.[n]?.hidden) ? [{ label: 'Show all data sets', onClick: () => onGraph({ ...g, seriesStyle: Object.fromEntries(Object.entries(g.seriesStyle ?? {}).map(([k, v]) => [k, { ...v, hidden: false }])) }) }] : [])
      ];
    };
    const short: MenuItem[] = [common[0], common[1], 'sep', common[5], common[6]];
    let items: MenuItem[];
    const barEl = t.closest('[data-bar]'), ptEl = t.closest('[data-point]'), noteEl = t.closest('[data-note]');
    if (noteEl) {
      const id = noteEl.getAttribute('data-note')!;
      const n = (g.notes ?? []).find((m) => m.id === id);
      select({ kind: 'note', id });
      const setN = (p: object) => onGraph({ ...g, notes: (g.notes ?? []).map((m) => (m.id === id ? { ...m, ...p } : m)) });
      items = [
        { heading: 'Text' },
        { label: 'Edit text', onClick: () => setEditNote(id) },
        { label: 'Bold', checked: !!n?.bold, onClick: () => setN({ bold: !n?.bold }) },
        { label: 'Italic', checked: !!n?.italic, onClick: () => setN({ italic: !n?.italic }) },
        { label: 'Bigger', onClick: () => setN({ size: Math.min(3, (n?.size ?? 1) + 0.15) }) },
        { label: 'Smaller', onClick: () => setN({ size: Math.max(0.5, (n?.size ?? 1) - 0.15) }) },
        { swatches: ['#1a1a1a', '#7f7f7f', '#c9433a', '#2f6fdb', '#2e9d5b', '#b7791f', '#6e5bff'], label: 'Colour', current: n?.color ?? '#1a1a1a', onPick: (c) => setN({ color: c }), onCustom: () => pickColor(n?.color ?? '#1a1a1a', (c) => onGraph({ ...sheet.graph, notes: (sheet.graph.notes ?? []).map((m) => (m.id === id ? { ...m, color: c } : m)) })) },
        { label: 'Duplicate', onClick: () => { if (n) { const d = { ...n, id: newNote().id, y: Math.min(0.95, n.y + 0.06) }; onGraph({ ...g, notes: [...(g.notes ?? []), d] }); select({ kind: 'note', id: d.id }); } } },
        { label: 'Format text…', onClick: () => open({ kind: 'note', id }) },
        'sep',
        { label: 'Delete text', shortcut: '⌫', danger: true, onClick: () => deleteNote(id) }
      ];
    } else if (ptEl && sheet.data.kind === 'column') {
      const [gi, row] = ptEl.getAttribute('data-point')!.split(':').map(Number);
      const exKey = `${gi}:${row}`;
      // with the whole data set selected (first click), right-click acts on the data set first
      const prev = selRef.current;
      const setFirst = prev?.kind === 'group' && prev.index === gi;
      if (!setFirst) select({ kind: 'point', group: gi, row });
      const ov = g.pointOverrides?.[exKey];
      const pointPart: MenuItem[] = [
        { heading: `Only this point: ${names[gi]}, row ${row + 1}` },
        { label: 'Format this point…', onClick: () => open({ kind: 'point', group: gi, row }) },
        { swatches, label: 'Colour of this point only', current: ov?.color, onPick: (c) => onGraph({ ...g, pointOverrides: { ...(g.pointOverrides ?? {}), [exKey]: { ...(ov ?? {}), color: c } } }) },
        { label: 'Reset this point', disabled: !ov, onClick: () => { const o = { ...(g.pointOverrides ?? {}) }; delete o[exKey]; onGraph({ ...g, pointOverrides: o }); } }
      ];
      const setPart: MenuItem[] = [{ heading: `Whole data set: ${names[gi]}` }, ...dataSetItems(gi)];
      items = setFirst ? [...setPart, 'sep', ...pointPart, 'sep', ...short] : [...pointPart, 'sep', ...setPart, 'sep', ...short];
    } else if (barEl) {
      const [gi, row] = barEl.getAttribute('data-bar')!.split(':').map(Number);
      const k = `${gi}:${row}`;
      const bo = g.barOverrides?.[k];
      const rowName = sheet.data.kind === 'grouped' ? sheet.data.rows[row] : null;
      const cur = bo?.fill ?? groupColor(g.palette, g.colorOverrides, names[gi] ?? '', gi);
      const prevSel = selRef.current;
      const setFirstBar = prevSel?.kind === 'group' && prevSel.index === gi;
      if (!setFirstBar) select({ kind: 'bar', group: gi, row });
      const filled = ['bar', 'box', 'violin'].includes(g.type); // patterns and outlines need an area
      const barPart: MenuItem[] = [
        { heading: `Only this bar: ${names[gi]}${rowName ? `, ${rowName}` : ''}` },
        { label: 'Format this bar…', onClick: () => open({ kind: 'bar', group: gi, row }) },
        { swatches, label: 'Colour of this bar only', current: cur, onPick: (c) => setBar(k, { fill: c }), onCustom: () => pickColor(cur, (c) => { const all = { ...(sheet.graph.barOverrides ?? {}) }; all[k] = { ...(all[k] ?? {}), fill: c }; onGraph({ ...sheet.graph, barOverrides: all }); }) },
        ...(!filled ? [] : [{ label: 'Pattern', submenu: (['none', 'diagonal', 'diagonal-back', 'cross', 'horizontal', 'vertical', 'dots'] as const).map((pk) => ({ label: pk === 'none' ? 'None' : pk === 'diagonal-back' ? 'Diagonal (other way)' : pk[0].toUpperCase() + pk.slice(1), checked: (bo?.pattern ?? 'none') === pk, onClick: () => setBar(k, { pattern: pk === 'none' ? undefined : pk }) })) }]),
        { label: 'Point shape', submenu: (['circle', 'square', 'triangle', 'diamond', 'triangle-down', 'hexagon', 'star', 'cross', 'plus', 'circle-open', 'square-open', 'triangle-open', 'diamond-open'] as const).map((sh) => ({ label: sh.replace('-open', ' (open)').replace('-', ' ').replace(/^./, (c) => c.toUpperCase()), checked: bo?.pointShape === sh, onClick: () => setBar(k, { pointShape: sh }) })) },
        { swatches, label: 'Point colour of this bar', current: bo?.pointColor, onPick: (c) => setBar(k, { pointColor: c }) },
        ...(!filled ? [] : [{ label: 'Outline only', checked: !!bo?.outline, onClick: () => setBar(k, { outline: bo?.outline ? undefined : true }) }]),
        { label: 'Reset this bar', disabled: !bo, onClick: () => setBar(k, null) }
      ];
      const setPartBar: MenuItem[] = [{ heading: `Whole data set: ${names[gi]}` }, ...dataSetItems(gi)];
      items = setFirstBar ? [...setPartBar, 'sep', ...barPart, 'sep', ...short] : [...barPart, 'sep', ...setPartBar, 'sep', ...short];
    } else {
      // axes, titles, legend, significance marks: let the part select itself, then offer what fits it
      // (a text would open for typing with a click, so it is looked up instead)
      const text = t.closest('[data-edit]'), tk = text?.getAttribute('data-edit') as EditTarget['key'] | undefined;
      if (tk) select(tk === 'title' ? { kind: 'title' } : { kind: tk === 'yTitle' || tk === 'y2Title' ? 'yaxis' : 'xaxis' });
      else t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
      const s = selRef.current;
      if (s?.kind === 'xaxis' || s?.kind === 'yaxis') {
        const y = s.kind === 'yaxis';
        items = [
          { heading: y ? 'Y axis' : 'X axis' },
          { label: 'Format axis…', onClick: () => open(s) },
          ...(text && tk && /^(row|group):/.test(tk) ? [{ label: `Rename “${text.textContent}”`, onClick: () => { const [w, k] = tk.split(':'); setEditing(editAt(text.querySelector('text')!, tk, (w === 'group' ? seriesNames(sheet.data) : 'rows' in sheet.data && Array.isArray(sheet.data.rows) ? sheet.data.rows as string[] : [])[Number(k)] ?? '')); } }] : []),
          { label: 'Edit axis title', onClick: () => { const k = tk === 'y2Title' ? tk : y ? 'yTitle' : 'xTitle'; setEditing(editAt(canvasRef.current?.querySelector(`.paper svg [data-edit="${k}"] text`) ?? t, k, g[k] ?? '')); } },
          ...(y ? [{ label: 'Automatic range', disabled: g.yMin === null && g.yMax === null, onClick: () => onGraph({ ...g, yMin: null, yMax: null, yTick: null }) }] : []),
          ...(!y && 'xLabelAngle' in g ? [{ label: 'Angle of labels', submenu: ([0, 45, 90] as const).map((a) => ({ label: `${a}°`, checked: g.xLabelAngle === a, onClick: () => onGraph({ ...g, xLabelAngle: a }) })) }] : []),
          'sep', ...common
        ];
      } else if (s?.kind === 'title') {
        items = [{ heading: 'Title' }, { label: 'Edit title', onClick: () => setEditing(editAt(t, 'title', g.title)) }, { label: 'Remove title', danger: true, onClick: () => onGraph({ ...g, title: '' }) }, 'sep', ...common];
      } else if (s?.kind === 'legend' || (s?.kind === 'group' && t.closest('[data-legend]'))) {
        items = [{ heading: 'Legend' }, { label: 'Format legend…', onClick: () => open({ kind: 'legend' }) }, { label: 'Hide legend', onClick: () => onGraph({ ...g, showLegend: false }) }, ...(s.kind === 'group' ? ['sep' as const, { heading: `Data set: ${names[s.index]}` }, ...dataSetItems(s.index)] : []), 'sep', ...common];
      } else if (s?.kind === 'group') {
        items = [{ heading: `Data set: ${names[s.index]}` }, ...dataSetItems(s.index), 'sep', ...common];
      } else if (s?.kind === 'sig') {
        const pair = t.closest('[data-sig]')?.getAttribute('data-sig');
        items = [{ heading: 'Significance' }, ...(pair ? [{ label: 'Hide this bracket', onClick: () => onGraph({ ...g, sigHide: [...(g.sigHide ?? []), pair] }) }] : []), ...(g.sigHide?.length ? [{ label: `Show hidden brackets (${g.sigHide.length})`, onClick: () => onGraph({ ...g, sigHide: undefined }) }] : []), { label: 'Format brackets and stars…', onClick: () => open({ kind: 'sig' }) }, { label: 'Show “ns”', checked: g.showNs, onClick: () => onGraph({ ...g, showNs: !g.showNs }) }, { label: 'Hide significance', onClick: () => onGraph({ ...g, showSig: false }) }, 'sep', ...common];
      } else {
        items = [
          ...common.slice(0, 4),
          // only where the graph has them
          ...((!['column', 'nested'].includes(sheet.data.kind) || ['histogram', 'qq'].includes(g.type)) && g.type !== 'heatmap' && sheet.result?.analysis !== 'correlation_matrix' ? [{ label: 'Show legend', checked: g.showLegend, onClick: () => onGraph({ ...g, showLegend: !g.showLegend }) }] : []),
          ...((['column', 'nested', 'grouped'].includes(sheet.data.kind) && !['histogram', 'qq', 'heatmap', 'raster'].includes(g.type) && (g.stack ?? 'none') === 'none') || sheet.data.kind === 'survival' ? [{ label: 'Show significance', checked: g.showSig, onClick: () => onGraph({ ...g, showSig: !g.showSig }) }] : []),
          ...common.slice(4)
        ];
      }
    }
    openContextMenu(e.clientX, e.clientY, items);
  };

  const saveRScriptOnly = async () => {
    const files = graphFiles(sheet, fileSafe(sheet.name));
    const d = (window as unknown as { tessera?: { saveFile: (o: object) => Promise<string | null> } }).tessera;
    if (d) { const r = await d.saveFile({ defaultName: files[0].name, content: files[0].content, filters: [{ name: 'R script', extensions: ['R'] }] }); if (r) { await saveScriptsBeside(r, files.slice(1)); notify('R script saved, with its data file'); } }
    else { await saveScriptsBeside(null, files); notify('R script and data downloaded'); }
  };
  // the R code that redraws this graph exactly as Tessera does (when it can), and the picture size it draws at
  // two versions: a short one in ordinary ggplot2, and a long one that copies Tessera's picture exactly
  const [codeStyle, setCodeStyle0] = useState<'short' | 'exact'>(() => { try { return localStorage.getItem('tessera.codeStyle') === 'short' ? 'short' : 'exact'; } catch { return 'exact'; } });
  const rShort = useMemo(() => (codeMode.on && codePanel ? graphCode(sheet, 'short') : null), [codeMode.on, codePanel, sheet]);
  const rExact = useMemo(() => (codeMode.on && codePanel ? graphCode(sheet, 'exact') : null), [codeMode.on, codePanel, sheet]);
  // while R draws the graph, the panel shows the code that drew it
  const wantStyle = sheet.graph.rPlot?.on && sheet.graph.rPlot.image ? sheet.graph.rPlot.style ?? 'exact' : codeStyle;
  const style: 'short' | 'exact' = rShort ? wantStyle : 'exact';
  const rCode = (style === 'short' ? rShort : rExact) ?? '';
  const rSize = graphInches(sheet);
  const setCodeStyle = (v: 'short' | 'exact') => {
    setCodeStyle0(v); try { localStorage.setItem('tessera.codeStyle', v); } catch { /* ignore */ }
    const p = sheet.graph.rPlot;
    if (!p?.on || !p.image || (p.style ?? 'exact') === v) return;
    if (p.auto === false) { setRWanted(false); onGraph({ ...sheet.graph, rPlot: { ...p, on: false } }); } // edited code belongs to the other version
    else onGraph({ ...sheet.graph, rPlot: { ...p, style: v } }); // redrawn below
  };
  // ---- R's version of the graph: keep the picture in step with the settings
  // When the R code is Tessera's own, any formatting change redraws the picture with R a moment later.
  // When the user edited the code (or it is not known), a bar on the graph says so and offers to redraw or go back.
  const rp = sheet.graph.rPlot;
  const rOn = !!(rp?.on && rp.image);
  const genCode = useMemo(() => {
    if (!rOn) return null;
    return (rp!.style === 'short' ? graphCode(sheet, 'short') : null) ?? graphCode(sheet, 'exact');
  }, [rOn, sheet.graph, sheet.data, sheet.excluded, sheet.result, sheet.extra]); // eslint-disable-line react-hooks/exhaustive-deps
  const rOutdated = rOn && genCode !== null && genCode !== rp!.code;
  // pictures saved before this flag existed were all drawn from Tessera's own code
  const rAuto = rp?.auto !== false;
  const [rBusy, setRBusy] = useState(false);
  const rSeq = useRef(0);
  const redrawR = useCallback(async () => {
    if (!genCode) return;
    const seq = ++rSeq.current; setRBusy(true);
    const size = graphInches(sheet), style = sheet.graph.rPlot?.style;
    const r = await runR(sheet, genCode, { ...size, res: 300 });
    if (seq !== rSeq.current) return;
    setRBusy(false);
    if (!r.image) { notify('R could not redraw the graph, so Tessera\'s own graph is shown'); onGraph({ ...sheet.graph, rPlot: { code: genCode, width: size.width, height: size.height, on: false, auto: true, style } }); return; }
    onGraph({ ...sheet.graph, rPlot: { code: genCode, image: r.image, width: r.width ?? size.width, height: r.height ?? size.height, on: true, auto: true, style } });
  }, [genCode, sheet, onGraph, notify]);
  useEffect(() => {
    if (!rOutdated || !rAuto) return;
    const t = window.setTimeout(() => { void redrawR(); }, 500);
    return () => window.clearTimeout(t);
  }, [rOutdated, rAuto, genCode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!rOn) { rSeq.current++; setRBusy(false); } }, [rOn]);
  const useTesseraGraph = () => { rSeq.current++; setRBusy(false); setRWanted(false); if (rp) onGraph({ ...sheet.graph, rPlot: { ...rp, on: false } }); };

  const stale = (sheet.analysis && !sheet.result && !sheet.resultError) || (sheet.extra ?? []).some((e) => !e.result && !e.resultError);

  return (
    <div className={`graph-view${beside ? ' with-inspector' : ''}${codeMode.on && codePanel ? ' with-code' : ''}`}>
      <div className="canvas-col">
        <div className="canvas-toolbar" data-tour="graph-tools">
          <div className="zoom">
            <button aria-label="Zoom out" onClick={() => { manualZoom.current = true; setZoom((z) => Math.max(0.3, +(z - 0.25).toFixed(2))); }}>−</button>
            <span title={HOW_TO_ZOOM}>{Math.round(zoom * 100)}%</span>
            <button aria-label="Zoom in" onClick={() => { manualZoom.current = true; setZoom((z) => Math.min(ZOOM_MAX, +(z + 0.25).toFixed(2))); }}>＋</button>
            <button onClick={() => { manualZoom.current = false; fit(); }} title="Fit the graph in the window">Fit</button>
          </div>
          <div className="viewtabs" data-tour="graphs">
            {viewList(sheet).map((v, j) => renamingView === j
              ? <input key={j} className="vt-name" autoFocus defaultValue={v.name} onBlur={(e) => { if (e.target.value.trim()) onSheet(renameView(sheet, e.target.value.trim())); setRenamingView(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenamingView(null); }} />
              : <button key={j} className={(sheet.viewIndex ?? 0) === j ? 'on' : ''} onClick={() => (sheet.viewIndex ?? 0) !== j && onSheet(switchView(sheet, j))}
                  onDoubleClick={() => { if ((sheet.viewIndex ?? 0) === j) setRenamingView(j); }} title="Double-click to rename">{v.name}</button>)}
            <button className="vt-add" title="Add another graph of the same data" aria-label="Add another graph of the same data" onClick={() => onSheet(addView(sheet))}>＋</button>
            {viewList(sheet).length > 1 && <button className="vt-add" title="Delete this graph" onClick={() => onSheet(removeView(sheet))}>−</button>}
          </div>
          {codeMode.on && <button className={`ghost code-btn${codePanel ? ' on' : ''}`} onClick={() => setCodePanel((v) => !v)} title="The R (ggplot2) code for this graph"><b style={{ fontFamily: 'ui-monospace, monospace' }}>{'</>'}</b> R code</button>}
          <button className={`ghost${gallery ? ' on' : ''}`} title="See your data as another kind of graph" onClick={() => (gallery ? (setGallery(false), setInspector0(false)) : openLooks())}><Icon name="graph" size={14} /> Graph type</button>
          <button className="ghost" onClick={() => addText()} title="Add text on the graph (or right-click the graph → Add text here)"><span className="t-icon">T</span> Add text</button>
          <div className="menuwrap">
            <button className="ghost" onClick={(e) => { setExportLeft(e.currentTarget.getBoundingClientRect().left < 320); setExportMenu((m) => !m); }}><Icon name="import" size={14} /> Export <Icon name="chevron" size={11} /></button>
            {exportMenu && (
              <div className={`dropmenu${exportLeft ? '' : ' right'}`} onMouseLeave={() => setExportMenu(false)}>
                <button onClick={() => run(() => exportPDF(sheet), 'PDF')}>PDF (vector, for journals)</button>
                <button onClick={() => run(() => exportSVG(sheet), 'SVG')}>SVG (vector)</button>
                <button onClick={() => run(() => exportPNG(sheet, dpi), 'PNG')}>PNG, {dpi} dpi</button>
                <button onClick={() => run(() => exportSheetTIFF(sheet, dpi), 'TIFF')}>TIFF, {dpi} dpi</button>
                <label className="dm-check" title="The data as a CSV file, and an R script that reads it, repeats the statistics and draws the graph, saved next to the picture"><input type="checkbox" checked={withR} onChange={(e) => { setWithR(e.target.checked); setExportRCode(e.target.checked); }} /> Also save the R code to reproduce it</label>
                <button onClick={() => { setExportMenu(false); saveRScriptOnly(); }}>R script only (.R)</button>
                <div className="dm-sec">Formatting</div>
                <button onClick={() => { setExportMenu(false); copyFormat(sheet.graph); notify('Formatting copied — open another graph and paste it'); }}>Copy formatting</button>
                <button disabled={!copiedFormat()} onClick={() => { setExportMenu(false); const f = copiedFormat(); if (f) { onGraph(pasteFormat(sheet, f)); notify('Formatting pasted'); } }}>Paste formatting</button>
                <div className="dm-sec">Picture</div>
                <button onClick={() => { setExportMenu(false); copyGraph(sheet).then(() => notify('Graph copied — paste it into PowerPoint, Keynote or Word')).catch((e) => notify(String(e))); }}>Copy as picture (⇧⌘C)</button>
                <div className="dm-sec">Resolution for PNG and TIFF</div>
                <div className="dm-row">{[150, 300, 600, 1200].map((d) => <button key={d} className={dpi === d ? 'on' : ''} onClick={(e) => { e.stopPropagation(); setDpi(d); }}>{d}</button>)}</div>
              </div>
            )}
          </div>
          <button className={`ghost${inspector && !gallery ? ' on' : ''}`} onClick={() => setInspector((v) => gallery || !v)} title="Show formatting options"><Icon name="palette" size={14} /> Format</button>
          {onAnalyze && <button className="ghost" data-tour="analyze" onClick={onAnalyze} title="Go down to the statistics of this table"><Icon name="sigma" size={14} /> Analyze</button>}
          <span className="muted small hint-1">{codeMode.on ? 'Click any part to format it' : 'Click any part to format it, or right-click for more'}</span>
        </div>
        <div className="canvas" data-tour="graph" ref={canvasRef} onClick={() => setSelection(null)} onContextMenu={onContextMenu}>
          <div className="paper">
            <GraphSVG sheet={sheet} selection={selection} onSelect={select} onEdit={(t) => { window.clearTimeout(opening.current); setEditing(t); }} zoom={zoom}
              onNoteMove={(id, x, y) => onGraph(moveOnGraph(sheet.graph, id, x, y))} />
          </div>
          {stale ? <div className="canvas-note">Running analysis…</div> : unseen && <div className="canvas-note unseen" role="status">{unseen}</div>}
          {rOn && (
            <div className={`r-bar${rOutdated && !rAuto ? ' warn' : ''}`}>
              {rBusy || (rOutdated && rAuto)
                ? <span>Redrawing R's version with your changes…</span>
                : rOutdated
                  ? <span>This is R's version of the graph, drawn from edited R code, so your changes aren't in it yet.</span>
                  : <span>Showing R's version of this graph.</span>}
              {rOutdated && !rAuto && !rBusy && <button onClick={() => void redrawR()}>Redraw with my changes</button>}
              <button onClick={useTesseraGraph}>Use Tessera's graph</button>
            </div>
          )}
        </div>
        {codeMode.on && codePanel && (
          <section className="code-panel below">
            <div className="inspector-head"><b>R code for this graph</b><button className="close" onClick={() => setCodePanel(false)} title="Close">×</button></div>
            <div className="inspector-body">
              <label className="cb-switch"><input type="checkbox" checked={rWanted || (!!sheet.graph.rPlot?.on && !!sheet.graph.rPlot?.image)}
                onChange={(e) => {
                  if (!e.target.checked) { setRWanted(false); rSeq.current++; setRBusy(false); if (sheet.graph.rPlot) onGraph({ ...sheet.graph, rPlot: { ...sheet.graph.rPlot, on: false } }); }
                  else if (sheet.graph.rPlot?.image && (sheet.graph.rPlot.style ?? 'exact') === style) onGraph({ ...sheet.graph, rPlot: { ...sheet.graph.rPlot, on: true } });
                  else { setRWanted(true); setRunSig((x) => x + 1); }
                }} /> Use R's version of this graph instead (also in figures and exports){rWanted && !sheet.graph.rPlot?.image && <span className="muted small"> (drawing with R…)</span>}</label>
              {rShort
                ? <div className="code-style"><div className="seg">
                    <button className={style === 'exact' ? 'on' : ''} onClick={() => setCodeStyle('exact')}>Exact copy</button>
                    <button className={style === 'short' ? 'on' : ''} onClick={() => setCodeStyle('short')}>Short version</button></div>
                    {style === 'short'
                      ? <span className="small code-warn"><b>Not an exact copy.</b> The numbers come from the same table, but spacing, point positions, axis ticks and single bars or points you formatted can differ from your graph. Use the exact copy for a paper.</span>
                      : <span className="muted small">Draws the same picture as Tessera, from your table.</span>}</div>
                : null}
              <CodeBox sheet={sheet} runSignal={runSig} title="ggplot2" original={rCode} saved={sheet.graph.rPlot?.auto === false && (sheet.graph.rPlot.style ?? 'exact') === style ? sheet.graph.rPlot.code : undefined} size={{ ...rSize, res: 300 }} runLabel="Run and draw"
                onSave={() => {}}
                onRun={(r, c) => {
                  const marks = r.marks && sheet.analysis ? marksToComparisons(sheet, r.marks) : null;
                  setRWanted(false);
                  if (!r.image && r.error) notify('R could not draw the graph — see the message under the code');
                  onGraph({ ...sheet.graph, rPlot: { code: c, image: r.image ?? sheet.graph.rPlot?.image, width: r.width ?? rSize.width, height: r.height ?? rSize.height, on: !!r.image, auto: c.trim() === rCode.trim(), style } });
                  if (marks && sheet.analysis) onSheet?.({ analysis: { ...sheet.analysis, codeMarks: marks } });
                }}
                help={<>Tessera draws its graphs itself (R does the statistics). This is the same graph written as ggplot2 code. It takes its data from your table: the first lines name it (<code>d</code>), and <code>long</code> is the same table with one row per value. Edit it and press “Run and draw”: the picture replaces Tessera's graph here, in figures and in exports. Untick “Use R's version” to go back to Tessera's own graph, which you can still format by clicking. A <code>marks</code> data frame (group1, group2, p) sets the brackets on Tessera's graph.</>} />
            </div>
          </section>
        )}
        {editing && createPortal(
          <input ref={inputRef} className="inline-edit" style={{ left: editing.x - 10, top: editing.y - 4, width: editing.w }} defaultValue={editing.value} autoFocus onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => commitEdit(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commitEdit(e.currentTarget.value); if (e.key === 'Escape') setEditing(null); }} />, document.body)}
      </div>
      {beside && !floatAt && <Splitter onDrag={resizer(() => inspW, setInspW, -1)} onReset={resetInspW} title="Drag to make this panel wider or narrower" />}
      {beside && (
        <aside className={`inspector ${floatAt ? 'floating' : 'docked'}`} style={floatAt ? { left: `min(${floatAt.x}px, calc(100% - 160px))`, top: `min(${floatAt.y}px, calc(100% - 80px))`, width: inspW } : { width: inspW }}>
          <div className="inspector-head" onPointerDown={dragPanel} title="Drag to move this panel anywhere">
            <span className="grip">⠿</span>
            <b>{gallery ? 'Graph type' : 'Format'}</b>
            {selection && !gallery && <button className="link" onClick={() => setSelection(null)}>Whole graph</button>}
            {floatAt && <button className="link" onClick={() => setFloatAt(null)} title="Put the panel back beside the graph">Dock</button>}
            <button className="close" onClick={() => { setInspector(false); setSelection(null); }} title="Close">×</button>
          </div>
          <div className="inspector-body">
            {gallery ? <LookPanel sheet={sheet} onChange={onGraph} /> : <FormatPanel sheet={sheet} selection={selection} onChange={onGraph} onRenameGroup={onRenameGroup} onSelect={setSelection} onOpenGallery={openLooks} onSheet={onSheet} />}
          </div>
        </aside>
      )}
    </div>
  );
}
