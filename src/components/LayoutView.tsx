// Figure layout editor: place live graphs, text, shapes, arrows and images on a page, align them with
// smart guides, add panel letters, check the figure before submission and export it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Selection, Sheet } from '../types';
import { linedUp } from '../graph/arrange';
import GraphSVG, { graphSize, type EditTarget } from '../graph/GraphSVG';
import { HOW_TO_ZOOM, usePinchZoom, ZOOM_MAX } from '../pinch';
import { MM, autoLetterOf, letterOf, newItem, presets, type FigureLayout, type LayoutItem, type LayoutItemType } from '../model/layout';
import { exportMarkup, saveBinary, exportRCode, setExportRCode, saveScriptsBeside } from '../export';
import { figureScripts, fileSafe } from '../model/rscript';
import { colourBlindClashes, fingerprint, graphColours, journalPresets, sourceDataWorkbook } from '../model/figure';
import { renameRow, renameSeries, seriesNames } from '../model/extract';
import { ICONS, iconByName } from '../model/icons';
import { moveOnGraph } from '../model/views';
import { follow } from '../drag';
import { applyTableChange } from '../model/tableChange';
import { Splitter, resizer, useStoredSize } from './Splitter';
import { exportPPTX } from '../model/pptx';
import FormatPanel from './FormatPanel';
import LookPanel from './LookPanel';
import Tip from './Tip';
import NumInput from './NumInput';
import { Percent } from './Measure';
import { useMenuClose } from './menuClose';

interface Props {
  layout: FigureLayout; sheets: Sheet[]; onChange: (l: FigureLayout, history?: boolean) => void; notify: (m: string) => void;
  /** change a panel's experiment (its graph settings) straight from the figure */
  onSheet: (id: string, patch: Partial<Sheet>) => void;
  onOpenSheet: (id: string) => void;
}

const PT = 1.3333; // px per pt

export function itemHeight(it: LayoutItem, sheets: Sheet[]) {
  if (it.type !== 'graph') return it.h;
  const s = sheets.find((x) => x.id === it.sheetId);
  if (!s) return it.h;
  const sz = graphSize(s);
  return (it.w * sz.height) / sz.width;
}

interface EditProps { onLetter?: (itemId: string, patch: Partial<LayoutItem>) => void; editId?: string | null; selection?: Selection; onSelectEl?: (s: Selection) => void; onEditText?: (t: EditTarget) => void; onDouble?: (it: LayoutItem) => void; onNoteMove?: (sheetId: string, id: string, x: number, y: number) => void }
/** An image item: cropped, with brightness/contrast and an optional scale bar. */
function ImageEl({ it, x, y, w, h }: { it: LayoutItem; x: number; y: number; w: number; h: number }) {
  const pw = it.pxW ?? 1000, ph = it.pxH ?? (pw * Math.abs(h)) / Math.max(1e-6, Math.abs(w));
  const c = it.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const vw = pw * (1 - c.l - c.r), vh = ph * (1 - c.t - c.b);
  const ct = it.contrast ?? 1, br = it.brightness ?? 0;
  const filt = ct !== 1 || br !== 0;
  const fid = `imf-${it.id}`;
  const fn = { type: 'linear', slope: ct, intercept: 0.5 * (1 - ct) + br };
  let bar = null;
  if (it.umPerPx && it.scaleBarUm) {
    const len = (it.scaleBarUm / it.umPerPx) * (w / vw);
    const col = it.scaleBarColor ?? '#ffffff';
    const m = Math.max(4, w * 0.04);
    const thick = Math.max(2, h * 0.012);
    const fsz = Math.max(7, Math.min(14, h * 0.05));
    bar = (
      <g>
        <rect x={x + w - m - len} y={y + h - m - thick} width={len} height={thick} fill={col} />
        <text x={x + w - m - len / 2} y={y + h - m - thick - 3} textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize={fsz} fontWeight={700} fill={col}>{it.scaleBarUm} µm</text>
      </g>
    );
  }
  return (
    <g>
      {filt && <defs><filter id={fid} colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncR {...fn} /><feFuncG {...fn} /><feFuncB {...fn} /></feComponentTransfer></filter></defs>}
      <svg x={x} y={y} width={w} height={h} viewBox={`${c.l * pw} ${c.t * ph} ${vw} ${vh}`} preserveAspectRatio="none" overflow="hidden">
        <image href={it.src} x={0} y={0} width={pw} height={ph} preserveAspectRatio="none" filter={filt ? `url(#${fid})` : undefined} />
      </svg>
      {bar}
    </g>
  );
}

const layerName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'item';

export function LayoutSVG({ layout, sheets, selected = [], guides = [], forExport, onDown, zoom = 1, editId, selection, onSelectEl, onEditText, onDouble, onNoteMove, meta, onLetter }: { layout: FigureLayout; sheets: Sheet[]; selected?: string[]; guides?: { x?: number; y?: number }[]; forExport?: boolean; onDown?: (e: React.PointerEvent, it: LayoutItem, mode: 'move' | 'resize') => void; zoom?: number; meta?: string } & EditProps) {
  const W = layout.widthMm * MM, H = layout.heightMm * MM;
  /** panel letter in the top-left corner: drag to shift it, double-click to change it */
  const drawLetter = (it: LayoutItem, letter: string, x: number, y: number) => {
    if (!letter) return null;
                  const lx = x + 1 + (it.labelDx ?? 0) * MM, ly = y + layout.letterSize * PT + (it.labelDy ?? 0) * MM;
                  return <text x={lx} y={ly} fontFamily="Arial, Helvetica, sans-serif" fontWeight={700} fontSize={layout.letterSize * PT}
                    style={!forExport && onLetter ? { cursor: 'move' } : undefined}
                    onPointerDown={!forExport && onLetter ? (e) => {
                      e.stopPropagation();
                      const svg = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!;
                      const m = svg.getScreenCTM()!.inverse();
                      const p0 = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
                      const el = e.currentTarget as SVGTextElement;
                      let d = { x: 0, y: 0 };
                      const move = (ev: PointerEvent) => { const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); d = { x: p.x - p0.x, y: p.y - p0.y }; el.setAttribute('transform', `translate(${d.x},${d.y})`); };
                      follow(move, (cancelled) => { el.removeAttribute('transform'); if (!cancelled && Math.abs(d.x) + Math.abs(d.y) > 1) onLetter(it.id, { labelDx: Math.round(((it.labelDx ?? 0) + d.x / MM) * 10) / 10, labelDy: Math.round(((it.labelDy ?? 0) + d.y / MM) * 10) / 10 }); });
                    } : undefined}
                    onDoubleClick={!forExport && onEditText ? (e) => { e.stopPropagation(); const r = (e.currentTarget as SVGGraphicsElement).getBoundingClientRect(); onEditText({ key: `letter:${it.id}` as EditTarget['key'], x: r.left, y: r.top, w: 80, value: letter }); } : undefined}>{letter}</text>;
  };
  const gridMm = layout.grid?.on ? layout.grid.mm : 0;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={W * zoom} height={H * zoom} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', background: layout.background }}>
      {meta && <metadata>{meta}</metadata>}
      <defs><marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="context-stroke" /></marker></defs>
      <rect width={W} height={H} fill={layout.background} />
      {!forExport && gridMm > 0 && (
        <g stroke="#7b8cff" strokeOpacity={0.18} strokeWidth={0.5} pointerEvents="none">
          {Array.from({ length: Math.floor(layout.widthMm / gridMm) + 1 }, (_, k) => <line key={`gx${k}`} x1={k * gridMm * MM} x2={k * gridMm * MM} y1={0} y2={H} />)}
          {Array.from({ length: Math.floor(layout.heightMm / gridMm) + 1 }, (_, k) => <line key={`gy${k}`} y1={k * gridMm * MM} y2={k * gridMm * MM} x1={0} x2={W} />)}
        </g>
      )}
      {layout.items.map((it, idx) => {
        const x = it.x * MM, y = it.y * MM, w = it.w * MM, h = itemHeight(it, sheets) * MM;
        const sw = (it.strokeWidth ?? 1) * PT;
        let el = null;
        let lname = `${it.type}_${idx + 1}`;
        if (it.type === 'graph') {
          const s = sheets.find((q) => q.id === it.sheetId);
          if (s) {
            const sz = graphSize(s);
            const sc = w / sz.width;
            const letter = letterOf(layout, it);
            lname = `Panel_${letter.replace(/[()]/g, '') || idx + 1}_${s.name}`;
            el = (
              <g>
                <g transform={`translate(${x},${y}) scale(${sc})`}>
                  {editId === it.id && !forExport
                    ? <g onPointerDown={it.locked ? undefined : (e) => onDown?.(e, it, 'move')} style={{ cursor: it.locked ? 'default' : 'move' }}>
                        <GraphSVG sheet={s} selection={selection ?? null} onSelect={onSelectEl} onEdit={onEditText} onNoteMove={(id, nx, ny) => onNoteMove?.(s.id, id, nx, ny)} />
                      </g>
                    : <GraphSVG sheet={s} forExport />}
                </g>
                {drawLetter(it, letter, x, y)}
              </g>
            );
          } else el = <rect x={x} y={y} width={w} height={h} fill="#fee" stroke="#c33" />;
        } else if (it.type === 'text') {
          el = <text x={x} y={y + (it.fontSize ?? 10) * PT} fontFamily="Arial, Helvetica, sans-serif" fontSize={(it.fontSize ?? 10) * PT} fontWeight={it.bold ? 700 : 400} fill={it.color}>
            {(it.text ?? '').split('\n').map((ln, i) => <tspan key={i} x={x} dy={i === 0 ? 0 : (it.fontSize ?? 10) * PT * 1.2}>{ln}</tspan>)}
          </text>;
        } else if (it.type === 'rect') el = <rect x={x} y={y} width={w} height={h} fill={it.fill ?? 'none'} stroke={it.stroke} strokeWidth={sw} />;
        else if (it.type === 'ellipse') el = <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={it.fill ?? 'none'} stroke={it.stroke} strokeWidth={sw} />;
        else if (it.type === 'line' || it.type === 'arrow') el = <line x1={x} y1={y} x2={x + w} y2={y + h} stroke={it.stroke} strokeWidth={sw} markerEnd={it.type === 'arrow' ? 'url(#arrowhead)' : undefined} />;
        else if (it.type === 'image' && it.src) { const L = letterOf(layout, it); el = <g><ImageEl it={it} x={x} y={y} w={w} h={h} />{drawLetter(it, L, x, y)}</g>; if (L) lname = `Panel_${L.replace(/[()]/g, '')}_image`; }
        else if (it.type === 'bracket') {
          const fsz = (it.fontSize ?? 10) * PT;
          el = <g><path d={`M${x},${y + h}V${y}H${x + w}V${y + h}`} fill="none" stroke={it.stroke} strokeWidth={sw} />
            <text x={x + w / 2} y={y - 2} textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize={fsz} fontWeight={/^[*#†§]+$/.test(it.text ?? '') ? 700 : 400} fill={it.color}>{it.text}</text></g>;
        } else if (it.type === 'icon') {
          const ic = iconByName(it.icon);
          el = <g transform={`translate(${x},${y}) scale(${w / 24},${h / 24})`}>
            <path d={ic.d} fill={ic.stroke ? 'none' : it.color} stroke={ic.stroke ? it.color : 'none'} strokeWidth={ic.stroke ? 1.6 : 0} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>;
          lname = `icon_${ic.name}`;
        }
        if (it.type === 'text') lname = `text_${(it.text ?? '').slice(0, 20)}`;
        const isSel = selected.includes(it.id);
        const bx = Math.min(x, x + w), by = Math.min(y, y + h), bw = Math.max(Math.abs(w), 6), bh = Math.max(Math.abs(h), it.type === 'text' ? (it.fontSize ?? 10) * PT * 1.3 * Math.max(1, (it.text ?? '').split('\n').length) : 6);
        return (
          <g key={it.id} id={forExport ? `${layerName(lname)}_${idx + 1}` : undefined}>
            {el}
            {!forExport && editId === it.id && <>
              <rect x={bx - 3} y={by - 3} width={bw + 6} height={bh + 6} fill="none" stroke="#7b5cff" strokeWidth={1.5} rx={4} pointerEvents="none" />
              {!it.locked && <rect x={bx + bw - 4} y={by + bh - 4} width={9} height={9} rx={2} fill="#7b5cff" style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => onDown?.(e, it, 'resize')} />}
            </>}
            {!forExport && editId !== it.id && (
              <>
                <rect x={bx - 2} y={by - 2} width={bw + 4} height={bh + 4} fill="transparent" stroke={isSel ? '#2f7cf6' : 'transparent'} strokeDasharray={isSel ? '4 3' : undefined}
                  style={{ cursor: it.locked ? 'default' : 'move' }} onPointerDown={(e) => onDown?.(e, it, 'move')} onDoubleClick={() => onDouble?.(it)} />
                {isSel && !it.locked && <rect x={(it.type === 'line' || it.type === 'arrow' ? x + w : bx + bw) - 4} y={(it.type === 'line' || it.type === 'arrow' ? y + h : by + bh) - 4} width={8} height={8} fill="#2f7cf6" style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => onDown?.(e, it, 'resize')} />}
              </>
            )}
          </g>
        );
      })}
      {!forExport && guides.map((gd, i) => gd.x !== undefined ? <line key={i} x1={gd.x * MM} x2={gd.x * MM} y1={0} y2={H} stroke="#e8336b" strokeWidth={0.8} /> : <line key={i} x1={0} x2={W} y1={gd.y! * MM} y2={gd.y! * MM} stroke="#e8336b" strokeWidth={0.8} />)}
    </svg>
  );
}

function preflight(layout: FigureLayout, sheets: Sheet[]) {
  const out: { level: 'warn' | 'ok'; text: string }[] = [];
  layout.items.forEach((it, i) => {
    const name = it.type === 'graph' ? `Graph “${sheets.find((s) => s.id === it.sheetId)?.name ?? '?'}”` : `${it.type} ${i + 1}`;
    if (it.type === 'text' && (it.fontSize ?? 10) < 6) out.push({ level: 'warn', text: `${name}: text is ${it.fontSize} pt — most journals require at least 6 pt.` });
    if (it.type === 'graph') {
      const s = sheets.find((q) => q.id === it.sheetId);
      if (s) {
        const sc = (it.w * MM) / graphSize(s).width;
        const pt = s.graph.fontSize * 0.75 * sc;
        if (pt < 6) out.push({ level: 'warn', text: `${name}: axis text prints at ${pt.toFixed(1)} pt (minimum 6 pt). Enlarge the graph or its font.` });
        if (s.graph.lineWidth * 0.75 * sc < 0.25) out.push({ level: 'warn', text: `${name}: lines print thinner than 0.25 pt.` });
        const clash = colourBlindClashes(graphColours(s).slice(0, Math.max(2, seriesNames(s.data).length)))[0];
        if (clash) out.push({ level: 'warn', text: `${name}: ${clash.a} and ${clash.b} look almost the same with ${clash.type}. Try a colour-blind-safe palette (Okabe–Ito, Tol bright).` });
        if (layout.exported && layout.exported.prints[s.id] && layout.exported.prints[s.id] !== fingerprint(s)) out.push({ level: 'warn', text: `${name}: data or formatting changed since the figure was exported on ${new Date(layout.exported.time).toLocaleString()}.` });
      }
    }
    if (it.type === 'image' && it.src) {
      const px = Number((it as LayoutItem & { pxW?: number }).pxW ?? 0);
      if (px && px / (it.w / 25.4) < 300) out.push({ level: 'warn', text: `${name}: image resolution is about ${Math.round(px / (it.w / 25.4))} dpi (300 dpi recommended).` });
    }
    const h = itemHeight(it, sheets);
    if (it.x < 0 || it.y < 0 || it.x + Math.max(it.w, 0) > layout.widthMm + 0.5 || it.y + Math.max(h, 0) > layout.heightMm + 0.5) out.push({ level: 'warn', text: `${name}: extends beyond the page.` });
  });
  if (!out.length) out.push({ level: 'ok', text: 'No problems found: text ≥ 6 pt, lines ≥ 0.25 pt, colours readable for colour-blind readers, everything on the page.' });
  return out;
}

/** The small drawings on the buttons of the figure editor, all in one line weight. */
const FIGURE_ICONS: Record<string, string> = {
  text: 'M3 4V2.8h10V4M8 2.8v10.4M6 13.2h4', rect: 'M2.5 3.5h11v9h-11z', ellipse: 'M8 3.2c3.3 0 5.7 2 5.7 4.8S11.3 12.8 8 12.8 2.3 10.800 2.3 8 4.700 3.2 8 3.2z', line: 'M3 13L13 3', arrow: 'M3 13L13 3M7.500 3H13v5.500', bracket: 'M2.500 11V6h11v5M8 2.200v2.200M7 2.700l2 1.200M9 2.700l-2 1.200',
  image: 'M2.300 3h11.400v10H2.300zM2.500 11l3.300-3.400 2.500 2.500 1.900-1.900 3.300 3.200M10.600 5.800h.01', icons: 'M5 2.300l1.800 3.300H3.200zM10.800 2.300a1.700 1.700 0 110 3.400 1.700 1.700 0 010-3.400zM3.200 9.800h3.600v3.600H3.200zM10.800 9.500l2 1.900-2 2-2-2z',
  al: 'M2.500 2v12M5 4.800h8M5 10.800h5', ac: 'M8 2v12M4 4.800h8M5.500 10.800h5', ar: 'M13.500 2v12M3 4.800h8M6 10.800h5', at: 'M2 2.500h12M4.800 5v8M10.800 5v5', am: 'M2 8h12M4.800 4v8M10.800 5.500v5', ab: 'M2 13.500h12M4.800 3v8M10.800 6v5', dh: 'M2 2.500v11M14 2.500v11M6.300 5h3.400v6H6.300z', dv: 'M2.500 2h11M2.500 14h11M5 6.300h6v3.400H5z',
  front: 'M2.500 2.500h7v7h-7zM12 6.500h1.500v7h-7V12', back: 'M6.500 6.500h7v7h-7zM4 9.500H2.500v-7h7V4', copy: 'M5.500 5.500h8v8h-8zM3.500 10.500h-1v-8h8v1', group: 'M2.500 5V2.500H5M11 2.500h2.500V5M13.500 11v2.500H11M5 13.500H2.500V11M5.500 5.500h5v5h-5z', ungroup: 'M2.500 2.500h5v5h-5zM8.500 8.500h5v5h-5z', lock: 'M3.500 7.300h9v6.200h-9zM5.500 7.300V5a2.500 2.500 0 014.800-1', locked: 'M3.500 7.300h9v6.200h-9zM5.500 7.300V5a2.500 2.500 0 015 0v2.300', grid: 'M2.500 2.500h11v11h-11zM6.200 2.500v11M9.800 2.500v11M2.500 6.200h11M2.500 9.800h11', bin: 'M2.800 4.300h10.400M6 4.200V2.500h4v1.700M4.200 4.500l.6 9h6.400l.6-9M6.700 7v4M9.300 7v4'
};
const FI = ({ n }: { n: string }) => <svg className="fi" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={FIGURE_ICONS[n]} /></svg>;

export default function LayoutView({ layout, sheets, onChange, notify, onSheet, onOpenSheet }: Props) {
  const [sel, setSel] = useState<string[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const [elSel, setElSel] = useState<Selection>(null);
  const [textEdit, setTextEdit] = useState<EditTarget | null>(null);
  const [gallery, setGallery] = useState(false);
  const [unify, setUnify] = useState({ pt: 7, line: 0.75, font: 'Arial, Helvetica, sans-serif' });
  const [zoom, setZoom] = useState(1), pageRef = useRef<HTMLDivElement>(null); usePinchZoom(pageRef, zoom, setZoom);
  const [drag, setDrag] = useState<{ ids: string[]; mode: 'move' | 'resize'; sx: number; sy: number; orig: LayoutItem[] } | null>(null);
  const [temp, setTemp] = useState<LayoutItem[] | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }[]>([]);
  const [cols, setCols] = useState(2);
  const wrap = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const L = temp ? { ...layout, items: temp } : layout;
  const selItems = L.items.filter((i) => sel.includes(i.id));
  const one = selItems.length === 1 ? selItems[0] : null;
  const set = (patch: Partial<FigureLayout>) => onChange({ ...layout, ...patch });
  const setItems = (items: LayoutItem[]) => onChange({ ...layout, items });
  const patchItem = (id: string, p: Partial<LayoutItem>) => setItems(layout.items.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const add = (type: LayoutItemType, extra: Partial<LayoutItem> = {}) => {
    const it = newItem(type, 10 + (layout.items.length % 6) * 6, 10 + (layout.items.length % 6) * 6, extra);
    setItems([...layout.items, it]); setSel([it.id]);
  };
  const graphs = useMemo(() => layout.items.filter((i) => i.type === 'graph'), [layout.items]);
  const [dropping, setDropping] = useState(false);
  const [sideW, setSideW, resetSideW] = useStoredSize('tessera.figureSideW2', 340, 280, 640);

  // ---- dragging with smart guides
  const onDown = (e: React.PointerEvent, it: LayoutItem, mode: 'move' | 'resize') => {
    e.stopPropagation();
    if (it.locked) { setSel([it.id]); return; }
    const withGroup = (id: string) => { const gi = layout.items.find((q) => q.id === id)?.group; return gi ? layout.items.filter((q) => q.group === gi).map((q) => q.id) : [id]; };
    const ids = e.shiftKey ? Array.from(new Set([...sel, ...withGroup(it.id)])) : sel.includes(it.id) ? sel : withGroup(it.id);
    setSel(ids);
    if (it.type === 'graph' && !e.shiftKey && ids.length === 1) { if (editId !== it.id) setElSel(null); setEditId(it.id); }
    else if (editId && (ids.length > 1 || !ids.includes(editId))) { setEditId(null); setElSel(null); }
    // shapes attached to a graph travel with it
    const free = ids.filter((id) => !layout.items.find((q) => q.id === id)?.locked);
    const moving = mode === 'move' ? Array.from(new Set([...free, ...layout.items.filter((q) => q.attachTo && ids.includes(q.attachTo) && !q.locked).map((q) => q.id)])) : ids;
    setDrag({ ids: moving, mode, sx: e.clientX, sy: e.clientY, orig: layout.items.map((i) => ({ ...i })) });
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      // a click with a slightly unsteady hand is not a drag (it would snap the object to the nearest guide)
      if (!temp && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
      const dx = (e.clientX - drag.sx) / (MM * zoom), dy = (e.clientY - drag.sy) / (MM * zoom);
      let items = drag.orig.map((i) => ({ ...i }));
      const gs: { x?: number; y?: number }[] = [];
      if (drag.mode === 'move') {
        const moving = items.filter((i) => drag.ids.includes(i.id));
        const bb = (i: LayoutItem) => { const h = itemHeight(i, sheets); return { l: Math.min(i.x, i.x + i.w), r: Math.max(i.x, i.x + i.w), t: Math.min(i.y, i.y + h), b: Math.max(i.y, i.y + h) }; };
        const m0 = moving.map(bb); const box = { l: Math.min(...m0.map((b) => b.l)) + dx, r: Math.max(...m0.map((b) => b.r)) + dx, t: Math.min(...m0.map((b) => b.t)) + dy, b: Math.max(...m0.map((b) => b.b)) + dy };
        const others = items.filter((i) => !drag.ids.includes(i.id)).map(bb);
        const xs = [0, layout.widthMm / 2, layout.widthMm, ...others.flatMap((o) => [o.l, (o.l + o.r) / 2, o.r])];
        const ys = [0, layout.heightMm / 2, layout.heightMm, ...others.flatMap((o) => [o.t, (o.t + o.b) / 2, o.b])];
        let sx = 0, sy = 0, bestX = 1.6, bestY = 1.6;
        for (const c of [box.l, (box.l + box.r) / 2, box.r]) for (const t of xs) if (Math.abs(t - c) < bestX) { bestX = Math.abs(t - c); sx = t - c; gs[0] = { x: t }; }
        for (const c of [box.t, (box.t + box.b) / 2, box.b]) for (const t of ys) if (Math.abs(t - c) < bestY) { bestY = Math.abs(t - c); sy = t - c; gs[1] = { y: t }; }
        // snap to grid when no guide is closer
        const gm = layout.grid?.on ? layout.grid.mm : 0;
        if (gm > 0 && !e.altKey) {
          if (!gs[0]) sx = Math.round(box.l / gm) * gm - box.l;
          if (!gs[1]) sy = Math.round(box.t / gm) * gm - box.t;
        }
        items = items.map((i) => (drag.ids.includes(i.id) ? { ...i, x: i.x + dx + sx, y: i.y + dy + sy } : i));
      } else {
        items = items.map((i) => {
          if (i.id !== drag.ids[0]) return i;
          if (i.type === 'line' || i.type === 'arrow') return { ...i, w: i.w + dx, h: i.h + dy };
          if (i.type === 'graph') return { ...i, w: Math.max(10, i.w + dx) };
          // images keep their proportions (hold Shift to stretch them)
          if (i.type === 'image' && !e.shiftKey) { const w = Math.max(3, i.w + dx); return { ...i, w, h: (i.h * w) / i.w }; }
          return { ...i, w: Math.max(3, i.w + dx), h: Math.max(2, i.h + dy) };
        });
      }
      setGuides(gs.filter(Boolean));
      setTemp(items);
    };
    const up = () => {
      if (temp) {
        setItems(temp);
        const eat = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault(); };
        window.addEventListener('click', eat, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 50);
      }
      setTemp(null); setDrag(null); setGuides([]);
    };
    const stop = () => { setTemp(null); setDrag(null); setGuides([]); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } }; // Escape puts everything back
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', stop); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); window.removeEventListener('keydown', key, true); };
  });

  // ---- keyboard: delete, nudge, duplicate
  // listened to on the whole window: clicking an object of the page does not always give the page the keyboard
  const keyRef = useRef((_e: KeyboardEvent) => {});
  useEffect(() => { const f = (e: KeyboardEvent) => keyRef.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  const onKey = (e: KeyboardEvent) => {
    const at = e.target as HTMLElement;
    if (at !== document.body && !wrap.current?.contains(at)) return; // typing or pressing keys elsewhere, e.g. in the sidebar
    if (document.querySelector('.modal-bg, .cmd-bg, .ctx-menu')) return;
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'SELECT') return;
    if (e.key === 'Escape') { setEditId(null); setElSel(null); setSel([]); return; }
    if (!sel.length) return;
    const step = e.shiftKey ? 5 : 0.5;
    const nudge = (dx: number, dy: number) => { e.preventDefault(); setItems(layout.items.map((i) => (sel.includes(i.id) && !i.locked ? { ...i, x: i.x + dx, y: i.y + dy } : i))); };
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); removeSel(); }
    else if (e.key === 'ArrowLeft') nudge(-step, 0); else if (e.key === 'ArrowRight') nudge(step, 0);
    else if (e.key === 'ArrowUp') nudge(0, -step); else if (e.key === 'ArrowDown') nudge(0, step);
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
  };
  const removeSel = () => {
    // inside a graph that is being edited, Delete is about what is selected in the graph, not the whole panel
    if (editSheet && elSel) {
      if (elSel.kind === 'note') { onSheet(editSheet.id, { graph: { ...editSheet.graph, notes: (editSheet.graph.notes ?? []).filter((n) => n.id !== elSel.id) } }); setElSel(null); }
      else notify('To remove the whole graph from the figure, press Escape, click the graph once and press Delete');
      return;
    }
    const gone = layout.items.filter((i) => sel.includes(i.id) && !i.locked);
    if (gone.length < sel.length) notify('Locked objects stay. Unlock them first to delete them');
    if (gone.length) { setItems(layout.items.filter((i) => !gone.includes(i))); setSel([]); setEditId(null); }
  };
  keyRef.current = onKey;
  const duplicate = () => {
    // copies form groups of their own, and follow the copy of the graph they were attached to
    const fresh = new Map<string, string>(); const idFor = (old: string) => { if (!fresh.has(old)) fresh.set(old, Math.random().toString(36).slice(2, 10)); return fresh.get(old)!; };
    const copies = selItems.map((i) => ({ ...i, id: idFor(i.id), group: i.group ? idFor(`g:${i.group}`) : undefined, attachTo: i.attachTo && sel.includes(i.attachTo) ? idFor(i.attachTo) : i.attachTo, x: i.x + 4, y: i.y + 4 }));
    setItems([...layout.items, ...copies]); setSel(copies.map((c) => c.id));
  };

  // ---- align, distribute, order
  const bboxOf = (i: LayoutItem) => ({ l: Math.min(i.x, i.x + i.w), r: Math.max(i.x, i.x + i.w), t: Math.min(i.y, i.y + itemHeight(i, sheets)), b: Math.max(i.y, i.y + itemHeight(i, sheets)) });
  const align = (how: 'l' | 'c' | 'r' | 't' | 'm' | 'b') => {
    if (selItems.length < 2) { notify('Select two or more objects (shift-click) to align'); return; }
    const bs = selItems.map(bboxOf);
    const L0 = Math.min(...bs.map((b) => b.l)), R0 = Math.max(...bs.map((b) => b.r)), T0 = Math.min(...bs.map((b) => b.t)), B0 = Math.max(...bs.map((b) => b.b));
    setItems(layout.items.map((i) => {
      if (!sel.includes(i.id) || i.locked) return i; const b = bboxOf(i); // locked objects stay, the others line up with them
      switch (how) {
        case 'l': return { ...i, x: i.x + (L0 - b.l) }; case 'r': return { ...i, x: i.x + (R0 - b.r) }; case 'c': return { ...i, x: i.x + ((L0 + R0) / 2 - (b.l + b.r) / 2) };
        case 't': return { ...i, y: i.y + (T0 - b.t) }; case 'b': return { ...i, y: i.y + (B0 - b.b) }; default: return { ...i, y: i.y + ((T0 + B0) / 2 - (b.t + b.b) / 2) };
      }
    }));
  };
  const distribute = (axis: 'h' | 'v') => {
    if (selItems.length < 3) { notify('Select three or more objects to distribute'); return; }
    const s = [...selItems].sort((a, b) => (axis === 'h' ? bboxOf(a).l - bboxOf(b).l : bboxOf(a).t - bboxOf(b).t));
    const first = bboxOf(s[0]), last = bboxOf(s[s.length - 1]);
    const total = s.reduce((a, i) => a + (axis === 'h' ? bboxOf(i).r - bboxOf(i).l : bboxOf(i).b - bboxOf(i).t), 0);
    const gap = ((axis === 'h' ? last.r - first.l : last.b - first.t) - total) / (s.length - 1);
    let pos = axis === 'h' ? first.l : first.t;
    const moved = new Map<string, LayoutItem>();
    for (const i of s) { const b = bboxOf(i); if (!i.locked) moved.set(i.id, axis === 'h' ? { ...i, x: i.x + (pos - b.l) } : { ...i, y: i.y + (pos - b.t) }); pos += (axis === 'h' ? b.r - b.l : b.b - b.t) + gap; }
    setItems(layout.items.map((i) => moved.get(i.id) ?? i));
  };
  const groupSel = () => { if (selItems.length < 2) { notify('Select two or more objects (shift-click) to group'); return; } const gid = Math.random().toString(36).slice(2, 8); setItems(layout.items.map((i) => (sel.includes(i.id) ? { ...i, group: gid } : i))); notify('Grouped — they now move together'); };
  const ungroupSel = () => setItems(layout.items.map((i) => (sel.includes(i.id) ? { ...i, group: undefined } : i)));
  const lockSel = (v: boolean) => setItems(layout.items.map((i) => (sel.includes(i.id) ? { ...i, locked: v } : i)));
  const [iconMenu, setIconMenu] = useState(false);
  useMenuClose(iconMenu, () => setIconMenu(false));
  const svgRef = useRef<HTMLInputElement>(null);
  const addImageFile = (f: File) => {
    const rd = new FileReader();
    rd.onload = () => {
      let src = String(rd.result);
      if (f.type === 'image/svg+xml' || /\.svg$/i.test(f.name)) {
        // keep only the drawing: scripts and event handlers are removed from imported SVG
        const txt = atob(src.split(',')[1] ?? '');
        const clean = txt.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
        src = 'data:image/svg+xml;base64,' + btoa(clean);
      }
      const img = new Image();
      img.onload = () => { const pw = img.naturalWidth || 400, ph = img.naturalHeight || 300; add('image', { src, w: 60, h: (60 * ph) / pw, pxW: pw, pxH: ph }); };
      img.src = src;
    };
    rd.readAsDataURL(f);
  };
  const doPPTX = async () => {
    try { const bytes = await exportPPTX(layout, sheets); const r = await saveBinary(`${layout.name}.pptx`, bytes, { name: 'PowerPoint', extensions: ['pptx'] }); if (r) notify('PowerPoint saved — text and shapes stay editable'); }
    catch (e) { notify(`PowerPoint export failed: ${(e as Error).message}`); }
  };
  const order = (front: boolean) => { const a = layout.items.filter((i) => !sel.includes(i.id)), b = layout.items.filter((i) => sel.includes(i.id)); setItems(front ? [...a, ...b] : [...b, ...a]); };
  const matchSize = () => { if (!one && selItems.length < 2) return; const w = selItems[0].w; setItems(layout.items.map((i) => (sel.includes(i.id) && i.type === 'graph' ? { ...i, w } : i))); };
  const arrangeGrid = () => {
    if (graphs.some((g) => g.locked)) { notify('Some graphs are locked in place. Unlock them first'); return; }
    if (!graphs.length) { notify('Add graphs first'); return; }
    setItems(linedUp(layout, sheets, cols).items);
    notify('Panels arranged with their axes lined up');
  };
  // One style for every panel: the same printed text size and line width whatever each panel's scale
  const applyUnifiedStyle = () => {
    let n = 0;
    for (const it of graphs) {
      const s = sheets.find((x) => x.id === it.sheetId); if (!s) continue;
      const sc = (it.w * MM) / graphSize(s).width;
      onSheet(s.id, { graph: { ...s.graph, fontSize: +(unify.pt / (0.75 * sc)).toFixed(2), lineWidth: +(unify.line / (0.75 * sc)).toFixed(2), fontFamily: unify.font } });
      n++;
    }
    notify(n ? `${n} panel${n === 1 ? '' : 's'} now print at ${unify.pt} pt text and ${unify.line} pt lines` : 'Add graphs first');
  };
  const editSheet = editId ? sheets.find((s) => s.id === layout.items.find((i) => i.id === editId)?.sheetId) : undefined;
  const commitText = (value: string) => {
    if (textEdit && value === textEdit.value) { setTextEdit(null); return; }
    if (textEdit?.key.startsWith('letter:')) { patchItem(textEdit.key.slice(7), { label: value.trim() }); setTextEdit(null); return; }
    if (!textEdit || !editSheet) return;
    if (/^(row|group):/.test(textEdit.key) && !value.trim()) { setTextEdit(null); return; } // a group or a row keeps a name
    if (textEdit.key.startsWith('row:')) onSheet(editSheet.id, applyTableChange(editSheet, renameRow(editSheet.data, Number(textEdit.key.slice(4)), value)));
    else if (textEdit.key.startsWith('group:')) onSheet(editSheet.id, applyTableChange(editSheet, renameSeries(editSheet.data, Number(textEdit.key.split(':')[1]), value)));
    else if (textEdit.key.startsWith('note:')) { const id = textEdit.key.slice(5); onSheet(editSheet.id, { graph: { ...editSheet.graph, notes: (editSheet.graph.notes ?? []).flatMap((n) => (n.id !== id ? [n] : value.trim() ? [{ ...n, text: value }] : [])) } }); }
    else onSheet(editSheet.id, { graph: { ...editSheet.graph, [textEdit.key]: value } });
    setTextEdit(null);
  };
  const exportSourceData = async () => {
    const bytes = sourceDataWorkbook(layout, sheets, (it) => letterOf(layout, it).replace(/[()]/g, ''));
    try { const r = await saveBinary(`${layout.name} source data.xlsx`, bytes, { name: 'Excel workbook', extensions: ['xlsx'] }); if (r) notify('Source data saved'); }
    catch (e) { notify(`Could not save: ${(e as Error).message}`); }
  };

  const [withR, setWithR] = useState(exportRCode());
  const exportRScripts = async () => {
    const files = figureScripts(layout, sheets, (it) => itemHeight(it, sheets));
    const d = (window as unknown as { tessera?: { saveFile: (o: object) => Promise<string | null> } }).tessera;
    const folder = `${fileSafe(layout.name)} - R code`;
    if (d) {
      // choose where figure.R goes; the panel scripts are saved beside it
      const r = await d.saveFile({ defaultName: `${fileSafe(layout.name)} figure.R`, content: files[0].content, filters: [{ name: 'R script', extensions: ['R'] }] });
      if (r) { await saveScriptsBeside(r, files.slice(1)); const k = files.filter((f) => f.name.endsWith('.R')).length - 1; notify(`R code saved: the figure script, and ${k} graph script${k === 1 ? '' : 's'} with ${k === 1 ? 'its' : 'their'} data`); }
    } else { await saveScriptsBeside(null, files, folder); notify('R code downloaded'); }
  };
  const doExport = async (fmt: 'pdf' | 'svg' | 'png') => {
    const prints = Object.fromEntries(graphs.map((g) => sheets.find((s) => s.id === g.sheetId)).filter((s): s is Sheet => !!s).map((s) => [s.id, fingerprint(s)]));
    const meta = JSON.stringify({ app: 'Tessera', figure: layout.name, exported: new Date().toISOString(), panels: graphs.map((g) => ({ panel: letterOf(layout, g), experiment: sheets.find((s) => s.id === g.sheetId)?.name, fingerprint: prints[g.sheetId ?? ''] })) });
    const svg = renderToStaticMarkup(<LayoutSVG layout={layout} sheets={sheets} forExport meta={meta} />);
    try {
      const r = await exportMarkup(svg, layout.widthMm * MM, layout.heightMm * MM, layout.name, fmt, 600);
      if (r) {
        // a folder of R scripts next to the figure: one per graph panel, and figure.R that puts them together
        const folder = `${fileSafe(layout.name)} - R code`;
        const saved = exportRCode() ? await saveScriptsBeside(r, figureScripts(layout, sheets, (it) => itemHeight(it, sheets)), folder) : null;
        notify(saved ? `${fmt.toUpperCase()} saved, with the R code and data for every graph in “${folder}”` : `${fmt.toUpperCase()} saved`);
        onChange({ ...layout, exported: { time: new Date().toISOString(), prints } }, false);
      }
    } catch (e) { notify(`Export failed: ${(e as Error).message}`); }
  };

  const checks = preflight(layout, sheets);
  const preset = [...journalPresets, ...presets].find((p) => Math.abs(p.w - layout.widthMm) < 0.1 && Math.abs(p.h - layout.heightMm) < 0.1)?.name ?? '';

  return (
    <div className="layout-view" tabIndex={0} ref={wrap}>
      <div className="canvas-col">
        <div className="canvas-toolbar ltools">
          <select value="" aria-label="Add a graph" onChange={(e) => { if (e.target.value) add('graph', { sheetId: e.target.value }); }}>
            <option value="">＋ Graph…</option>{sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <span className="fcap">
          <button onClick={() => add('text')} title="Text"><FI n="text" /></button>
          <button onClick={() => add('rect')} title="Rectangle"><FI n="rect" /></button>
          <button onClick={() => add('ellipse')} title="Ellipse"><FI n="ellipse" /></button>
          <button onClick={() => add('line')} title="Line"><FI n="line" /></button>
          <button onClick={() => add('arrow')} title="Arrow"><FI n="arrow" /></button>
          <button onClick={() => add('bracket', one?.type === 'graph' ? { attachTo: one.id, x: one.x + one.w * 0.3, y: one.y + 2 } : {})} title="Significance bracket"><FI n="bracket" /></button>
          <button onClick={() => fileRef.current?.click()} title="Image (microscopy, schematics…)"><FI n="image" /></button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addImageFile(f); e.target.value = ''; }} />
          <button onClick={() => svgRef.current?.click()} title="Import an SVG drawing (BioRender, Inkscape, Illustrator…)">SVG</button>
          <input ref={svgRef} type="file" accept=".svg,image/svg+xml" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addImageFile(f); e.target.value = ''; }} />
          <div className="menuwrap">
            <button onClick={() => setIconMenu((v) => !v)} title="Icon library"><FI n="icons" /></button>
            {iconMenu && (
              <div className="dropmenu icon-menu" onMouseLeave={() => setIconMenu(false)}>
                {ICONS.map((ic) => (
                  <button key={ic.name} title={ic.label} onClick={() => { setIconMenu(false); add('icon', { icon: ic.name }); }}>
                    <svg width="22" height="22" viewBox="0 0 24 24"><path d={ic.d} fill={ic.stroke ? 'none' : 'currentColor'} stroke={ic.stroke ? 'currentColor' : 'none'} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <span>{ic.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          </span>
          <span className="fcap" role="group" aria-label="Align">
          <button onClick={() => align('l')} title="Align left"><FI n="al" /></button><button onClick={() => align('c')} title="Align centres"><FI n="ac" /></button><button onClick={() => align('r')} title="Align right"><FI n="ar" /></button>
          <button onClick={() => align('t')} title="Align top"><FI n="at" /></button><button onClick={() => align('m')} title="Align middles"><FI n="am" /></button><button onClick={() => align('b')} title="Align bottom"><FI n="ab" /></button>
          <button onClick={() => distribute('h')} title="Distribute horizontally"><FI n="dh" /></button><button onClick={() => distribute('v')} title="Distribute vertically"><FI n="dv" /></button>
          </span>
          <span className="fcap">
          <button onClick={() => order(true)} title="Bring to front"><FI n="front" /></button><button onClick={() => order(false)} title="Send to back"><FI n="back" /></button>
          <button onClick={duplicate} disabled={!sel.length} title="Duplicate (⌘D)"><FI n="copy" /></button>
          <button onClick={groupSel} disabled={sel.length < 2} title="Group (move together)"><FI n="group" /></button>
          <button onClick={ungroupSel} disabled={!selItems.some((i) => i.group)} title="Ungroup"><FI n="ungroup" /></button>
          <button onClick={() => lockSel(!selItems.every((i) => i.locked))} disabled={!sel.length} title="Lock / unlock"><FI n={selItems.length && selItems.every((i) => i.locked) ? 'locked' : 'lock'} /></button>
          <button className={layout.grid?.on ? 'on' : ''} onClick={() => set({ grid: { on: !layout.grid?.on, mm: layout.grid?.mm ?? 5 } })} title="Snap to grid (hold ⌥ to move freely)"><FI n="grid" /></button>
          <button onClick={removeSel} disabled={!sel.length} title="Delete"><FI n="bin" /></button>
          </span>
          <div className="zoom"><button aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}>−</button><span title={HOW_TO_ZOOM}>{Math.round(zoom * 100)}%</span><button aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + 0.25).toFixed(2)))}>＋</button></div>
        </div>
        <div ref={pageRef} className={`canvas${dropping ? ' dropping' : ''}`} onPointerDown={() => { setSel([]); if (editId) { setEditId(null); setElSel(null); } }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-tessera-sheet')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropping(true); } }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            setDropping(false);
            const sid = e.dataTransfer.getData('application/x-tessera-sheet');
            if (!sid) return;
            e.preventDefault();
            const page = (e.currentTarget as HTMLElement).querySelector('.paper svg')?.getBoundingClientRect();
            const x = page ? Math.max(0, (e.clientX - page.left) / (MM * zoom) - 20) : 10, y = page ? Math.max(0, (e.clientY - page.top) / (MM * zoom) - 10) : 10;
            add('graph', { sheetId: sid, x: Math.round(x), y: Math.round(y), w: 80 });
          }}>
          {graphs.length === 0 && !editId && <div className="page-hint">Drag experiments from the sidebar onto the page — or use “＋ Graph…”</div>}
          <div className="paper" style={{ padding: 0 }} onPointerDown={(e) => { if (editId) e.stopPropagation(); }}>
            <LayoutSVG layout={L} sheets={sheets} selected={sel} guides={guides} onDown={onDown} zoom={zoom}
              onLetter={(id, p) => patchItem(id, p)}
              editId={editId} selection={elSel} onSelectEl={setElSel} onEditText={setTextEdit} onDouble={(it) => { if (it.type === 'graph') { setEditId(it.id); setSel([it.id]); setElSel(null); } }}
              onNoteMove={(sid, id, nx, ny) => { const sh = sheets.find((q) => q.id === sid); if (sh) onSheet(sid, { graph: moveOnGraph(sh.graph, id, nx, ny) }); }} />
          </div>
          {!editId && graphs.length > 0 && <div className="canvas-note">Click a panel to format it — drag to move, drag a letter to shift it, double-click a letter to change it</div>}
        </div>
        {textEdit && createPortal(
          <input className="inline-edit" style={{ left: textEdit.x - 10, top: textEdit.y - 4, width: textEdit.w }} defaultValue={textEdit.value} autoFocus onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => commitText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commitText(e.currentTarget.value); if (e.key === 'Escape') setTextEdit(null); }} />, document.body)}
      </div>
      <Splitter onDrag={resizer(() => sideW, setSideW, -1)} onReset={resetSideW} title="Drag to make this panel wider or narrower" />
      {editSheet ? (
        <aside className="side-panel format-panel edit-panel" data-sheet={editSheet.id} style={{ width: sideW }}>
          <div className="inspector-head">
            <b>Editing “{editSheet.name}”</b>
            <button className="primary small" onClick={() => { setEditId(null); setElSel(null); setGallery(false); }}>Done</button>
          </div>
          <div style={{ padding: '0 16px' }}><Tip line="Click to format, click text to retype">Click any part of the panel to format it, click a title or a name to retype it, drag the legend or text to move them. Changes also apply to the experiment’s own graph.</Tip></div>
          {(() => {
            const it = layout.items.find((i) => i.id === editId);
            if (!it) return null;
            const auto = autoLetterOf(layout, it);
            return (
              <section className="fp-section panel-box">
                <h4>Panel</h4>
                <div className="fp-row three"><span>X / Y (mm)</span><NumInput title="X (mm)" step={0.5} value={+it.x.toFixed(1)} onChange={(e) => patchItem(it.id, { x: Number(e.target.value) })} /><NumInput title="Y (mm)" step={0.5} value={+it.y.toFixed(1)} onChange={(e) => patchItem(it.id, { y: Number(e.target.value) })} /><span /></div>
                <div className="fp-row three"><span>Width (mm)</span><NumInput title="Width (mm)" step={0.5} value={+it.w.toFixed(1)} onChange={(e) => patchItem(it.id, { w: Math.max(5, Number(e.target.value)) })} /><span className="muted small">height {itemHeight(it, sheets).toFixed(1)}</span><span /></div>
                {layout.panelLetters && <div className="fp-row three"><span>Letter</span><input title="Letter" value={it.label ?? auto} onChange={(e) => patchItem(it.id, { label: e.target.value })} placeholder="none" />
                  {(it.label !== undefined || it.labelDx || it.labelDy) ? <button className="link" onClick={() => patchItem(it.id, { label: undefined, labelDx: 0, labelDy: 0 })}>Automatic</button> : <span className="muted small">drag it on the page</span>}<span /></div>}
                <div className="row-btns">
                  <button onClick={() => patchItem(it.id, { locked: !it.locked })}>{it.locked ? 'Unlock' : 'Lock in place'}</button>
                  <button onClick={() => it.sheetId && onOpenSheet(it.sheetId)}>Open experiment</button>
                  <button onClick={() => { setItems(layout.items.filter((i) => i.id !== it.id)); setEditId(null); setSel([]); }}>Remove from figure</button>
                </div>
              </section>
            );
          })()}
          {gallery ? <><div className="look-back"><button className="link" onClick={() => setGallery(false)}>‹ Back to Format</button></div><LookPanel sheet={editSheet} onChange={(g) => onSheet(editSheet.id, { graph: g })} /></> : <FormatPanel sheet={editSheet} selection={elSel} onSelect={setElSel} onOpenGallery={() => setGallery(true)}
            onChange={(g) => onSheet(editSheet.id, { graph: g })}
            onRenameGroup={(i, n) => onSheet(editSheet.id, applyTableChange(editSheet, renameSeries(editSheet.data, i, n)))}
            onSheet={(patch) => onSheet(editSheet.id, patch)} />}
        </aside>
      ) : (
      <aside className="side-panel format-panel" style={{ width: sideW }}>
        <section className="fp-section"><h4>Page</h4>
          <label className="fp-row"><span>Name</span><input value={layout.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="fp-row"><span>Preset</span><select value={preset} onChange={(e) => { const p = [...journalPresets, ...presets].find((q) => q.name === e.target.value); if (p) set({ widthMm: p.w, heightMm: p.h }); }}><option value="">Custom</option><optgroup label="Journals">{journalPresets.map((p) => <option key={p.name}>{p.name}</option>)}</optgroup><optgroup label="General">{presets.map((p) => <option key={p.name}>{p.name}</option>)}</optgroup></select></label>
          <div className="fp-row three"><span>Size (mm)</span><NumInput title="Page width (mm)" value={layout.widthMm} onChange={(e) => set({ widthMm: Number(e.target.value) || 50 })} /><NumInput title="Page height (mm)" value={layout.heightMm} onChange={(e) => set({ heightMm: Number(e.target.value) || 50 })} /><span /></div>
          <label className="fp-row"><span>Background</span><input type="color" value={layout.background} onChange={(e) => set({ background: e.target.value })} /></label>
          <div className="fp-row three"><span>Snap to grid</span><input title="Snap to grid" type="checkbox" checked={!!layout.grid?.on} onChange={(e) => set({ grid: { on: e.target.checked, mm: layout.grid?.mm ?? 5 } })} /><NumInput min={0.5} step={0.5} value={layout.grid?.mm ?? 5} onChange={(e) => set({ grid: { on: layout.grid?.on ?? true, mm: Number(e.target.value) || 5 } })} title="Grid spacing (mm)" /><span>mm</span></div>
          <label className="fp-row"><span>Panel letters</span><input type="checkbox" checked={layout.panelLetters} onChange={(e) => set({ panelLetters: e.target.checked })} /></label>
          {layout.panelLetters && <div className="fp-row three"><span>Style / size</span><select title="Style" value={layout.letterStyle} onChange={(e) => set({ letterStyle: e.target.value as FigureLayout['letterStyle'] })}><option value="upper">A B C</option><option value="lower">a b c</option><option value="upper-paren">(A) (B)</option></select><NumInput title="Size" value={layout.letterSize} onChange={(e) => set({ letterSize: Number(e.target.value) || 12 })} /><span>pt</span></div>}
          <div className="fp-row three"><span>Arrange graphs</span><NumInput min={1} max={6} value={cols} onChange={(e) => setCols(Number(e.target.value) || 1)} title="Columns" /><button onClick={arrangeGrid} title="Grid with the axes of all panels lined up">Line up</button><span /></div>
          <Tip line="Panels stay live, drag to move them">Graphs here stay live: edit the data or graph and the figure updates. Drag to move (pink lines are smart guides), drag the blue square to resize, shift-click to select several, arrow keys nudge.</Tip>
        </section>
        <section className="fp-section"><h4>One style for all panels</h4>
          <div className="fp-row three"><span>Text / lines (pt)</span><NumInput title="Text (pt)" step={0.5} value={unify.pt} onChange={(e) => setUnify({ ...unify, pt: Number(e.target.value) || 7 })} /><NumInput title="Lines (pt)" step={0.25} value={unify.line} onChange={(e) => setUnify({ ...unify, line: Number(e.target.value) || 0.75 })} /><span /></div>
          <label className="fp-row"><span>Font</span><select value={unify.font} onChange={(e) => setUnify({ ...unify, font: e.target.value })}><option value="Arial, Helvetica, sans-serif">Arial / Helvetica</option><option value="'Helvetica Neue', Helvetica, Arial, sans-serif">Helvetica Neue</option><option value="Calibri, Carlito, sans-serif">Calibri</option><option value="'Times New Roman', Times, serif">Times</option></select></label>
          <button onClick={applyUnifiedStyle}>Apply to every panel</button>
          <Tip line="Exact print sizes">Sets each panel so that its text and lines print at exactly these sizes, however large or small the panel is.</Tip>
        </section>
        {one && (
          <section className="fp-section hl"><h4>Selected {one.type}</h4>
            {one.type === 'graph' && <div className="row-btns"><button className="primary" onClick={() => { setEditId(one.id); setElSel(null); }}>Edit graph here</button><button onClick={() => one.sheetId && onOpenSheet(one.sheetId)}>Open experiment</button></div>}
            <div className="fp-row three"><span>X / Y (mm)</span><NumInput title="X (mm)" step={0.5} value={+one.x.toFixed(1)} onChange={(e) => patchItem(one.id, { x: Number(e.target.value) })} /><NumInput title="Y (mm)" step={0.5} value={+one.y.toFixed(1)} onChange={(e) => patchItem(one.id, { y: Number(e.target.value) })} /><span /></div>
            <div className="fp-row three"><span>W / H (mm)</span><NumInput title="Width (mm)" step={0.5} value={+one.w.toFixed(1)} onChange={(e) => patchItem(one.id, { w: Number(e.target.value) })} />{one.type !== 'graph' ? <NumInput title="Height (mm)" step={0.5} value={+one.h.toFixed(1)} onChange={(e) => patchItem(one.id, { h: Number(e.target.value) })} /> : <span className="muted small">{itemHeight(one, sheets).toFixed(1)}</span>}<span /></div>
            {one.type === 'graph' && <label className="fp-row"><span>Graph</span><select value={one.sheetId} onChange={(e) => patchItem(one.id, { sheetId: e.target.value })}>{sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            {one.type === 'text' && (<>
              <label className="fp-row"><span>Text</span><textarea rows={3} value={one.text} onChange={(e) => patchItem(one.id, { text: e.target.value })} /></label>
              <div className="fp-row three"><span>Size / bold</span><NumInput title="Size" value={one.fontSize ?? 10} onChange={(e) => patchItem(one.id, { fontSize: Number(e.target.value) || 10 })} /><input title="Bold" type="checkbox" checked={!!one.bold} onChange={(e) => patchItem(one.id, { bold: e.target.checked })} /><span /></div>
              <label className="fp-row"><span>Colour</span><input type="color" value={one.color} onChange={(e) => patchItem(one.id, { color: e.target.value })} /></label>
            </>)}
            {['rect', 'ellipse', 'line', 'arrow'].includes(one.type) && (<>
              <label className="fp-row"><span>Line colour</span><input type="color" value={one.stroke} onChange={(e) => patchItem(one.id, { stroke: e.target.value })} /></label>
              <label className="fp-row"><span>Line (pt)</span><NumInput step={0.25} value={one.strokeWidth ?? 1} onChange={(e) => patchItem(one.id, { strokeWidth: Number(e.target.value) })} /></label>
              {(one.type === 'rect' || one.type === 'ellipse') && <label className="fp-row"><span>Fill</span><span className="colorrow"><input type="color" value={one.fill === 'none' ? '#ffffff' : one.fill} onChange={(e) => patchItem(one.id, { fill: e.target.value })} /><button className="link" onClick={() => patchItem(one.id, { fill: 'none' })}>None</button></span></label>}
            </>)}
            {one.type === 'bracket' && (<>
              <label className="fp-row"><span>Label</span><input value={one.text ?? ''} onChange={(e) => patchItem(one.id, { text: e.target.value })} placeholder="*, **, ns, p = 0.01" /></label>
              <div className="fp-row three"><span>Size / colour</span><NumInput title="Size" value={one.fontSize ?? 10} onChange={(e) => patchItem(one.id, { fontSize: Number(e.target.value) || 10 })} /><input title="Colour" type="color" value={one.stroke} onChange={(e) => patchItem(one.id, { stroke: e.target.value, color: e.target.value })} /><span /></div>
              <label className="fp-row"><span>Line (pt)</span><NumInput step={0.25} value={one.strokeWidth ?? 1} onChange={(e) => patchItem(one.id, { strokeWidth: Number(e.target.value) })} /></label>
            </>)}
            {one.type === 'icon' && (<>
              <label className="fp-row"><span>Icon</span><select value={one.icon} onChange={(e) => patchItem(one.id, { icon: e.target.value })}>{ICONS.map((ic) => <option key={ic.name} value={ic.name}>{ic.label}</option>)}</select></label>
              <label className="fp-row"><span>Colour</span><input type="color" value={one.color} onChange={(e) => patchItem(one.id, { color: e.target.value })} /></label>
            </>)}
            {one.type === 'image' && (<>
              <label className="fp-row"><span>Panel letter</span><input type="checkbox" checked={!!one.letter} onChange={(e) => patchItem(one.id, { letter: e.target.checked })} /></label>
              {one.letter && layout.panelLetters && <div className="fp-row three"><span>Letter</span><input title="Letter" value={one.label ?? autoLetterOf(layout, one)} onChange={(e) => patchItem(one.id, { label: e.target.value })} placeholder="none" />
                {(one.label !== undefined || one.labelDx || one.labelDy) ? <button className="link" onClick={() => patchItem(one.id, { label: undefined, labelDx: 0, labelDy: 0 })}>Automatic</button> : <span className="muted small">drag it on the page</span>}<span /></div>}
              {one.letter && !layout.panelLetters && <p className="muted small">Panel letters are switched off for this figure (Figure settings).</p>}
              <label className="fp-row"><span>Crop left</span><Percent min={0} max={0.45} step={0.005} value={one.crop?.l ?? 0} onChange={(v) => patchItem(one.id, { crop: { ...(one.crop ?? { l: 0, t: 0, r: 0, b: 0 }), l: v } })} /></label>
              <label className="fp-row"><span>Crop right</span><Percent min={0} max={0.45} step={0.005} value={one.crop?.r ?? 0} onChange={(v) => patchItem(one.id, { crop: { ...(one.crop ?? { l: 0, t: 0, r: 0, b: 0 }), r: v } })} /></label>
              <label className="fp-row"><span>Crop top</span><Percent min={0} max={0.45} step={0.005} value={one.crop?.t ?? 0} onChange={(v) => patchItem(one.id, { crop: { ...(one.crop ?? { l: 0, t: 0, r: 0, b: 0 }), t: v } })} /></label>
              <label className="fp-row"><span>Crop bottom</span><Percent min={0} max={0.45} step={0.005} value={one.crop?.b ?? 0} onChange={(v) => patchItem(one.id, { crop: { ...(one.crop ?? { l: 0, t: 0, r: 0, b: 0 }), b: v } })} /></label>
              <label className="fp-row"><span>Brightness</span><Percent min={-0.5} max={0.5} step={0.01} value={one.brightness ?? 0} onChange={(v) => patchItem(one.id, { brightness: v })} /></label>
              <label className="fp-row"><span>Contrast</span><Percent min={0.3} max={3} step={0.01} value={one.contrast ?? 1} onChange={(v) => patchItem(one.id, { contrast: v })} /></label>
              <div className="row-btns"><button onClick={() => { const c = one.crop ?? { l: 0, t: 0, r: 0, b: 0 }; const pw = one.pxW ?? 1, ph = one.pxH ?? 1; patchItem(one.id, { h: (one.w * ph * (1 - c.t - c.b)) / (pw * (1 - c.l - c.r)) }); }}>Keep proportions</button>
                <button onClick={() => patchItem(one.id, { crop: undefined, brightness: 0, contrast: 1 })}>Reset image</button></div>
              <div className="fp-row three"><span>µm per pixel / bar (µm)</span><NumInput title="µm per pixel (µm)" step={0.001} value={one.umPerPx ?? ''} placeholder="e.g. 0.325" onChange={(e) => patchItem(one.id, { umPerPx: Number(e.target.value) || undefined })} /><NumInput title="bar (µm)" value={one.scaleBarUm ?? ''} placeholder="e.g. 50" onChange={(e) => patchItem(one.id, { scaleBarUm: Number(e.target.value) || undefined })} /><span /></div>
              {one.scaleBarUm && <label className="fp-row"><span>Bar colour</span><input type="color" value={one.scaleBarColor ?? '#ffffff'} onChange={(e) => patchItem(one.id, { scaleBarColor: e.target.value })} /></label>}
              <Tip line="Whole-image adjustments only">Brightness and contrast change only how the image is shown — the same for the whole image, as journals require. The scale bar is calculated from the pixel size, so it stays correct when you crop or resize.</Tip>
            </>)}
            {one.type !== 'graph' && graphs.length > 0 && (
              <label className="fp-row"><span>Attach to</span><select value={one.attachTo ?? ''} onChange={(e) => patchItem(one.id, { attachTo: e.target.value || undefined })}><option value="">Nothing</option>{graphs.map((gr) => <option key={gr.id} value={gr.id}>Panel {letterOf(layout, gr) || '–'} — {sheets.find((s) => s.id === gr.sheetId)?.name}</option>)}</select></label>
            )}
            <label className="fp-row"><span>Lock</span><input type="checkbox" checked={!!one.locked} onChange={(e) => patchItem(one.id, { locked: e.target.checked })} /></label>
          </section>
        )}
        {selItems.length > 1 && <section className="fp-section hl"><h4>{selItems.length} objects selected</h4><div className="row-btns"><button onClick={matchSize}>Make graphs the same width</button><button onClick={groupSel}>Group</button>{selItems.some((i) => i.group) && <button onClick={ungroupSel}>Ungroup</button>}</div></section>}
        <section className="fp-section"><h4>Preflight check</h4>
          {checks.map((c, i) => <div key={i} className={c.level === 'ok' ? 'pf ok' : 'pf warn'}>{c.level === 'ok' ? '✓' : '⚠'} {c.text}</div>)}
        </section>
        <section className="fp-section"><h4>Export figure</h4>
          <div className="row-btns"><button onClick={() => doExport('pdf')}>PDF (vector)</button><button onClick={() => doExport('svg')} title="Each panel, text and shape is its own named layer in Illustrator or Inkscape">SVG (Illustrator layers)</button><button onClick={() => doExport('png')}>PNG 600 dpi</button></div>
          <div className="row-btns"><button onClick={doPPTX}>PowerPoint</button><button onClick={exportSourceData}>Source data (Excel)</button><button onClick={exportRScripts} title="figure.R, plus a script (statistics and ggplot2 code) and a data file for every graph">R code</button></div>
          <label className="fp-row"><span>With R code</span><input type="checkbox" checked={withR} onChange={(e) => { setWithR(e.target.checked); setExportRCode(e.target.checked); }} title="PDF, SVG and PNG exports also save a folder with the R code of every graph" /></label>
          <Tip line={layout.exported ? `Last exported ${new Date(layout.exported.time).toLocaleString()}` : 'Exports are fingerprinted'}>Exports record a fingerprint of each panel’s data, so Tessera can tell you later if the figure no longer matches its data.</Tip>
        </section>
      </aside>
      )}
    </div>
  );
}
