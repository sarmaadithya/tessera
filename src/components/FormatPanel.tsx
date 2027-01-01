// Format panel: graph, data sets, axes and text, as tabs beside the graph.
import { SPREADS } from './LookPanel';
import { useState, type ReactNode, useEffect, useRef } from 'react';
import type { BarOverride, FillPattern, GraphMark, GraphNote, GraphSpec, PointShape, Selection, Sheet } from '../types';
import { columnGeometry, columnWidthFrom, columnWidthPx, FillPatternDef, hasMeanLine } from '../graph/GraphSVG';
import { ALL_SHAPES, Marker } from '../graph/frame';
import { DEFAULT_STAR_SCALE, getStarScale, setStarScale, starKey } from '../model/starScale';
import { allPalettes, darken, deleteUserPalette, groupColor, paletteColors, saveUserPalette, seenOnLight, type Palette } from '../palettes';
import { seriesNames } from '../model/extract';
import { parseNumber } from '../model/xdates';
import { allSlots, MAIN, markable, patchSlot } from '../model/slots';
import PaletteEditor from './PaletteEditor';
import Tip from './Tip';
import NumInput from './NumInput';
import { PER_PX, Percent, Size } from './Measure';

interface Props {
  sheet: Sheet;
  selection: Selection;
  onChange: (g: GraphSpec) => void;
  onRenameGroup: (index: number, name: string) => void;
  onSelect: (s: Selection) => void;
  onOpenGallery: () => void;
  /** change other parts of the sheet (marks of extra analyses) */
  onSheet: (patch: Partial<Sheet>) => void;
}

/** A compact publication look (as in many neuroscience papers): mean ± SEM, small black points, thin outlines. */
export function journalStyle(g: GraphSpec): GraphSpec {
  if (g.beforeJournal) return g;
  const patch: Partial<GraphSpec> = { errorBar: 'sem', pointColor: 'black', pointSize: 4, pointSpread: 'column', borderColor: 'black', lineWidth: 1, fontSize: 11, zeroLine: true, barWidth: Math.min(g.barWidth, 0.6), showPoints: true };
  // remember what was there, so the style can be switched off again without Undo
  const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (g as unknown as Record<string, unknown>)[k]])) as Partial<GraphSpec>;
  return { ...g, ...patch, beforeJournal: before };
}
export function undoJournalStyle(g: GraphSpec): GraphSpec {
  if (!g.beforeJournal) return g;
  const { beforeJournal, ...rest } = g;
  return { ...rest, ...beforeJournal };
}

const SYMBOLS = ['*', '#', '†', '‡', '§', '¶', '$', '&', '+', 'p'];
const symbolName = (s: string) => (s === 'p' ? 'P value' : `${s}  ${s}${s}  ${s}${s}${s}`);
const testName = (r: { test_label?: string } | null, test?: string) => r?.test_label ?? test?.replace(/_/g, ' ') ?? 'Analysis';

function Section({ title, children, highlight }: { title: string; children: ReactNode; highlight?: boolean }) {
  return <section className={`fp-section${highlight ? ' hl' : ''}`}><h4>{title}</h4>{children}</section>;
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <label className="fp-row"><span>{label}</span>{children}</label>;
}
function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map((o) => <button key={String(o.v)} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>{o.label}</button>)}</div>;
}
const numOrNull = (s: string) => { const v = parseNumber(s); return typeof v === 'number' ? v : null; };
const NumIn = ({ value, onSet, placeholder, disabled }: { value: number | null; onSet: (v: number | null) => void; placeholder?: string; disabled?: boolean }) => (
  <input placeholder={placeholder ?? 'auto'} defaultValue={value ?? ''} key={String(value)} disabled={disabled} onBlur={(e) => { const v = numOrNull(e.target.value); if (v !== value) onSet(v); else e.target.value = value === null ? '' : String(value); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
);
/** Grid of every symbol shape, drawn with the real marker. A colour too pale to be seen on the light buttons is shown dark. */
function ShapePicker({ value, onChange, color = '#333' }: { value: PointShape; onChange: (v: PointShape) => void; color?: string }) {
  const ink = seenOnLight(color) ? color : '#333';
  return (
    <div className="shape-picker">
      {ALL_SHAPES.map((sh) => (
        <button key={sh} className={value === sh ? 'on' : ''} title={sh.replace('-open', ' (open)').replace('-', ' ')} onClick={() => onChange(sh)}>
          <svg width="18" height="18" viewBox="0 0 18 18"><Marker x={9} y={9} size={11} shape={sh} fill={ink} stroke="#222" /></svg>
        </button>
      ))}
    </div>
  );
}

let noteSeq = 0;
export const newNote = (text = 'Text', x = 0.5, y = 0.12): GraphNote => ({ id: `n${Date.now().toString(36)}${noteSeq++}`, text, x, y, size: 1 });
const typeName: Record<string, string> = { histogram: 'Histogram', qq: 'QQ plot', estimation: 'Estimation plot', lines: 'Lines', heatmap: 'Heat map', raster: 'Raster plot', bar: 'Bars', dot: 'Dots', box: 'Box plot', violin: 'Violin plot', meanerr: 'Averages only', paired: 'Paired lines', xy: 'XY', survival: 'Survival curves', contingency: 'Contingency bars', pie: 'Pie / donut', multivar: 'Scatter / heatmap', nested: 'Nested scatter' };

function LegendPlace({ g, set }: { g: GraphSpec; set: <K extends keyof GraphSpec>(k: K, v: GraphSpec[K]) => void }) {
  const at = g.legendPos;
  const preset = !at ? 'right' : at.x < 0.3 && at.y < 0.3 ? 'tl' : at.x >= 0.3 && at.y < 0.3 ? 'tr' : 'free';
  return (
    <>
      <Row label="Legend place"><Seg value={preset} options={[{ v: 'right', label: 'Right' }, { v: 'tl', label: 'Inside ↖' }, { v: 'tr', label: 'Inside ↗' }]}
        onChange={(v) => set('legendPos', v === 'right' ? null : v === 'tl' ? { x: 0.06, y: 0.03 } : { x: 0.62, y: 0.03 })} /></Row>
      <Row label="Box around it"><input type="checkbox" checked={!!g.legendBox} onChange={(e) => set('legendBox', e.target.checked)} /></Row>
      <p className="muted small">Drag an entry to move just that one, or the small handle at its top-left to move the whole legend.</p>
      {g.legendItems && Object.keys(g.legendItems).length > 0 && <button className="link" onClick={() => set('legendItems', undefined)}>Put the entries back in a list</button>}
    </>
  );
}

export default function FormatPanel({ sheet, selection, onChange, onRenameGroup, onSelect, onOpenGallery, onSheet }: Props) {
  const [tab, setTab] = useState<'graph' | 'sets' | 'axes' | 'text'>('graph');
  // the panel goes to the settings of the part that was clicked
  const panel = useRef<HTMLDivElement>(null), picked = selection?.kind;
  useEffect(() => {
    const to = picked === 'xaxis' || picked === 'yaxis' ? 'axes' : picked === 'title' ? 'text' : picked === 'sig' || picked === 'group' ? 'graph' : null;
    if (!to) return;
    setTab(to);
    const t = window.setTimeout(() => {
      const el = panel.current?.querySelector('.fp-section.hl') as HTMLElement | null | undefined; if (!el) return;
      let box = el.parentElement; while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      const head = (panel.current?.querySelector('.fp-tabs') as HTMLElement | null)?.offsetHeight ?? 0;
      if (box && !box.contains(document.querySelector('.canvas'))) { const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.top < b.top + head || r.top > b.top + b.height * 0.6) box.scrollTo({ top: box.scrollTop + r.top - b.top - head - 12, behavior: 'smooth' }); }
    }, 60);
    return () => window.clearTimeout(t);
  }, [picked]);
  const [editPal, setEditPal] = useState<Palette | 'new' | null>(null);
  const [palGroup, setPalGroup] = useState<'categorical' | 'sequential' | 'user'>('categorical');
  const [, bump] = useState(0);
  const g = sheet.graph;
  const set = <K extends keyof GraphSpec>(k: K, v: GraphSpec[K]) => onChange({ ...g, [k]: v });
  const kind = sheet.data.kind;
  const names = seriesNames(sheet.data);
  // sliders that set a share or a factor show the size it gives on this graph
  const ofColumns = { px: (v: number) => columnWidthPx(sheet, v), back: (px: number) => columnWidthFrom(sheet, px) };
  const ofText = { px: (v: number) => v * g.fontSize, back: (px: number) => px / g.fontSize };
  const categorical = kind === 'column' || kind === 'grouped' || kind === 'nested';
  const xNames = sheet.data.kind === 'grouped' ? sheet.data.rows : names;
  const sel = selection?.kind === 'group' ? selection.index : selection?.kind === 'point' || selection?.kind === 'bar' ? selection.group : null;
  const selName = sel !== null ? names[sel] : null;
  const st = selName ? g.seriesStyle?.[selName] ?? {} : {};
  const setStyle = (patch: object) => selName && set('seriesStyle', { ...g.seriesStyle, [selName]: { ...st, ...patch } });
  const order = g.seriesOrder ? [...g.seriesOrder.filter((n) => names.includes(n)), ...names.filter((n) => !g.seriesOrder!.includes(n))] : names;
  const move = (i: number, to: number) => { const o = [...order]; const [x] = o.splice(i, 1); o.splice(Math.max(0, Math.min(o.length, to)), 0, x); set('seriesOrder', o); };
  // settings are offered only on graphs where they change something
  const hasFill = kind === 'contingency' || kind === 'parts' || (categorical && ['bar', 'box', 'violin', 'histogram'].includes(g.type));
  const special = categorical && ['histogram', 'qq', 'estimation', 'heatmap'].includes(g.type); // graphs with a layout of their own
  const stacked = kind === 'grouped' && g.type === 'bar' && (g.stack ?? 'none') !== 'none';
  const brackets = categorical && !special && g.type !== 'raster' && !stacked;
  const drawsPoints = !categorical || ['dot', 'paired', 'meanerr', 'lines', 'qq', 'estimation'].includes(g.type) || kind === 'nested' || (['bar', 'box', 'violin'].includes(g.type) && g.showPoints && !stacked);
  const spreads = categorical && drawsPoints && !['paired', 'meanerr', 'lines', 'qq', 'estimation'].includes(g.type);
  const numericX = g.type === 'histogram' || g.type === 'qq';
  const matrix = kind === 'multivar' && sheet.result?.analysis === 'correlation_matrix';
  const canHide = categorical || kind === 'xy' || kind === 'survival';
  const hasPoints = kind !== 'survival' && kind !== 'contingency' && kind !== 'parts';

  return (
    <div className="format-panel" ref={panel}>
      <div className="fp-tabs">
        {([['graph', 'Style'], ['sets', 'Groups'], ['axes', 'Axes'], ['text', 'Text']] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {selection?.kind === 'note' && (() => {
        const n = (g.notes ?? []).find((x) => x.id === selection.id);
        if (!n) return null;
        const setN = (p: Partial<GraphNote>) => set('notes', (g.notes ?? []).map((x) => (x.id === n.id ? { ...x, ...p } : x)));
        return (
          <Section title="Text" highlight>
            <textarea className="note-text" value={n.text} rows={2} onChange={(e) => setN({ text: e.target.value })} />
            <Row label="Size"><Size min={0.5} max={3} step={0.05} value={n.size ?? 1} onChange={(v) => setN({ size: v })} hi={6} real={ofText} /></Row>
            <Row label="Style"><span className="row-btns tight"><button className={n.bold ? 'on' : ''} onClick={() => setN({ bold: !n.bold })}><b>B</b></button><button className={n.italic ? 'on' : ''} onClick={() => setN({ italic: !n.italic })}><i>I</i></button>
              <Seg value={n.anchor ?? 'middle'} options={[{ v: 'start', label: '⇤' }, { v: 'middle', label: '↔' }, { v: 'end', label: '⇥' }]} onChange={(v) => setN({ anchor: v })} /></span></Row>
            <Row label="Colour"><input type="color" value={n.color ?? '#1a1a1a'} onChange={(e) => setN({ color: e.target.value })} /></Row>
            <div className="row-btns"><button onClick={() => { set('notes', [...(g.notes ?? []), { ...n, id: newNote().id, y: Math.min(0.95, n.y + 0.06) }]); }}>Duplicate</button><button className="link danger" onClick={() => { set('notes', (g.notes ?? []).filter((x) => x.id !== n.id)); onSelect(null); }}>Delete text</button></div>
            <Tip line="Drag to move, double-click to retype">Drag the text on the graph to move it; double-click to retype; press Delete or Backspace (or right-click it) to remove it. Write ^2+^ for superscript and _1_ for subscript, e.g. Ca^2+^ or CA_1_.</Tip>
          </Section>
        );
      })()}

      {selection?.kind === 'legend' && (
        <Section title="Legend" highlight>
          <Row label="Show"><input type="checkbox" checked={g.showLegend} onChange={(e) => set('showLegend', e.target.checked)} /></Row>
          <LegendPlace g={g} set={set} />
        </Section>
      )}

      {selection?.kind === 'point' && sheet.data.kind === 'column' && (() => {
        const key = `${selection.group}:${selection.row}`;
        const ov = g.pointOverrides?.[key] ?? {};
        const setO = (p: object | null) => { const all = { ...(g.pointOverrides ?? {}) }; if (p === null) delete all[key]; else all[key] = { ...ov, ...p }; set('pointOverrides', all); };
        const v = sheet.data.values[selection.group]?.[selection.row];
        return (
          <Section title={`Point: ${names[selection.group]}, row ${selection.row + 1} (${v ?? '—'})`} highlight>
            <Row label="Colour"><input type="color" value={ov.color ?? '#333333'} onChange={(e) => setO({ color: e.target.value })} /></Row>
            <div className="fp-row col"><span>Symbol</span><ShapePicker value={ov.shape ?? (g.seriesStyle?.[names[selection.group]]?.shape ?? g.pointShape)} onChange={(sh) => setO({ shape: sh })} color={ov.color ?? '#333'} /></div>
            <Row label="Size"><Size min={2} max={20} step={0.5} value={ov.size ?? g.pointSize} onChange={(v) => setO({ size: v })} lo={0.5} hi={60} /></Row>
            <Row label="Label"><input value={ov.label ?? ''} placeholder="e.g. animal ID" onChange={(e) => setO({ label: e.target.value || undefined })} /></Row>
            <div className="row-btns"><button onClick={() => setO(null)}>Reset this point</button><button className="link" onClick={() => onSelect(null)}>Done</button></div>
            <Tip line="Click a data set, then one point">Click a data set once to select it, then click one of its points to format that point on its own.</Tip>
          </Section>
        );
      })()}

      {selection?.kind === 'bar' && (() => {
        const key = `${selection.group}:${selection.row}`;
        const bo = g.barOverrides?.[key] ?? {};
        const setB = (p: Partial<BarOverride> | null) => { const all = { ...(g.barOverrides ?? {}) }; if (p === null) delete all[key]; else { const v = { ...bo, ...p }; (Object.keys(v) as (keyof BarOverride)[]).forEach((k) => v[k] === undefined && delete v[k]); if (Object.keys(v).length) all[key] = v; else delete all[key]; } set('barOverrides', Object.keys(all).length ? all : undefined); };
        const setName = names[selection.group] ?? '';
        const base = groupColor(g.palette, g.colorOverrides, setName, selection.group);
        const rowName = kind === 'grouped' ? (sheet.data as { rows: string[] }).rows[selection.row] : null;
        const others = Object.keys(g.barOverrides ?? {}).length;
        return (
          <Section title={`This bar: ${setName}${rowName ? `, ${rowName}` : ''}`} highlight>
            <Row label="Fill colour"><span className="colorrow"><input type="color" value={bo.fill ?? base} onChange={(e) => setB({ fill: e.target.value })} />{bo.fill && <button className="link" onClick={() => setB({ fill: undefined })}>Same as data set</button>}</span></Row>
            <Row label="Border"><span className="colorrow"><input type="color" value={bo.border ?? '#1a1a1a'} onChange={(e) => setB({ border: e.target.value })} />{bo.border && <button className="link" onClick={() => setB({ border: undefined })}>Same as data set</button>}</span></Row>
            <Row label="Fill"><Seg value={bo.outline ? 'outline' : 'filled'} options={[{ v: 'filled', label: 'Filled' }, { v: 'outline', label: 'Outline' }]} onChange={(v) => setB({ outline: v === 'outline' ? true : undefined })} /></Row>
            <div className="fp-row col"><span>Pattern</span>
              <div className="pattern-picker">
                {(['none', 'diagonal', 'diagonal-back', 'cross', 'horizontal', 'vertical', 'dots'] as FillPattern[]).map((pk) => (
                  <button key={pk} className={(bo.pattern ?? 'none') === pk ? 'on' : ''} title={pk === 'none' ? 'No pattern' : pk.replace('-', ' ')} onClick={() => setB({ pattern: pk === 'none' ? undefined : pk })}>
                    <svg width="22" height="16" viewBox="0 0 22 16">{pk !== 'none' && <defs><FillPatternDef id={`pp-${pk}`} kind={pk} ink="#333" bg="#fff" /></defs>}<rect x="1" y="1" width="20" height="14" rx="2" fill={pk === 'none' ? '#fff' : `url(#pp-${pk})`} stroke="#666" /></svg>
                  </button>
                ))}
              </div>
            </div>
            <Row label="Opacity"><Percent min={0} max={1} step={0.05} value={bo.fillOpacity ?? g.seriesStyle?.[setName]?.fillOpacity ?? g.fillOpacity} onChange={(v) => setB({ fillOpacity: v })} /></Row>
            {hasPoints && <Row label="Point colour"><span className="colorrow"><input type="color" value={bo.pointColor ?? '#1a1a1a'} onChange={(e) => setB({ pointColor: e.target.value })} />{bo.pointColor && <button className="link" onClick={() => setB({ pointColor: undefined })}>Same as data set</button>}</span></Row>}
            {hasPoints && <div className="fp-row col"><span>Point shape{bo.pointShape && <button className="link" onClick={() => setB({ pointShape: undefined })}>Same as data set</button>}</span><ShapePicker value={bo.pointShape ?? g.seriesStyle?.[setName]?.shape ?? g.pointShape} onChange={(v) => setB({ pointShape: v })} color={bo.pointColor ?? '#333'} /></div>}
            {hasPoints && <Row label="Point size"><Size min={2} max={18} step={0.5} value={bo.pointSize ?? g.seriesStyle?.[setName]?.size ?? g.pointSize} onChange={(v) => setB({ pointSize: v })} lo={0.5} hi={60} /></Row>}
            <Row label="Error bar"><span className="colorrow"><input type="color" value={bo.errorColor ?? '#1a1a1a'} onChange={(e) => setB({ errorColor: e.target.value })} />{bo.errorColor && <button className="link" onClick={() => setB({ errorColor: undefined })}>Same as data set</button>}</span></Row>
            <div className="row-btns"><button onClick={() => setB(null)}>Reset this bar</button>{others > 1 && <button onClick={() => set('barOverrides', undefined)}>Reset all bars</button>}<button className="link" onClick={() => onSelect({ kind: 'group', index: selection.group })}>Whole data set</button></div>
            <Tip line="Click a data set, then click one bar">Click a bar once to select its whole data set, then click it again to format just that bar. Right-click (two-finger click) any bar for the same choices.</Tip>
          </Section>
        );
      })()}

      {tab === 'graph' && (
        <>
          <Section title="Change the look of">
            <div className="who-chips">
              <button className={sel === null ? 'on' : ''} aria-pressed={sel === null} onClick={() => onSelect(null)}>Everything</button>
              {names.map((n, i) => <button key={i} className={sel === i ? 'on' : ''} aria-pressed={sel === i} title={n} onClick={() => onSelect({ kind: 'group', index: i })}><i style={{ background: groupColor(g.palette, g.colorOverrides, n, i) }} />{n}</button>)}
            </div>
            {selName !== null && sel !== null && (
              <>
                <Row label="Name"><input value={selName} onChange={(e) => onRenameGroup(sel, e.target.value)} /></Row>
                {kind === 'nested' && !hasFill && <p className="muted small">Points are coloured by animal (the subcolumns), with the colours of the palette.</p>}
                {!(kind === 'nested' && !hasFill) && <Row label="Colour">
                  <span className="colorrow">
                    <input type="color" value={groupColor(g.palette, g.colorOverrides, selName, sel)} onChange={(e) => set('colorOverrides', { ...g.colorOverrides, [selName]: e.target.value })} />
                    {g.colorOverrides[selName] && <button className="link" onClick={() => { const o = { ...g.colorOverrides }; delete o[selName]; set('colorOverrides', o); }}>Use palette</button>}
                  </span>
                </Row>}
                {hasPoints && (
                  <Row label="Point colour">
                    <span className="colorrow">
                      <input type="color" value={st.pointColor ?? (g.pointColor === 'custom' && g.pointCustom ? g.pointCustom : g.pointColor === 'black' ? '#1a1a1a' : g.pointColor === 'white' ? '#ffffff' : groupColor(g.palette, g.colorOverrides, selName, sel))} onChange={(e) => setStyle({ pointColor: e.target.value })} />
                      {st.pointColor ? <button className="link" onClick={() => setStyle({ pointColor: undefined })}>Same as others</button> : <span className="muted small">independent of the bar colour</span>}
                    </span>
                  </Row>
                )}
                {hasPoints && <div className="fp-row col"><span>Symbol</span><ShapePicker value={st.shape ?? g.pointShape} onChange={(v) => setStyle({ shape: v })} color={st.pointColor ?? (g.pointColor === 'custom' && g.pointCustom ? g.pointCustom : g.pointColor === 'black' ? '#1a1a1a' : g.pointColor === 'white' ? '#ffffff' : g.pointColor === 'darker' ? darken(groupColor(g.palette, g.colorOverrides, selName, sel), 0.25) : groupColor(g.palette, g.colorOverrides, selName, sel))} /></div>}
                {hasPoints && <Row label="Symbol size"><Size min={2} max={18} step={0.5} value={st.size ?? g.pointSize} onChange={(v) => setStyle({ size: v })} lo={0.5} hi={60} /></Row>}
                {canHide && <Row label="Show on graph"><input type="checkbox" checked={!st.hidden} onChange={(e) => setStyle({ hidden: !e.target.checked })} /></Row>}
              </>
            )}
          </Section>

          {categorical && (
            <Section title="Graph type">
              <div className="typebtn"><span>{typeName[g.type] ?? g.type}</span><button onClick={onOpenGallery}>See all types</button></div>
              {g.beforeJournal
                ? <button className="style-preset on" onClick={() => onChange(undoJournalStyle(g))} title="Put back the settings that Journal style replaced">✓ Journal style is on — switch off</button>
                : <button className="style-preset" onClick={() => onChange(journalStyle(g))} title="Mean ± SEM, small black points in a narrow column, thin black outlines, a line at zero">✦ Journal style</button>}
              {g.type === 'paired' && <Row label="Group mean"><Seg value={g.pairedMean ?? 'none'} options={[{ v: 'none', label: 'Off' }, { v: 'beside', label: 'Beside points' }, { v: 'on', label: 'On points' }]} onChange={(v) => set('pairedMean', v as GraphSpec['pairedMean'])} /></Row>}
              {g.type === 'paired' && <Row label="Separate equal points"><input type="checkbox" checked={!!g.pairedNudge} title="Moves points of nearly equal value sideways so none hides another" onChange={(e) => set('pairedNudge', e.target.checked)} /></Row>}
              {!stacked && (g.type === 'bar' || g.type === 'dot' || g.type === 'meanerr' || g.type === 'lines' || (g.type === 'paired' && (g.pairedMean ?? 'none') !== 'none') || kind === 'nested') && (
                <Row label="Show">
                  <select value={g.errorBar} onChange={(e) => set('errorBar', e.target.value as GraphSpec['errorBar'])}>
                    {SPREADS.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                  </select>
                </Row>
              )}
              {!stacked && (g.type === 'bar' || g.type === 'dot' || g.type === 'meanerr' || g.type === 'lines' || (g.type === 'paired' && (g.pairedMean ?? 'none') !== 'none')) && <Row label="Error bars"><Seg value={g.errorDirection} options={[{ v: 'both', label: 'Both' }, { v: 'up', label: 'Above only' }]} onChange={(v) => set('errorDirection', v)} /></Row>}
              {g.type === 'box' && <Row label="Whiskers"><Seg value={g.whiskers} options={[{ v: 'minmax', label: 'Min–max' }, { v: 'tukey', label: 'Tukey' }]} onChange={(v) => set('whiskers', v)} /></Row>}
              {!stacked && (g.type === 'bar' || g.type === 'box' || g.type === 'violin') && <Row label="Show points"><input type="checkbox" checked={g.showPoints} onChange={(e) => set('showPoints', e.target.checked)} /></Row>}
              {!special && g.type !== 'paired' && g.type !== 'lines' && <Row label={hasMeanLine(sheet) ? 'Centre line' : 'Column width'}><Size min={0.2} max={0.95} step={0.01} value={g.barWidth} onChange={(v) => set('barWidth', v)} lo={0.02} hi={1} real={ofColumns} /></Row>}
              {g.type === 'bar' && !stacked && <Row label="Bars start at"><Seg value={g.barBase ?? 'zero'} options={[{ v: 'zero', label: 'Y = 0' }, { v: 'axis', label: 'Axis bottom' }]} onChange={(v) => set('barBase', v)} /></Row>}
              {!special && !stacked && g.type !== 'raster' && <Row label="Line at Y = 0"><input type="checkbox" checked={g.zeroLine ?? (g.type === 'bar' && g.barBase !== 'axis')} onChange={(e) => set('zeroLine', e.target.checked)} />{(g.zeroLine ?? (g.type === 'bar' && g.barBase !== 'axis')) && <Seg value={g.zeroLineStyle ?? 'solid'} options={[{ v: 'solid', label: 'Solid' }, { v: 'dotted', label: 'Dotted' }]} onChange={(v) => set('zeroLineStyle', v as GraphSpec['zeroLineStyle'])} />}</Row>}
              {!special && g.type !== 'raster' && <Row label="Direction"><Seg value={g.horizontal ? 'h' : 'v'} options={[{ v: 'v', label: 'Vertical' }, { v: 'h', label: 'Horizontal' }]} onChange={(v) => set('horizontal', v === 'h')} /></Row>}
              {kind === 'grouped' && g.type === 'bar' && <Row label="Bars"><Seg value={g.stack ?? 'none'} options={[{ v: 'none', label: 'Side by side' }, { v: 'stacked', label: 'Stacked' }, { v: 'percent', label: '100%' }]} onChange={(v) => set('stack', v)} /></Row>}
              {brackets && <Row label="Connect means"><input type="checkbox" checked={!!g.connectMeans} onChange={(e) => onChange({ ...g, connectMeans: e.target.checked, connectMeansChosen: true })} /></Row>}
              {kind === 'column' && !special && ['dot', 'paired', 'bar', 'box', 'violin'].includes(g.type) && drawsPoints && <Row label="Point labels"><Seg value={g.pointLabels ?? 'none'} options={[{ v: 'none', label: 'None' }, { v: 'row', label: 'Row number' }, { v: 'custom', label: 'My labels' }]} onChange={(v) => set('pointLabels', v)} /></Row>}
              {g.type === 'heatmap' && <Row label="Colour scale"><select value={g.heatPalette ?? 'viridis'} onChange={(e) => set('heatPalette', e.target.value as GraphSpec['heatPalette'])}><option value="viridis">Viridis</option><option value="magma">Magma</option><option value="blues">Blues</option><option value="rdbu">Blue–red (diverging)</option></select></Row>}
              {g.type === 'heatmap' && <Row label="Values in cells"><input type="checkbox" checked={g.valueLabels !== 'none'} onChange={(e) => set('valueLabels', e.target.checked ? 'mean' : 'none')} /></Row>}
              {g.type === 'histogram' && <>
                <Row label="Bin width"><NumInput placeholder="automatic" value={g.histBin ?? ''} onChange={(e) => set('histBin', e.target.value === '' ? null : Math.max(1e-9, Number(e.target.value)))} /></Row>
                <Row label="First bin starts at"><NumInput placeholder="automatic" value={g.histStart ?? ''} onChange={(e) => set('histStart', e.target.value === '' ? null : Number(e.target.value))} /></Row>
                <Row label="Show"><Seg value={g.histMode ?? 'count'} options={[{ v: 'count', label: 'Counts' }, { v: 'percent', label: 'Percent' }, { v: 'cumulative', label: 'Cumulative %' }]} onChange={(v) => set('histMode', v as GraphSpec['histMode'])} /></Row>
              </>}
              {g.type === 'raster' && <Tip line="Raster plot">Raster: each column is a trial or cell, each value is an event time. Use “Change graph type” to go back to dots or bars.</Tip>}
            </Section>
          )}
          {kind === 'xy' && (
            <Section title="XY graph">
              <Row label="Points"><Seg value={g.xyPoints} options={[{ v: 'mean', label: 'Mean & error' }, { v: 'all', label: 'Each replicate' }]} onChange={(v) => set('xyPoints', v)} /></Row>
              {g.xyPoints === 'mean' && <Row label="Error"><select value={g.errorBar} onChange={(e) => set('errorBar', e.target.value as GraphSpec['errorBar'])}><option value="sd">SD</option><option value="sem">SEM</option><option value="ci95">95% CI</option><option value="range">Range</option><option value="none">None</option></select></Row>}
              <Row label="Fitted curve"><input type="checkbox" checked={g.showFit} onChange={(e) => set('showFit', e.target.checked)} /></Row>
              {g.showFit && sheet.analysis?.analysis === 'nonlinear' && <Row label="Band"><Seg value={g.fitBand ?? 'none'} options={[{ v: 'none', label: 'None' }, { v: 'ci', label: 'Confidence' }, { v: 'pi', label: 'Prediction' }]} onChange={(v) => set('fitBand', v)} /></Row>}
              {g.showFit && sheet.analysis?.compare?.kind === 'model' && <Row label="Other equation"><input type="checkbox" checked={!!g.showModel2} onChange={(e) => set('showModel2', e.target.checked)} /></Row>}
              <Row label="Connect means"><input type="checkbox" checked={g.connect} onChange={(e) => set('connect', e.target.checked)} /></Row>
            </Section>
          )}
          {kind === 'survival' && (
            <Section title="Survival curves">
              <Row label="Y axis"><Seg value={g.survPercent ? 'pct' : 'frac'} options={[{ v: 'pct', label: 'Percent' }, { v: 'frac', label: 'Fraction' }]} onChange={(v) => onChange({ ...g, survPercent: v === 'pct', ...(['Percent survival', 'Fraction surviving'].includes(g.yTitle) ? { yTitle: v === 'pct' ? 'Percent survival' : 'Fraction surviving' } : {}), yMin: null, yTick: null, yMax: null })} /></Row>
              <Row label="Censored ticks"><input type="checkbox" checked={g.showCensor} onChange={(e) => set('showCensor', e.target.checked)} /></Row>
              <Row label="95% CI band"><input type="checkbox" checked={g.showCIBand} onChange={(e) => set('showCIBand', e.target.checked)} /></Row>
              <Row label="Number at risk"><input type="checkbox" checked={!!g.showAtRisk} onChange={(e) => set('showAtRisk', e.target.checked)} /></Row>
            </Section>
          )}
          {kind === 'contingency' && (
            <Section title="Bars">
              <Row label="Layout"><Seg value={g.stacked ? 'stack' : 'side'} options={[{ v: 'stack', label: 'Stacked' }, { v: 'side', label: 'Side by side' }]} onChange={(v) => set('stacked', v === 'stack')} /></Row>
              <Row label="Values"><Seg value={g.percent ? 'pct' : 'n'} options={[{ v: 'pct', label: '% of row' }, { v: 'n', label: 'Counts' }]} onChange={(v) => onChange({ ...g, percent: v === 'pct', ...(['', 'Percent of group', 'Number of subjects'].includes(g.yTitle) ? { yTitle: v === 'pct' ? 'Percent of group' : 'Number of subjects' } : {}), yMin: null, yMax: null, yTick: null })} /></Row>
              <Row label="Bar width"><Size min={0.2} max={0.95} step={0.01} value={g.barWidth} onChange={(v) => set('barWidth', v)} lo={0.02} hi={1} real={ofColumns} /></Row>
            </Section>
          )}
          {kind === 'parts' && (
            <Section title="Pie chart">
              <Row label="Style"><Seg value={g.donut ? 'donut' : 'pie'} options={[{ v: 'pie', label: 'Pie' }, { v: 'donut', label: 'Donut' }]} onChange={(v) => set('donut', v === 'donut')} /></Row>
              <Row label="Labels"><Seg value={g.pieLabels} options={[{ v: 'percent', label: '%' }, { v: 'value', label: 'Value' }, { v: 'none', label: 'None' }]} onChange={(v) => set('pieLabels', v)} /></Row>
            </Section>
          )}
          {kind === 'multivar' && sheet.analysis?.analysis === 'pca' && sheet.result?.analysis === 'pca' && (
            <Section title="PCA graph">
              <Row label="Show"><select value={g.pcaPlot ?? 'scores'} onChange={(e) => set('pcaPlot', e.target.value as GraphSpec['pcaPlot'])}><option value="scores">Scores (each row)</option><option value="biplot">Biplot (scores + loadings)</option><option value="loadings">Loadings (each variable)</option><option value="scree">Scree plot (% of variance)</option></select></Row>
            </Section>
          )}
          {kind === 'multivar' && !(sheet.result?.analysis === 'pca' || sheet.result?.analysis === 'correlation_matrix') && (
            <Section title="Scatter plot">
              <Row label="Kind"><Seg value={g.mvPlot ?? 'scatter'} options={[{ v: 'scatter', label: 'Scatter' }, { v: 'bubble', label: 'Bubble' }, { v: 'volcano', label: 'Volcano' }]} onChange={(v) => set('mvPlot', v)} /></Row>
              <Row label={g.mvPlot === 'volcano' ? 'Fold change (log₂)' : 'X variable'}><select value={g.mvX} onChange={(e) => onChange({ ...g, mvX: Number(e.target.value), ...(!g.xTitle || g.xTitle === names[g.mvX] ? { xTitle: names[Number(e.target.value)] } : {}) })}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></Row>
              <Row label={g.mvPlot === 'volcano' ? 'P value' : 'Y variable'}><select value={g.mvY} onChange={(e) => onChange({ ...g, mvY: Number(e.target.value), ...(!g.yTitle || [names[g.mvY], `−log₁₀ ${names[g.mvY]}`].includes(g.yTitle) ? { yTitle: g.mvPlot === 'volcano' ? `−log₁₀ ${names[Number(e.target.value)]}` : names[Number(e.target.value)] } : {}) })}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></Row>
              {g.mvPlot === 'bubble' && <Row label="Bubble size"><select value={g.mvSize ?? 2} onChange={(e) => set('mvSize', Number(e.target.value))}>{names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></Row>}
              {g.mvPlot === 'volcano' && <>
                <Row label="|Fold change| ≥"><NumInput step={0.1} value={g.volcanoFC ?? 1} onChange={(e) => set('volcanoFC', Number(e.target.value))} /></Row>
                <Row label="P below"><NumInput step={0.01} value={g.volcanoP ?? 0.05} onChange={(e) => set('volcanoP', Number(e.target.value))} /></Row>
              </>}
              <Tip line="Changes with the analysis">A correlation-matrix analysis shows a heatmap here; PCA has its own graphs; clustering colours the points. A volcano plot takes log₂ fold change and raw P values; hits are labelled from the first text column.</Tip>
            </Section>
          )}

          {g.type !== 'heatmap' && !matrix && <Section title="Colours">
            <div className="seg pal-tabs">
              {([['categorical', 'Distinct'], ['sequential', 'Graded'], ['user', 'Yours']] as const).map(([k, l]) => <button key={k} className={palGroup === k ? 'on' : ''} onClick={() => setPalGroup(k)}>{l}</button>)}
            </div>
            <div className="palettes">
              {allPalettes().filter((p) => (p.kind ?? 'categorical') === palGroup || (palGroup === 'categorical' && p.source === 'ggprism')).map((p) => (
                <div key={p.name} className={`palette${g.palette === p.name ? ' on' : ''}`} onClick={() => onChange({ ...g, palette: p.name, colorOverrides: {} })} title={p.label} role="button">
                  <span className="swatches">{p.colors.slice(0, 8).map((c, i) => <i key={i} style={{ background: c }} />)}</span>
                  <span className="pname">{p.label}</span>
                  {p.kind === 'user' && <button className="pal-edit" title="Edit palette" onClick={(e) => { e.stopPropagation(); setEditPal(p); }}>✎</button>}
                </div>
              ))}
              {palGroup === 'user' && !allPalettes().some((p) => p.kind === 'user') && <Tip line="Make your own palette">Make your own palette from any colours — it is kept on this Mac and saved inside projects that use it.</Tip>}
            </div>
            <div className="row-btns">
              <button onClick={() => setEditPal('new')}>＋ New palette…</button>
              {(Object.keys(g.colorOverrides).length > 0) && <button onClick={() => onChange({ ...g, colorOverrides: {} })}>Reset data-set colours</button>}
            </div>
            <Tip line="One data set: click it first">To colour one data set, click it on the graph (or pick it under Data set) and choose a colour.</Tip>
            {hasFill && kind !== 'parts' && <Row label="Fill"><Seg value={g.fillMode} options={[{ v: 'filled', label: 'Filled' }, { v: 'outline', label: 'Outline' }]} onChange={(v) => set('fillMode', v)} /></Row>}
            {hasFill && kind !== 'parts' && <Row label="Border"><Seg value={g.borderColor} options={[{ v: 'black', label: 'Black' }, { v: 'match', label: 'Match fill' }]} onChange={(v) => set('borderColor', v)} /></Row>}
            {hasFill && <Row label="Opacity"><Percent min={0.1} max={1} step={0.05} value={g.fillOpacity} onChange={(v) => set('fillOpacity', v)} /></Row>}
          </Section>}

          {hasPoints && !matrix && sel !== null && (
            <Section title="Symbols (all data sets)">
              <Tip line={<>Only <b>{selName}</b></>}>You are formatting <b>{selName}</b> only — its symbol, size and point colour are above. To change every data set at once, choose “Global (all data sets)” under Data set.</Tip>
            </Section>
          )}
          {hasPoints && !matrix && sel === null && (
            <Section title="Symbols (all data sets)">
              {!drawsPoints && <p className="muted small">{['bar', 'box', 'violin'].includes(g.type) && !stacked ? <>No points on this graph. <button className="link" onClick={() => set('showPoints', true)}>Show points</button></> : 'This type of graph has no symbols.'}</p>}
              {drawsPoints && <div className="fp-row col"><span>Shape</span><ShapePicker value={g.pointShape} onChange={(v) => set('pointShape', v)} /></div>}
              {drawsPoints && <Row label="Size"><Size min={2} max={16} step={0.5} value={g.pointSize} onChange={(v) => set('pointSize', v)} lo={0.5} hi={60} /></Row>}
              {drawsPoints && kind !== 'nested' && !(g.type === 'meanerr' && kind === 'column') && <Row label="Colour"><Seg value={g.pointColor} options={[{ v: 'darker', label: 'Auto' }, { v: 'match', label: 'Fill' }, { v: 'black', label: 'Black' }, { v: 'white', label: 'White' }, { v: 'custom', label: 'Pick' }]} onChange={(v) => onChange({ ...g, pointColor: v, pointCustom: v === 'custom' ? g.pointCustom ?? '#1a1a1a' : g.pointCustom })} /></Row>}
              {drawsPoints && g.pointColor === 'custom' && <Row label="Point colour"><input type="color" value={g.pointCustom ?? '#1a1a1a'} onChange={(e) => set('pointCustom', e.target.value)} /></Row>}
              <Tip line="One data set: click it first">To colour one data set’s points differently, click it on the graph and use “Point colour”.</Tip>
              {spreads && <Row label="Spread"><Seg value={g.pointSpread ?? 'swarm'} options={[{ v: 'swarm', label: 'No overlap' }, { v: 'column', label: 'Narrow column' }]} onChange={(v) => set('pointSpread', v)} /></Row>}
              <Row label="Line width"><Size min={0.5} max={4} step={0.25} value={g.lineWidth} onChange={(v) => set('lineWidth', v)} lo={0.1} hi={12} /></Row>
            </Section>
          )}

          {categorical && !brackets && (
            <Section title="Significance & labels"><p className="muted small">This type of graph shows no significance brackets. The results are in the cards below the graph.</p></Section>
          )}
          {(brackets || kind === 'survival' || kind === 'contingency') && (
            <Section title="Significance & labels" highlight={selection?.kind === 'sig'}>
              {categorical && allSlots(sheet).filter((l) => markable(l.analysis?.test)).length > 0 && (
                <div className="marklist">
                  {allSlots(sheet).filter((l) => markable(l.analysis?.test)).map((l) => {
                    const setMark = (m: Partial<GraphMark>) => {
                      if (l.id === MAIN) { if (m.show !== undefined) set('showSig', m.show); if (m.symbol !== undefined) onSheet({ mark: { show: g.showSig, symbol: m.symbol } }); }
                      else onSheet(patchSlot(sheet, l.id, { mark: { ...l.mark, ...m } }));
                    };
                    return (
                      <div key={l.id} className="markrow">
                        <input type="checkbox" checked={l.mark.show} onChange={(e) => setMark({ show: e.target.checked })} title="Show on graph" />
                        <span className="mk-name" title={testName(l.result, l.analysis?.test)}>{testName(l.result, l.analysis?.test)}</span>
                        <select value={l.mark.symbol} onChange={(e) => setMark({ symbol: e.target.value })} title="Symbol">{SYMBOLS.map((x) => <option key={x} value={x}>{symbolName(x)}</option>)}</select>
                      </div>
                    );
                  })}
                  <Tip line="One symbol per analysis">Each analysis of this table can be marked with its own symbol — e.g. # for each group vs. a hypothetical value, * between groups.</Tip>
                </div>
              )}
              {!categorical && <Row label="Show results"><input type="checkbox" checked={g.showSig} onChange={(e) => set('showSig', e.target.checked)} /></Row>}
              {categorical && (Array.isArray((sheet.result as { cld?: unknown } | null)?.cld) && kind !== 'grouped' || g.sigMode === 'letters') && <Row label="Main test as"><Seg value={g.sigMode} options={[{ v: 'brackets', label: 'Brackets' }, { v: 'letters', label: 'Letters (CLD)' }]} onChange={(v) => set('sigMode', v)} /></Row>}
              {g.sigMode === 'letters' && (kind === 'grouped' || !Array.isArray((sheet.result as { cld?: unknown } | null)?.cld)) && <div className="fp-hint">Letters need a test that compares every pair of groups, for example a one-way ANOVA with Tukey. This graph shows brackets instead.</div>}
              {kind !== 'survival' && <Row label="Label"><Seg value={g.sigStyle} options={[{ v: 'stars', label: 'Symbols' }, { v: 'p', label: 'P value' }, { v: 'both', label: 'Both' }]} onChange={(v) => set('sigStyle', v)} /></Row>}
              {kind !== 'survival' && <StarScaleEditor onAddKey={() => {
                // one part per symbol on this graph, e.g. "vs 0: # P ≤ 0.05 …; between groups: * P ≤ 0.05 …"
                const used = allSlots(sheet).filter((l) => l.analysis && l.result && l.mark.show).map((l) => ({ symbol: l.mark.symbol, what: /^one_sample/.test(l.analysis!.test) ? `vs ${l.analysis!.mu ?? 0}` : 'between groups' }));
                const several = new Set(used.map((u) => u.symbol)).size > 1;
                onChange({ ...g, notes: [...(g.notes ?? []).filter((n) => n.id !== 'starkey'), { id: 'starkey', text: starKey(several ? used : used.map((u) => ({ symbol: u.symbol }))), x: 0.5, y: 0.97, size: 0.8 }] });
              }} />}
              {categorical && <Row label="Show ns"><input type="checkbox" checked={g.showNs} onChange={(e) => set('showNs', e.target.checked)} /></Row>}
              {categorical && (() => {
                // the bracket sliders only do something when there are brackets on the graph: say so when there are none
                let none = false;
                try { const geo = columnGeometry(sheet); none = geo.supported !== false && geo.brackets.length === 0 && geo.marks.length === 0 && geo.letters.length === 0; } catch { /* can't tell */ }
                if (!none || !allSlots(sheet).some((l) => l.result)) return null;
                return <div className="fp-hint"><b>No brackets on this graph yet.</b> No comparison is significant, so there is nothing to draw.{!g.showNs && <> Tick <button className="link" onClick={() => set('showNs', true)}>Show ns</button> to draw brackets for every comparison, then these settings change them.</>}</div>;
              })()}
              {categorical && (
                <>
                  <Row label="Bracket tips"><Size min={0} max={16} step={1} value={g.bracket?.tip ?? Math.max(4, g.fontSize * 0.4)} onChange={(v) => set('bracket', { ...g.bracket, tip: v })} hi={60} /></Row>
                  <Row label="Bracket line"><Percent min={0.4} max={3} step={0.1} value={g.bracket?.width ?? 1} onChange={(v) => set('bracket', { ...g.bracket, width: v })} /></Row>
                  <Row label="Bracket spacing"><Percent min={0.6} max={2} step={0.05} value={g.bracket?.gap ?? 1} onChange={(v) => set('bracket', { ...g.bracket, gap: v })} /></Row>
                  <Row label="Label size"><Percent min={0.6} max={2} step={0.05} value={g.bracket?.font ?? 1} onChange={(v) => set('bracket', { ...g.bracket, font: v })} /></Row>
                  <Row label="Distance from data"><Percent min={0} max={4} step={0.05} value={g.bracket?.offset ?? 1} onChange={(v) => set('bracket', { ...g.bracket, offset: v })} /></Row>
                  <Row label="Label above line"><Size min={-4} max={16} step={0.5} value={g.bracket?.labelGap ?? 2} onChange={(v) => set('bracket', { ...g.bracket, labelGap: v })} lo={-40} hi={60} /></Row>
                  <Row label="Shorten ends"><Size min={0} max={20} step={0.5} value={g.bracket?.inset ?? 0} onChange={(v) => set('bracket', { ...g.bracket, inset: v })} hi={60} /></Row>
                  <Row label="Symbols above columns"><Percent min={0} max={4} step={0.05} value={g.bracket?.markGap ?? 1} onChange={(v) => set('bracket', { ...g.bracket, markGap: v })} /></Row>
                  <p className="muted small">Drag any bracket or symbol on the graph up or down to place it exactly.</p>
                  <div className="row-btns">
                    {g.bracket && <button onClick={() => set('bracket', undefined)}>Reset bracket style</button>}
                    {!!g.sigHide?.length && <button onClick={() => set('sigHide', undefined)}>Show hidden brackets</button>}
                    {((g.sigShift && Object.keys(g.sigShift).length > 0) || (g.sigSide && Object.keys(g.sigSide).length > 0)) && <button onClick={() => onChange({ ...g, sigShift: undefined, sigSide: undefined })}>Put moved brackets back</button>}
                  </div>
                </>
              )}
              {categorical && <Row label="Above columns"><select value={g.valueLabels} onChange={(e) => set('valueLabels', e.target.value as GraphSpec['valueLabels'])}><option value="none">Nothing</option><option value="mean">Mean</option><option value="median">Median</option><option value="n">Sample size (n)</option></select></Row>}
              {!allSlots(sheet).some((l) => l.result) && <p className="muted small">Run an analysis to add significance to the graph.</p>}
            </Section>
          )}
        </>
      )}

      {tab === 'sets' && (
        <Section title={categorical ? 'Order, left to right' : 'Order'}>
          <div className="setlist">
            {order.map((n, i) => {
              const idx = names.indexOf(n);
              const hidden = !!g.seriesStyle?.[n]?.hidden;
              return (
                <div key={n + i} className={`setrow${sel === idx ? ' on' : ''}`} onClick={() => onSelect({ kind: 'group', index: idx })}>
                  {canHide && <input type="checkbox" title={`Show ${n} on the graph`} checked={!hidden} onChange={(e) => set('seriesStyle', { ...g.seriesStyle, [n]: { ...(g.seriesStyle?.[n] ?? {}), hidden: !e.target.checked } })} onClick={(e) => e.stopPropagation()} />}
                  {!matrix && !(kind === 'nested' && !hasFill) && <input type="color" className="swatch-in" value={groupColor(g.palette, g.colorOverrides, n, idx)} onClick={(e) => e.stopPropagation()} onChange={(e) => set('colorOverrides', { ...g.colorOverrides, [n]: e.target.value })} title="Colour of this data set" />}
                  <span>{n}</span>
                  {categorical && <span className="setbtns">
                    <button disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, 0); }} title="Top">⤒</button>
                    <button disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, i - 1); }} title="Up">↑</button>
                    <button disabled={i === order.length - 1} onClick={(e) => { e.stopPropagation(); move(i, i + 1); }} title="Down">↓</button>
                    <button disabled={i === order.length - 1} onClick={(e) => { e.stopPropagation(); move(i, order.length); }} title="Bottom">⤓</button>
                  </span>}
                </div>
              );
            })}
          </div>
          {categorical && <div className="row-btns"><button onClick={() => set('seriesOrder', [...order].reverse())}>Reverse order</button><button disabled={!g.seriesOrder} onClick={() => onChange({ ...g, seriesOrder: null })}>Reset</button></div>}
        </Section>
      )}

      {tab === 'axes' && (matrix || kind === 'parts') && (
        <Section title="Size">
          <div className="fp-row three"><span>{matrix ? 'Width (cm)' : 'Diameter (cm)'}</span>
            <NumInput min={2} max={40} step={0.5} value={matrix ? g.widthCm : Math.min(g.widthCm, g.heightCm)} onChange={(e) => { const v = Number(e.target.value) || 8; onChange({ ...g, widthCm: v, heightCm: v }); }} title="Size" /><span /><span />
          </div>
          <p className="muted small">{matrix ? 'A correlation matrix' : 'A pie'} has no axes.</p>
        </Section>
      )}
      {tab === 'axes' && !matrix && kind !== 'parts' && (
        <>
          <Section title="Frame and origin">
            <Row label="Axis style"><Seg value={g.axisStyle} options={[{ v: 'offset', label: 'Offset' }, { v: 'standard', label: 'Joined' }]} onChange={(v) => set('axisStyle', v)} /></Row>
            <Row label="Axis colour"><input type="color" value={g.axisColor || '#111111'} onChange={(e) => set('axisColor', e.target.value)} /></Row>
            <Row label="Thickness"><Size min={0.5} max={4} step={0.25} value={g.lineWidth} onChange={(v) => set('lineWidth', v)} lo={0.1} hi={12} /></Row>
            <Row label="Grid lines"><Seg value={g.grid} options={[{ v: 'none', label: 'None' }, { v: 'y', label: 'Y' }, { v: 'xy', label: 'X & Y' }]} onChange={(v) => set('grid', v)} /></Row>
            <Row label="Frame"><input type="checkbox" checked={g.frame} onChange={(e) => set('frame', e.target.checked)} /></Row>
            <div className="fp-row three"><span>Axis length (cm)</span>
              <NumInput min={2} max={40} step={0.5} value={g.widthCm} onChange={(e) => set('widthCm', Number(e.target.value) || 8)} title="X axis length" />
              <NumInput min={2} max={40} step={0.5} value={g.heightCm} onChange={(e) => set('heightCm', Number(e.target.value) || 8)} title="Y axis length" /><span />
            </div>
          </Section>
          {(
            <Section title="Left Y axis" highlight={selection?.kind === 'yaxis'}>
              {kind !== 'survival' && kind !== 'contingency' && !special && <Row label="Scale"><Seg value={g.yLog ? 'log' : 'lin'} options={[{ v: 'lin', label: 'Linear' }, { v: 'log', label: 'Log10' }]} onChange={(v) => onChange({ ...g, yLog: v === 'log', yMin: null, yMax: null, yTick: null })} /></Row>}
              <div className="fp-row three"><span>Min / max / tick</span><NumIn value={g.yMin} onSet={(v) => set('yMin', v)} /><NumIn value={g.yMax} onSet={(v) => set('yMax', v)} /><NumIn value={g.yTick} onSet={(v) => set('yTick', v)} placeholder="tick" disabled={g.yLog} /></div>
              <Row label="Minor ticks"><input type="checkbox" checked={g.yMinor} onChange={(e) => set('yMinor', e.target.checked)} /></Row>
              <Row label="Decimals"><select value={g.yDecimals ?? -1} onChange={(e) => set('yDecimals', Number(e.target.value) < 0 ? null : Number(e.target.value))}><option value={-1}>Auto</option>{[0, 1, 2, 3, 4].map((d) => <option key={d} value={d}>{d}</option>)}</select></Row>
              <div className="fp-row three"><span>Prefix / suffix</span><input value={g.yPrefix} onChange={(e) => set('yPrefix', e.target.value)} placeholder="prefix" /><input value={g.ySuffix} onChange={(e) => set('ySuffix', e.target.value)} placeholder="suffix" /><span /></div>
              {categorical && !special && !g.yLog && (
                <div className="fp-row three"><span>Break from / to</span>
                  <NumIn value={g.yBreak?.from ?? null} placeholder="from" onSet={(v) => set('yBreak', v === null ? null : { from: v, to: Math.max(v, g.yBreak?.to ?? v * 2) })} />
                  <NumIn value={g.yBreak?.to ?? null} placeholder="to" onSet={(v) => set('yBreak', v === null ? null : { from: g.yBreak?.from ?? v / 2, to: v })} /><span />
                </div>
              )}
              {categorical && !special && !g.yLog && g.yBreak && <p className="muted small">{g.yBreak.to > g.yBreak.from ? 'Both values have to be inside the axis, with some axis left above and below the break. Otherwise the axis is drawn whole.' : 'The second value has to be larger than the first.'}</p>}
            </Section>
          )}
          {kind === 'xy' && (
            <Section title="Right Y axis">
              <div className="varpick">{names.map((n) => <label key={n} className="check"><input type="checkbox" checked={!!g.rightSeries?.includes(n)} onChange={(e) => set('rightSeries', e.target.checked ? [...(g.rightSeries ?? []), n] : (g.rightSeries ?? []).filter((x) => x !== n))} /> {n}</label>)}</div>
              {(g.rightSeries?.length ?? 0) > 0 && (<>
                <Row label="Title"><input value={g.y2Title ?? ''} onChange={(e) => set('y2Title', e.target.value)} /></Row>
                <div className="fp-row three"><span>Min / max</span><NumIn value={g.y2Min ?? null} onSet={(v) => set('y2Min', v)} /><NumIn value={g.y2Max ?? null} onSet={(v) => set('y2Max', v)} /><span /></div>
              </>)}
              <p className="muted small">Tick a data set to plot it against a second axis on the right.</p>
            </Section>
          )}
          {(
            <Section title="X axis" highlight={selection?.kind === 'xaxis'}>
              <Row label="Labels"><Seg value={g.xLabelAngle} options={[{ v: 0, label: 'Horizontal' }, { v: 45, label: '45°' }, { v: 90, label: '90°' }]} onChange={(v) => set('xLabelAngle', v)} /></Row>
              {(kind === 'column' || kind === 'nested') && !special && (
                <Row label="Gap after column">
                  <input placeholder="e.g. 2 (or 2, 4)" defaultValue={(g.gapsAfter ?? []).map((x) => x + 1).join(', ')} key={(g.gapsAfter ?? []).join()}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    onBlur={(e) => { const v = e.target.value.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0).map((n) => n - 1), old = g.gapsAfter ?? []; if (v.join() !== old.join()) set('gapsAfter', v); else e.target.value = old.map((x) => x + 1).join(', '); }} />
                </Row>
              )}
              {categorical && !special && (
                <div className="xrows">
                  {(g.xRows ?? []).map((row, k) => (
                    <div key={k} className="xrow">
                      <input className="xr-label" value={row.label} placeholder="Row name" onChange={(e) => set('xRows', (g.xRows ?? []).map((r, j) => (j === k ? { ...r, label: e.target.value } : r)))} />
                      {xNames.map((n) => <input key={n} className="xr-val" title={n} placeholder={n.slice(0, 6)} value={row.values[n] ?? ''} onChange={(e) => set('xRows', (g.xRows ?? []).map((r, j) => (j === k ? { ...r, values: { ...r.values, [n]: e.target.value } } : r)))} />)}
                      <button className="link" title="Remove row" onClick={() => set('xRows', (g.xRows ?? []).filter((_, j) => j !== k))}>×</button>
                    </div>
                  ))}
                  <button onClick={() => set('xRows', [...(g.xRows ?? []), { label: 'Drug', values: {} }])}>＋ Label row under axis</button>
                  <p className="muted small">E.g. a "Drug" row with − − + + under the column names. Type − with ⌥-hyphen.</p>
                </div>
              )}
              {(kind === 'xy' || kind === 'survival' || kind === 'multivar' || numericX) && (
                <>
                  {kind === 'xy' && <Row label="Scale"><Seg value={g.xLog ? 'log' : 'lin'} options={[{ v: 'lin', label: 'Linear' }, { v: 'log', label: 'Log10' }]} onChange={(v) => onChange({ ...g, xLog: v === 'log', xMin: null, xMax: null, xTick: null })} /></Row>}
                  <div className="fp-row three"><span>Min / max / tick</span><NumIn value={g.xMin} onSet={(v) => set('xMin', v)} /><NumIn value={g.xMax} onSet={(v) => set('xMax', v)} /><NumIn value={g.xTick} onSet={(v) => set('xTick', v)} placeholder="tick" disabled={g.xLog} /></div>
                </>
              )}
            </Section>
          )}
        </>
      )}

      {editPal && (
        <PaletteEditor start={editPal === 'new' ? null : editPal} seed={paletteColors(g.palette).map((c, i) => (i < names.length ? groupColor(g.palette, g.colorOverrides, names[i], i) : c)).slice(0, 8)}
          existing={allPalettes().map((p) => p.label)}
          onSave={(p) => { saveUserPalette(p); setEditPal(null); setPalGroup('user'); onChange({ ...g, palette: p.name, colorOverrides: {} }); bump((x) => x + 1); }}
          onDelete={editPal !== 'new' ? () => { deleteUserPalette(editPal.name); if (g.palette === editPal.name) onChange({ ...g, palette: 'okabe_ito' }); setEditPal(null); bump((x) => x + 1); } : undefined}
          onClose={() => setEditPal(null)} />
      )}

      {tab === 'text' && (
        <>
          <Section title="Titles" highlight={selection?.kind === 'title'}>
            <Row label="Graph title"><input value={g.title} placeholder="(none)" onChange={(e) => set('title', e.target.value)} /></Row>
            {kind !== 'parts' && !matrix && <Row label="Y axis title"><input value={g.yTitle} onChange={(e) => set('yTitle', e.target.value)} /></Row>}
            {kind !== 'parts' && !matrix && <Row label="X axis title"><input value={g.xTitle} placeholder="(none)" onChange={(e) => set('xTitle', e.target.value)} /></Row>}
            {kind !== 'column' && kind !== 'nested' && !matrix && <Row label="Legend"><input type="checkbox" checked={g.showLegend} onChange={(e) => set('showLegend', e.target.checked)} /></Row>}
            {kind !== 'column' && kind !== 'nested' && !matrix && kind !== 'parts' && g.showLegend && <LegendPlace g={g} set={set} />}
          </Section>
          {<Section title="Text on the graph">
            {(g.notes ?? []).map((n) => (
              <div key={n.id} className={`note-row${selection?.kind === 'note' && selection.id === n.id ? ' on' : ''}`} onClick={() => onSelect({ kind: 'note', id: n.id })}>
                <span>{n.text || '(empty)'}</span>
                <button className="link danger" onClick={(e) => { e.stopPropagation(); set('notes', (g.notes ?? []).filter((x) => x.id !== n.id)); }}>×</button>
              </div>
            ))}
            <button onClick={() => { const n = newNote(); set('notes', [...(g.notes ?? []), n]); onSelect({ kind: 'note', id: n.id }); }}>＋ Add text</button>
          </Section>}
          <Section title="Fonts">
            <Row label="Font"><select value={g.fontFamily} onChange={(e) => set('fontFamily', e.target.value)}>
              <option value="Arial, Helvetica, sans-serif">Arial</option><option value="Helvetica, Arial, sans-serif">Helvetica</option>
              <option value="'Times New Roman', Times, serif">Times New Roman</option><option value="Verdana, sans-serif">Verdana</option><option value="'Courier New', monospace">Courier New</option>
            </select></Row>
            <Row label="Size (pt)"><NumInput late min={3} max={48} step={0.5} value={+(g.fontSize * PER_PX.pt).toFixed(2)} title="Size of the text when the graph is printed at its own size" onChange={(e) => set('fontSize', +(Number(e.target.value) / PER_PX.pt).toFixed(3) || 12)} /></Row>
            <Row label="Bold titles"><input type="checkbox" checked={g.boldTitles} onChange={(e) => set('boldTitles', e.target.checked)} /></Row>
          </Section>
        </>
      )}
    </div>
  );
}


/** What one, two, three and four symbols mean, for the whole project. */
function StarScaleEditor({ onAddKey }: { onAddKey: () => void }) {
  const sc = getStarScale();
  const setCut = (i: number, v: string) => {
    const x = Number(v.replace(',', '.'));
    if (!Number.isFinite(x) || x <= 0 || x >= 1) return;
    const cuts = [...sc.cuts]; cuts[i] = x; setStarScale({ ...sc, cuts });
  };
  const rel = sc.inclusive ? '≤' : '<';
  return (
    <div className="starscale">
      <div className="starscale-head">What the symbols mean <span className="muted small">(all graphs and tables in this project)</span></div>
      {sc.cuts.map((c, i) => (
        <label key={`${i}-${c}`} className="star-row">
          <span className="star-sym">{'*'.repeat(i + 1)}</span>
          <span className="muted">P</span>
          <select value={sc.inclusive ? 'le' : 'lt'} onChange={(e) => setStarScale({ ...sc, inclusive: e.target.value === 'le' })} title="P at or below the cut-off (≤), or strictly below it (<)">
            <option value="le">≤</option><option value="lt">&lt;</option>
          </select>
          <input aria-label={`${['One', 'Two', 'Three', 'Four', 'Five', 'Six'][i]} star${i ? 's' : ''} below`} defaultValue={String(c)} onBlur={(e) => setCut(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        </label>
      ))}
      <Row label="Multiple comparisons"><Seg value={sc.basis} options={[{ v: 'adjusted', label: 'Adjusted P' }, { v: 'unadjusted', label: 'Unadjusted P' }]} onChange={(v) => setStarScale({ ...sc, basis: v as 'adjusted' | 'unadjusted' })} /></Row>
      <div className="starscale-actions">
        <button className="small" onClick={() => setStarScale(DEFAULT_STAR_SCALE)}>Standard (0.05, 0.01, 0.001, 0.0001)</button>
        <button className="small" onClick={onAddKey} title="Adds the key as a text box you can move and edit">Add the key to the graph</button>
      </div>
      <Tip line={`* P ${rel} ${sc.cuts[0]} … ${'*'.repeat(sc.cuts.length)} P ${rel} ${sc.cuts[sc.cuts.length - 1]}`}>
        A P value gets the most symbols whose cut-off it meets. With multiple comparisons (post tests, multiple t tests) the symbols come from the multiplicity-adjusted P by default, the P that the comparison is judged by; the result tables show both. Other symbols (#, †, …) follow the same cut-offs.
      </Tip>
    </div>
  );
}
