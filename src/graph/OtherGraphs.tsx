// XY, survival and contingency graphs.
import { formatX } from '../model/xdates';
import type { ContingencyData, MultiVarData, PartsData, PointShape, Selection, Sheet, SurvivalData, XYData } from '../types';
import { darken, groupColor, isLight } from '../palettes';
import { clean, errorExtent, formatP, stars, summarize } from '../model/stats';
import { EditText, Frame, Notes, roomFor, Shift, frameLayout, INK, Marker, numAxis, PX_PER_CM, yOpts, type EditTarget, type LegendItem } from './frame';

interface GProps { sheet: Sheet; selection?: Selection; onSelect?: (s: Selection) => void; onEdit?: (t: EditTarget) => void; forExport?: boolean; zoom?: number; onNoteMove?: (id: string, x: number, y: number) => void }

const SHAPES: PointShape[] = ['circle', 'square', 'triangle', 'diamond'];

// ------------------------------------------------------------------ XY

function xyModel(sheet: Sheet) {
  const d = sheet.data as XYData;
  const g = sheet.graph;
  const res = sheet.result && sheet.result.kind === 'xy' ? sheet.result : null;
  const series = d.series.map((name, s) => {
    const color = groupColor(g.palette, g.colorOverrides, name, s);
    const shape = g.seriesStyle?.[name]?.shape ?? (SHAPES.includes(g.pointShape) ? SHAPES[(SHAPES.indexOf(g.pointShape) + s) % SHAPES.length] : g.pointShape ?? 'circle');
    const hidden = !!g.seriesStyle?.[name]?.hidden;
    const rows = d.x.map((x, r) => ({ x, vals: clean(d.values[r]?.[s] ?? []) }))
      .filter((p): p is { x: number; vals: number[] } => typeof p.x === 'number' && Number.isFinite(p.x) && p.vals.length > 0 && (!g.xLog || p.x > 0));
    const fit = res?.series?.find((f: { name: string }) => f.name === name);
    const curve = g.showFit && res && res.analysis !== 'correlation' && fit?.curve ? fit.curve as { x: number[]; y: number[]; lo?: number[]; hi?: number[]; plo?: number[]; phi?: number[] } : null;
    const band = curve && g.fitBand && g.fitBand !== 'none' ? (g.fitBand === 'pi' ? { lo: curve.plo, hi: curve.phi } : { lo: curve.lo, hi: curve.hi }) : null;
    const mt = Array.isArray(res?.model_test) ? res.model_test : res?.model_test ? [res.model_test] : [];
    const curve2 = g.showFit && g.showModel2 ? (mt.find((m: { name: string }) => m.name === name)?.curve_b as { x: number[]; y: number[] } | undefined) ?? null : null;
    return { name, color, shape, rows, curve, band: band?.lo && band.hi ? { x: curve!.x, lo: [].concat(band.lo as never) as number[], hi: [].concat(band.hi as never) as number[] } : null, curve2, hidden, size: g.seriesStyle?.[name]?.size ?? g.pointSize };
  }).filter((s) => !s.hidden);
  const right = new Set((g.rightSeries ?? []).filter((n) => d.series.includes(n)));
  const xs: number[] = [], ysL: number[] = [], ys2: number[] = [];
  for (const s of series) {
    const ys = right.has(s.name) ? ys2 : ysL;
    for (const p of s.rows) {
      xs.push(p.x);
      const sm = summarize(p.vals);
      if (g.xyPoints === 'all') ys.push(...p.vals);
      else { ys.push(sm.mean); const e = errorExtent(sm, g.errorBar); if (e) ys.push(...e); }
    }
    if (s.curve) s.curve.y.forEach((v, i) => { if (Number.isFinite(v)) { ys.push(v); xs.push(s.curve!.x[i]); } });
    if (s.band) s.band.lo.forEach((v, i) => { if (Number.isFinite(v) && Number.isFinite(s.band!.hi[i])) ys.push(v, s.band!.hi[i]); });
  }
  const L0 = { plotW: g.widthCm * PX_PER_CM, plotH: g.heightCm * PX_PER_CM };
  const xpos = xs.filter((v) => !g.xLog || v > 0);
  const xd = sheet.data as XYData;
  const timeX = xd.kind === 'xy' && xd.xFormat && xd.xFormat !== 'number' && !g.xLog;
  // dates step in whole days (1, 2, 7, 14, 28…), clock times and durations in whole hours or minutes
  const span = xpos.length ? Math.max(...xpos) - Math.min(...xpos) : 1;
  const timeTick = !timeX ? undefined : xd.xFormat === 'date' ? [1, 2, 7, 14, 28, 56, 91, 182, 365].find((t) => span / t <= 8) ?? 365 : [1 / 60, 5 / 60, 15 / 60, 0.5, 1, 2, 3, 6, 12, 24, 48].find((t) => span / t <= 8) ?? 48;
  const xAxis0 = numAxis(xpos.length ? Math.min(...xpos) : g.xLog ? 1 : 0, xpos.length ? Math.max(...xpos) : 1, 0, L0.plotW, { log: g.xLog, min: g.xMin, max: g.xMax, tick: g.xTick ?? timeTick, zero: !g.xLog && !timeX });
  const xAxis = timeX ? { ...xAxis0, fmt: (t: number) => formatX(t, xd, true) } : xAxis0;
  const ysOk = ysL.filter((v) => !g.yLog || v > 0);
  const yAxis = numAxis(ysOk.length ? Math.min(...ysOk) : g.yLog ? 1 : 0, ysOk.length ? Math.max(...ysOk) : 1, L0.plotH, 0, yOpts(g));
  const yAxis2 = right.size ? numAxis(ys2.length ? Math.min(...ys2) : 0, ys2.length ? Math.max(...ys2) : 1, L0.plotH, 0, { min: g.y2Min ?? null, max: g.y2Max ?? null, zero: true }) : undefined;
  const legend: LegendItem[] = d.series.length > 1 || g.showLegend ? series.map((s) => ({ index: d.series.indexOf(s.name), name: right.has(s.name) ? `${s.name} (right axis)` : s.name, color: s.color, kind: 'point', shape: s.shape })) : [];
  return { series, xAxis, yAxis, yAxis2, right, legend, L: frameLayout(g, yAxis, xAxis, legend, yAxis2) };
}

/** the straight line of a simple linear regression can be redrawn by R from the data */
const linearInR = (sheet: Sheet) => { const g = sheet.graph; return !!(g.showFit && sheet.result?.kind === 'xy' && sheet.result.analysis === 'linear' && (!g.fitBand || g.fitBand === 'none')); };

/** where an XY graph draws its data, in page units, so R can draw the points, error bars and lines from the table (model/rexact.ts) */
export function xyGeometry(sheet: Sheet) {
  const g = sheet.graph;
  const { series, xAxis, yAxis, yAxis2, right, L } = xyModel(sheet);
  return {
    left: L.left + L.pad.l, top: L.top + L.pad.t, plotW: L.plotW, plotH: L.plotH, xDomain: xAxis.domain, yDomain: yAxis.domain, y2Domain: yAxis2?.domain, xLog: xAxis.log, yLog: yAxis.log,
    linear: linearInR(sheet) ? { xLog: !!sheet.result.xLog } : null,
    series: series.map((s) => {
      const fill = g.seriesStyle?.[s.name]?.pointColor ?? (g.pointColor === 'white' ? '#fff' : g.pointColor === 'black' ? '#1a1a1a' : g.pointColor === 'custom' && g.pointCustom ? g.pointCustom : s.color);
      return { name: s.name, index: (sheet.data as XYData).series.indexOf(s.name), color: s.color, shape: s.shape, size: s.size, fill, stroke: isLight(fill) ? '#333' : darken(fill, 0.35), right: right.has(s.name) };
    })
  };
}

export function XYGraph({ sheet, selection, onSelect, onEdit, forExport, zoom, onNoteMove }: GProps) {
  const g = sheet.graph;
  const { series, xAxis, yAxis, yAxis2, right, legend, L } = xyModel(sheet);
  const X = xAxis.scale, Y0 = yAxis.scale;
  const lw = g.lineWidth;
  const interactive = !forExport && !!onSelect;
  const marks = !g.marksInR;
  const noLine = g.marksInR && linearInR(sheet);
  return (
    <Frame spec={g} yAxis={yAxis} yAxis2={yAxis2} xAxis={xAxis} legend={legend} L={L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      <defs><clipPath id={`plotclip-${sheet.id}`}><rect x={-2} y={-4} width={L.plotW + 4} height={L.plotH + 8} /></clipPath></defs>
      {series.map((s) => {
        const i = (sheet.data as XYData).series.indexOf(s.name);
        const sel = !forExport && selection?.kind === 'group' && selection.index === i;
        const Y = right.has(s.name) && yAxis2 ? yAxis2.scale : Y0;
        const means = s.rows.map((p) => ({ x: p.x, sm: summarize(p.vals), vals: p.vals }));
        const fill = g.seriesStyle?.[s.name]?.pointColor ?? (g.pointColor === 'white' ? '#fff' : g.pointColor === 'black' ? '#1a1a1a' : g.pointColor === 'custom' && g.pointCustom ? g.pointCustom : s.color);
        const stroke = isLight(fill) ? '#333' : darken(fill, 0.35);
        return (
          <g key={i} clipPath={`url(#plotclip-${sheet.id})`} onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: i }); } : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
            {s.band && (() => {
              const ok = s.band.x.map((x, k) => [x, s.band!.lo[k], s.band!.hi[k]] as const).filter(([, a, b]) => Number.isFinite(a) && Number.isFinite(b));
              return ok.length > 1 ? <path d={'M' + ok.map(([x, a]) => `${X(x)},${Y(a)}`).join('L') + 'L' + [...ok].reverse().map(([x, , b]) => `${X(x)},${Y(b)}`).join('L') + 'Z'} fill={s.color} fillOpacity={0.15} stroke="none" /> : null;
            })()}
            {s.curve2 && (
              <path d={'M' + s.curve2.x.map((x, k) => (Number.isFinite(s.curve2!.y[k]) ? `${X(x)},${Y(s.curve2!.y[k])}` : '')).filter(Boolean).join('L')} fill="none" stroke={s.color} strokeWidth={lw} strokeDasharray="5 4" />
            )}
            {s.curve && !noLine && (
              <path d={'M' + s.curve.x.map((x, k) => (Number.isFinite(s.curve!.y[k]) ? `${X(x)},${Y(s.curve!.y[k])}` : '')).filter(Boolean).join('L')}
                fill="none" stroke={s.color} strokeWidth={lw * 1.3} strokeOpacity={sel ? 1 : 0.95} />
            )}
            {marks && g.connect && means.length > 1 && (
              <path d={'M' + [...means].sort((a, b) => a.x - b.x).map((m) => `${X(m.x)},${Y(m.sm.mean)}`).join('L')} fill="none" stroke={s.color} strokeWidth={lw} />
            )}
            {marks && g.xyPoints === 'mean' && means.map((m, k) => {
              const e = errorExtent(m.sm, g.errorBar);
              if (!e) return null;
              const cx = X(m.x), cap = Math.max(6, g.pointSize * 0.9);
              return (
                <g key={`e${k}`} stroke={INK} strokeWidth={lw * 0.9}>
                  <line x1={cx} x2={cx} y1={Y(g.errorDirection === 'up' ? m.sm.mean : e[0])} y2={Y(e[1])} />
                  <line x1={cx - cap / 2} x2={cx + cap / 2} y1={Y(e[1])} y2={Y(e[1])} />
                  {g.errorDirection === 'both' && <line x1={cx - cap / 2} x2={cx + cap / 2} y1={Y(e[0])} y2={Y(e[0])} />}
                </g>
              );
            })}
            {!marks ? null : g.xyPoints === 'mean'
              ? means.map((m, k) => <Marker key={k} x={X(m.x)} y={Y(m.sm.mean)} size={s.size} shape={s.shape} fill={fill} stroke={stroke} />)
              : means.flatMap((m, k) => m.vals.map((v, j) => <Marker key={`${k}-${j}`} x={X(m.x)} y={Y(v)} size={s.size} shape={s.shape} fill={fill} stroke={stroke} />))}
            {sel && means.map((m, k) => <circle key={`s${k}`} cx={X(m.x)} cy={Y(m.sm.mean)} r={g.pointSize} fill="none" stroke="#2f7cf6" strokeDasharray="3 2" />)}
          </g>
        );
      })}
    </Frame>
  );
}

// ------------------------------------------------------------------ survival

interface KM { name: string; time: number[]; surv: number[]; lower: (number | null)[]; upper: (number | null)[]; censor_time: number[]; censor_surv: number[] }

function survModel(sheet: Sheet) {
  const d = sheet.data as SurvivalData;
  const g = sheet.graph;
  const res = sheet.result && sheet.result.kind === 'survival' ? sheet.result : null;
  const curves: KM[] = res ? (res.curves as KM[]).map((c) => ({ ...c, time: [].concat(c.time as never), surv: [].concat(c.surv as never), censor_time: [].concat((c.censor_time ?? []) as never), censor_surv: [].concat((c.censor_surv ?? []) as never), lower: [].concat((c.lower ?? []) as never), upper: [].concat((c.upper ?? []) as never) })) : [];
  const times = d.time.filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  const maxT = Math.max(1, ...times);
  const k = g.survPercent ? 100 : 1;
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  const xAxis = numAxis(0, maxT, 0, plotW, { min: g.xMin, max: g.xMax, tick: g.xTick, zero: true });
  const yAxis = numAxis(0, k, plotH, 0, yOpts(g, { log: false, min: g.yMin ?? 0, max: g.yMax ?? k, tick: g.yTick ?? (g.survPercent ? 25 : 0.25) }));
  const shown = (n: string) => !g.seriesStyle?.[n]?.hidden;
  const legend = d.groups.map((n, i): LegendItem => ({ index: i, name: n, color: groupColor(g.palette, g.colorOverrides, n, i), kind: 'line' })).filter((l) => shown(l.name));
  let L = frameLayout(g, yAxis, xAxis, legend);
  // number at risk at each X tick: subjects whose time is at or beyond it
  let atRisk: { y0: number; lineH: number; ticks: number[]; rows: { name: string; n: number[] }[] } | null = null;
  if (g.showAtRisk) {
    const ticks = xAxis.ticks.filter((t) => t >= xAxis.domain[0] && t <= xAxis.domain[1]);
    const rows = d.groups.map((name, gi) => ({ name, n: ticks.map((t) => d.time.reduce<number>((acc, tt, r) => acc + (typeof tt === 'number' && tt >= t && typeof d.values[r]?.[gi] === 'number' ? 1 : 0), 0)) })).filter((r) => shown(r.name));
    const lineH = L.fs * 1.35;
    atRisk = { y0: L.base.height - L.top + L.fs * 0.6, lineH, ticks, rows };
    const more = lineH * (rows.length + 1) + L.fs * 0.6;
    L = { ...L, base: { ...L.base, height: L.base.height + more }, size: { ...L.size, height: L.size.height + more } };
  }
  return { curves: curves.filter((c) => shown(c.name)), any: curves.length > 0, k, xAxis, yAxis, legend, L, names: d.groups, atRisk };
}

export function SurvivalGraph({ sheet, selection, onSelect, onEdit, forExport, zoom, onNoteMove }: GProps) {
  const g = sheet.graph;
  const { curves, any, k, xAxis, yAxis, legend, L, names, atRisk } = survModel(sheet);
  const X = xAxis.scale, Y = yAxis.scale;
  const interactive = !forExport && !!onSelect;
  const tEnd = xAxis.domain[1];
  return (
    <Frame spec={g} yAxis={yAxis} xAxis={xAxis} legend={legend} L={L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      <defs><clipPath id={`surv-${sheet.id}`}><rect x={-4} y={-6} width={L.plotW + 8} height={L.plotH + 12} /></clipPath></defs>
      {!any && <text x={L.plotW / 2} y={L.plotH / 2} textAnchor="middle" fill="#999">Survival curves appear once R has analysed the table</text>}
      {curves.map((c) => {
        const i = names.indexOf(c.name);
        const color = groupColor(g.palette, g.colorOverrides, c.name, i);
        const step = (vals: (number | null)[]) => {
          let p = `M${X(c.time[0])},${Y((vals[0] ?? 1) * k)}`;
          for (let j = 1; j < c.time.length; j++) p += `H${X(c.time[j])}V${Y((vals[j] ?? vals[j - 1] ?? 0) * k)}`;
          return p;
        };
        const lastT = c.censor_time.length ? Math.max(c.time[c.time.length - 1], ...c.censor_time) : c.time[c.time.length - 1];
        const band = () => {
          const up = c.time.map((t, j) => [t, (c.upper[j] ?? c.surv[j]) * k] as const);
          const lo = c.time.map((t, j) => [t, (c.lower[j] ?? c.surv[j]) * k] as const);
          let p = `M${X(up[0][0])},${Y(up[0][1])}`;
          for (let j = 1; j < up.length; j++) p += `H${X(up[j][0])}V${Y(up[j][1])}`;
          p += `H${X(lastT)}V${Y(lo[lo.length - 1][1])}`;
          for (let j = lo.length - 1; j > 0; j--) p += `H${X(lo[j][0])}V${Y(lo[j - 1][1])}`;
          return p + 'Z';
        };
        const sel = !forExport && selection?.kind === 'group' && selection.index === i;
        return (
          <g key={c.name} clipPath={`url(#surv-${sheet.id})`} onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: i }); } : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
            {g.showCIBand && <path d={band()} fill={color} fillOpacity={0.15} stroke="none" />}
            <path d={step(c.surv) + `H${X(Math.min(lastT, tEnd))}`} fill="none" stroke={color} strokeWidth={g.lineWidth * (sel ? 1.8 : 1.3)} />
            {g.showCensor && c.censor_time.map((t, j) => (
              <line key={j} x1={X(t)} x2={X(t)} y1={Y(c.censor_surv[j] * k) - 5} y2={Y(c.censor_surv[j] * k) + 5} stroke={color} strokeWidth={g.lineWidth * 1.1} />
            ))}
          </g>
        );
      })}
      {atRisk && (
        <g fontSize={L.fs * 0.85} fill={INK}>
          <text x={-L.left + 4} y={atRisk.y0 + atRisk.lineH * 0.8} fontWeight={600}>Number at risk</text>
          {atRisk.rows.map((r, ri) => (
            <g key={r.name}>
              <text x={-L.left + 4} y={atRisk.y0 + atRisk.lineH * (ri + 1.8)} fill={groupColor(g.palette, g.colorOverrides, r.name, names.indexOf(r.name))}>{r.name}</text>
              {r.n.map((n, ti) => <text key={ti} x={X(atRisk.ticks[ti])} y={atRisk.y0 + atRisk.lineH * (ri + 1.8)} textAnchor="middle">{n}</text>)}
            </g>
          ))}
        </g>
      )}
      {g.showSig && sheet.result?.logrank && (
        <text x={L.plotW - 4} y={10} textAnchor="end" fill={INK} fontSize={g.fontSize * 0.9}>
          Log-rank {sheet.result.logrank.p < 0.0001 ? 'p<0.0001' : `p=${formatP(sheet.result.logrank.p)}`}
        </text>
      )}
    </Frame>
  );
}

// ------------------------------------------------------------------ contingency

function contModel(sheet: Sheet) {
  const d = sheet.data as ContingencyData;
  const g = sheet.graph;
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  const vals = d.rows.map((_, r) => {
    const row = d.cols.map((_, c) => { const v = d.counts[r]?.[c]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; });
    const tot = row.reduce((a, b) => a + b, 0) || 1;
    return g.percent ? row.map((v) => (100 * v) / tot) : row;
  });
  const top = g.stacked ? Math.max(1, ...vals.map((r) => r.reduce((a, b) => a + b, 0))) : Math.max(1, ...vals.flat());
  const band = plotW / Math.max(1, d.rows.length);
  const xAxis = { kind: 'cat' as const, labels: d.rows.map((t, i) => ({ text: t, x: (i + 0.5) * band, edit: `row:${i}` as const })) };
  const yAxis = numAxis(0, top, plotH, 0, yOpts(g, { log: false, min: g.yMin ?? 0 }));
  const legend: LegendItem[] = d.cols.map((n, i) => ({ index: i, name: n, color: groupColor(g.palette, g.colorOverrides, n, i), kind: 'rect' }));
  return { d, vals, band, xAxis, yAxis, legend, L: frameLayout(g, yAxis, xAxis, legend) };
}

/** width of a bar in a counts graph */
export function contingencyWidth(sheet: Sheet): number {
  const g = sheet.graph, { d, band } = contModel(sheet);
  return g.stacked ? band * g.barWidth : ((band * 0.82) / Math.max(1, d.cols.length)) * Math.min(0.95, g.barWidth + 0.25);
}

export function ContingencyGraph({ sheet, selection, onSelect, onEdit, forExport, zoom, onNoteMove }: GProps) {
  const g = sheet.graph;
  const { d, vals, band, xAxis, yAxis, legend, L } = contModel(sheet);
  const Y = yAxis.scale;
  const interactive = !forExport && !!onSelect;
  const nC = d.cols.length;
  const bars = vals.flatMap((row, r) => {
    const cx = (r + 0.5) * band;
    let acc = 0;
    return row.map((v, c) => {
      const color = groupColor(g.palette, g.colorOverrides, d.cols[c], c);
      const fill = g.fillMode === 'outline' ? '#fff' : color;
      const stroke = g.borderColor === 'match' ? darken(color, 0.35) : INK;
      let x: number, w: number, y0: number, y1: number;
      if (g.stacked) { w = contingencyWidth(sheet); x = cx - w / 2; y0 = acc; y1 = acc + v; acc += v; }
      else { const inner = (band * 0.82) / nC; w = contingencyWidth(sheet); x = r * band + band * 0.09 + (c + 0.5) * inner - w / 2; y0 = 0; y1 = v; }
      return (
        <rect key={`${r}-${c}`} x={x} y={Y(y1)} width={w} height={Math.max(0, Y(y0) - Y(y1))} fill={fill} fillOpacity={g.fillOpacity} stroke={stroke} strokeWidth={g.lineWidth}
          onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: c }); } : undefined} style={interactive ? { cursor: 'pointer' } : undefined} />
      );
    });
  });
  const p = sheet.result?.summary?.p;
  return (
    <Frame spec={g} yAxis={yAxis} xAxis={xAxis} legend={legend} L={L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      {bars}
      {g.showSig && typeof p === 'number' && (
        <text x={L.plotW / 2} y={-4} textAnchor="middle" fill={INK} fontSize={g.fontSize * 0.9}>
          {g.sigStyle === 'stars' ? stars(p) : `${g.sigStyle === 'both' ? `${stars(p)} ` : ''}${p < 0.0001 ? 'p<0.0001' : `p=${formatP(p)}`}`}
        </text>
      )}
    </Frame>
  );
}

// ------------------------------------------------------------------ parts of whole (pie / donut)

function pieSize(sheet: Sheet) {
  const g = sheet.graph; const d = sheet.data as PartsData;
  const D = Math.min(g.widthCm, g.heightCm) * PX_PER_CM;
  const legendW = g.showLegend ? 40 + Math.max(0, ...d.categories.map((c) => c.length * g.fontSize * 0.56)) : 0;
  const pad = 20 + g.fontSize * 2.6; // room for labels of thin slices, drawn outside the pie
  return { width: Math.ceil(D + 2 * pad + legendW), height: Math.ceil(D + 2 * pad + (g.title ? g.fontSize * 2.2 : 0)), D, legendW, pad };
}

export function PieGraph({ sheet, selection, onSelect, onEdit, forExport, zoom = 1, onNoteMove }: GProps) {
  const g = sheet.graph; const d = sheet.data as PartsData;
  const { width, height, D, pad } = pieSize(sheet), room = roomFor(g, width, height);
  const vals = d.values.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0));
  const tot = vals.reduce((a, b) => a + b, 0) || 1;
  const cx = pad + D / 2, cy = (g.title ? g.fontSize * 2.2 : 0) + pad + D / 2, R = D / 2, r0 = g.donut ? R * 0.55 : 0;
  let a = -Math.PI / 2;
  const interactive = !forExport && !!onSelect;
  const slices = vals.map((v, i) => {
    const a0 = a, a1 = a + (2 * Math.PI * v) / tot; a = a1;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rr: number, t: number) => `${cx + rr * Math.cos(t)},${cy + rr * Math.sin(t)}`;
    const path = v >= tot - 1e-12 ? `M${cx - R},${cy}A${R},${R} 0 1 1 ${cx + R},${cy}A${R},${R} 0 1 1 ${cx - R},${cy}Z`
      : r0 > 0 ? `M${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${large} 0 ${p(r0, a0)}Z` : `M${cx},${cy}L${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}Z`;
    const color = groupColor(g.palette, g.colorOverrides, d.categories[i], i);
    const mid = (a0 + a1) / 2, lr = r0 > 0 ? (R + r0) / 2 : R * 0.64;
    const label = g.pieLabels === 'none' || v === 0 ? '' : g.pieLabels === 'percent' ? `${Math.round((1000 * v) / tot) / 10}%` : String(v);
    const sel = !forExport && selection?.kind === 'group' && selection.index === i;
    return (
      <g key={i} onClick={interactive ? (e) => { e.stopPropagation(); onSelect?.({ kind: 'group', index: i }); } : undefined} style={interactive ? { cursor: 'pointer' } : undefined}>
        <path d={path} fill={color} fillOpacity={g.fillOpacity} stroke={sel ? '#2f7cf6' : '#fff'} strokeWidth={sel ? 2.5 : g.lineWidth} />
        {label && (() => {
          // a label that does not fit inside its slice goes just outside, with a short leader line
          const fits = (a1 - a0) * lr > label.length * g.fontSize * 0.5 + 6 && (r0 === 0 || R - r0 > g.fontSize * 1.2);
          if (fits) return <text x={cx + lr * Math.cos(mid)} y={cy + lr * Math.sin(mid)} dy="0.34em" textAnchor="middle" fontSize={g.fontSize * 0.9} fill={isLight(color) ? INK : '#fff'} fontWeight={600}>{label}</text>;
          const c = Math.cos(mid), s2 = Math.sin(mid), ro = R + g.fontSize * 0.9;
          return <g><line x1={cx + R * c} y1={cy + R * s2} x2={cx + (R + g.fontSize * 0.5) * c} y2={cy + (R + g.fontSize * 0.5) * s2} stroke={INK} strokeWidth={0.8} />
            <text x={cx + ro * c} y={cy + ro * s2} dy="0.34em" textAnchor={Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'start' : 'end'} fontSize={g.fontSize * 0.9} fill={INK} fontWeight={600}>{label}</text></g>;
        })()}
      </g>
    );
  });
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={room.size.width * zoom} height={room.size.height * zoom} viewBox={`0 0 ${room.size.width} ${room.size.height}`} fontFamily={g.fontFamily} fontSize={g.fontSize} style={{ background: '#fff', display: 'block' }} onClick={interactive ? () => onSelect?.(null) : undefined}>
      <rect width={room.size.width} height={room.size.height} fill="#fff" />
      <Shift pad={room.pad}>
      {g.title && <EditText fs={g.fontSize} k="title" value={g.title} onEdit={interactive ? onEdit : undefined} onPick={() => onSelect?.({ kind: 'title' })} x={pad + D / 2} y={g.fontSize * 1.4} textAnchor="middle" fontWeight={g.boldTitles ? 700 : 400} fontSize={g.fontSize * 1.3} />}
      {slices}
      {g.showLegend && d.categories.map((c, i) => (
        <g key={i} transform={`translate(${D + 2 * pad + 4},${cy - (d.categories.length * g.fontSize * 1.6) / 2 + i * g.fontSize * 1.6})`}>
          <rect x={0} y={-g.fontSize * 0.45} width={g.fontSize * 1.1} height={g.fontSize * 0.9} fill={groupColor(g.palette, g.colorOverrides, c, i)} />
          <text x={g.fontSize * 1.6} dy="0.34em">{c}</text>
        </g>
      ))}
      <Notes spec={g} W={width} H={height} interactive={interactive} selection={selection} onSelect={onSelect} onEdit={onEdit} onNoteMove={onNoteMove} />
      </Shift>
    </svg>
  );
}

// ------------------------------------------------------------------ multiple variables

function mvModel(sheet: Sheet) {
  const g = sheet.graph; const d = sheet.data as MultiVarData;
  const res = sheet.result && sheet.result.kind === 'multivar' ? sheet.result : null;
  const plotW = g.widthCm * PX_PER_CM, plotH = g.heightCm * PX_PER_CM;
  let pts: { x: number; y: number; c: number; r?: number; label?: string; hit?: -1 | 0 | 1 }[] = [];
  let xT = g.xTitle || d.vars[g.mvX] || 'X', yT = g.yTitle || d.vars[g.mvY] || 'Y';
  let arrows: { x: number; y: number; name: string }[] = [];
  let bars: { name: string; v: number; cum?: number }[] | null = null;
  let zeroLines = false; let thresholds: { x?: number[]; y?: number } | null = null;
  const labels = d.labels?.[0]?.values ?? [];
  const pca = res?.analysis === 'pca' && res.scores;
  const view = pca ? g.pcaPlot ?? 'scores' : null;
  if (pca && view === 'scree') {
    const pct: number[] = [].concat(res.pct);
    bars = pct.map((v, i) => ({ name: `PC${i + 1}`, v, cum: [].concat(res.cum_pct)[i] as number }));
    xT = 'Principal component'; yT = '% of variance';
  } else if (pca && view === 'loadings') {
    const L: number[][] = [].concat(res.loadings).map((r: any) => [].concat(r));
    const vars: string[] = [].concat(res.vars);
    pts = L.map((r, i) => ({ x: r[0], y: r[1], c: 0, label: vars[i] }));
    arrows = pts.map((p) => ({ x: p.x, y: p.y, name: p.label! })); pts = [];
    xT = `PC1 loading (${res.pct[0].toFixed(1)}%)`; yT = `PC2 loading (${res.pct[1].toFixed(1)}%)`; zeroLines = true;
  } else if (pca) {
    const s1 = [].concat(res.scores.pc1), s2 = [].concat(res.scores.pc2);
    pts = s1.map((x: number, i: number) => ({ x, y: s2[i], c: 0 }));
    xT = `PC1 (${res.pct[0].toFixed(1)}%)`; yT = `PC2 (${res.pct[1].toFixed(1)}%)`; zeroLines = true;
    if (view === 'biplot') {
      const L: number[][] = [].concat(res.loadings).map((r: any) => [].concat(r));
      const vars: string[] = [].concat(res.vars);
      const span = Math.max(...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))), 1);
      const lmax = Math.max(...L.map((r) => Math.hypot(r[0], r[1])), 1e-9);
      arrows = L.map((r, i) => ({ x: (r[0] / lmax) * span * 0.8, y: (r[1] / lmax) * span * 0.8, name: vars[i] }));
    }
  } else {
    const xs = d.values[g.mvX] ?? [], ys = d.values[g.mvY] ?? [], ss = g.mvPlot === 'bubble' ? d.values[g.mvSize ?? 2] ?? [] : [];
    const cl: number[] = res && (res.analysis === 'kmeans' || res.analysis === 'hclust') ? [].concat(res.cluster) : [];
    const rows: number[] = res && cl.length ? [].concat(res.rows) : [];
    const volcano = g.mvPlot === 'volcano';
    const fc = g.volcanoFC ?? 1, pc = g.volcanoP ?? 0.05;
    const smax = Math.max(...ss.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).map(Math.abs), 1e-9);
    for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
      const x = xs[i]; let y = ys[i];
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (volcano) { if (y <= 0) continue; const p = y; y = -Math.log10(p); pts.push({ x, y, c: 0, label: labels[i] ?? undefined, hit: p < pc && Math.abs(x) >= fc ? (x > 0 ? 1 : -1) : 0 }); continue; }
      const sv = ss[i];
      pts.push({ x, y, c: cl.length ? (cl[rows.indexOf(i)] ?? 1) - 1 : 0, r: g.mvPlot === 'bubble' && typeof sv === 'number' && Number.isFinite(sv) ? 3 + 17 * Math.sqrt(Math.abs(sv) / smax) : undefined, label: labels[i] ?? undefined });
    }
    if (volcano) { yT = g.yTitle && g.yTitle !== d.vars[g.mvY] ? g.yTitle : `−log₁₀ ${d.vars[g.mvY] ?? 'P'}`; thresholds = { x: [-fc, fc], y: -Math.log10(pc) }; }
  }
  const allX = [...pts.map((p) => p.x), ...arrows.map((a) => a.x)], allY = [...pts.map((p) => p.y), ...arrows.map((a) => a.y)];
  const sym = zeroLines || g.mvPlot === 'volcano';
  const xAxis = bars ? { ...numAxis(0.5, bars.length + 0.5, 0, plotW, { min: 0.5, max: bars.length + 0.5, tick: 1 }), fmt: (t: number) => `PC${Math.round(t)}` } : numAxis(Math.min(sym ? -1e-9 : 0, ...allX), Math.max(sym ? 1e-9 : 1, ...allX), 0, plotW, { min: g.xMin, max: g.xMax, tick: g.xTick, zero: !sym });
  const yAxis = bars ? numAxis(0, 100, plotH, 0, yOpts(g, { log: false, zero: true })) : numAxis(Math.min(sym && g.mvPlot !== 'volcano' ? -1e-9 : 0, ...allY), Math.max(1, ...allY), plotH, 0, yOpts(g, { log: false, zero: !sym }));
  const spec = { ...g, xTitle: xT, yTitle: yT };
  return { spec, pts, arrows, bars, zeroLines, thresholds, xAxis, yAxis, L: frameLayout(spec, yAxis, xAxis, []), heat: res?.analysis === 'correlation_matrix' ? res : null };
}

function heatColor(r: number) {
  const t = Math.max(-1, Math.min(1, r));
  const mix = (a: number[], b: number[], f: number) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  const c = t >= 0 ? mix([247, 247, 247], [178, 24, 43], t) : mix([247, 247, 247], [33, 102, 172], -t);
  return `rgb(${c.join(',')})`;
}

export function MultivarGraph({ sheet, selection, onSelect, onEdit, forExport, zoom = 1, onNoteMove }: GProps) {
  const g = sheet.graph;
  const M = mvModel(sheet);
  if (M.heat) {
    const vars: string[] = [].concat(M.heat.vars); const k = vars.length; const cell = Math.min(60, (g.widthCm * PX_PER_CM) / k);
    const lab = Math.max(...vars.map((v) => v.length)) * g.fontSize * 0.56 + 10;
    const W = lab + k * cell + 70, H0 = lab + k * cell + 20, up = g.title ? g.fontSize * 2 : 0, H = H0 + up, room = roomFor(g, W, H);
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width={room.size.width * zoom} height={room.size.height * zoom} viewBox={`0 0 ${room.size.width} ${room.size.height}`} fontFamily={g.fontFamily} fontSize={g.fontSize * 0.85} style={{ background: '#fff', display: 'block' }}>
        <rect width={room.size.width} height={room.size.height} fill="#fff" />
        <Shift pad={room.pad}>
        {g.title && <EditText fs={g.fontSize} k="title" value={g.title} onEdit={!forExport && onSelect ? onEdit : undefined} onPick={() => onSelect?.({ kind: 'title' })} x={lab + (k * cell) / 2} y={g.fontSize * 1.4} textAnchor="middle" fontSize={g.fontSize * 1.2} fontWeight={g.boldTitles ? 700 : 400} />}
        <g transform={`translate(0,${up})`}>
        {vars.map((v, i) => <text key={`r${i}`} x={lab - 6} y={lab + (i + 0.5) * cell} dy="0.34em" textAnchor="end">{v}</text>)}
        {vars.map((v, j) => <text key={`c${j}`} transform={`translate(${lab + (j + 0.5) * cell},${lab - 6}) rotate(-45)`}>{v}</text>)}
        {vars.map((_, i) => vars.map((_, j) => { const r = [].concat(M.heat.r[i])[j] as number; const p = [].concat(M.heat.p[i])[j] as number | null;
          return (
            <g key={`${i}-${j}`}>
              <rect x={lab + j * cell} y={lab + i * cell} width={cell} height={cell} fill={r === null ? '#eee' : heatColor(r)} stroke="#fff" />
              <text x={lab + (j + 0.5) * cell} y={lab + (i + 0.5) * cell} dy="0.34em" textAnchor="middle" fontSize={g.fontSize * 0.75} fill={Math.abs(r) > 0.6 ? '#fff' : INK}>{r === null ? '' : r.toFixed(2)}{p !== null && p < 0.05 && i !== j ? '*' : ''}</text>
            </g>); }))}
        <defs><linearGradient id={`hg-${sheet.id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={heatColor(-1)} /><stop offset="0.5" stopColor={heatColor(0)} /><stop offset="1" stopColor={heatColor(1)} /></linearGradient></defs>
        <rect x={lab + k * cell + 18} y={lab} width={12} height={k * cell} fill={`url(#hg-${sheet.id})`} />
        <text x={lab + k * cell + 34} y={lab + 8}>1</text><text x={lab + k * cell + 34} y={lab + (k * cell) / 2 + 4}>0</text><text x={lab + k * cell + 34} y={lab + k * cell}>−1</text>
        </g>
        <Notes spec={g} W={W} H={H} interactive={!forExport && !!onSelect} selection={selection} onSelect={onSelect} onEdit={onEdit} onNoteMove={onNoteMove} />
        </Shift>
      </svg>
    );
  }
  const X = M.xAxis.scale, Y = M.yAxis.scale;
  const cols = ['#0072B2', '#E69F00', '#009E73', '#D55E00', '#CC79A7', '#56B4E9'];
  const base = groupColor(g.palette, g.colorOverrides, 'points', 0);
  const fs = g.fontSize * 0.8;
  if (M.bars) {
    const bw = M.L.plotW / M.bars.length;
    return (
      <Frame spec={M.spec} yAxis={M.yAxis} xAxis={M.xAxis} legend={[]} L={M.L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
        {M.bars.map((b, i) => <rect key={i} x={X(i + 1) - bw * 0.35} width={bw * 0.7} y={Y(b.v)} height={Y(0) - Y(b.v)} fill={base} stroke={darken(base, 0.35)} />)}
        <path d={'M' + M.bars.map((b, i) => `${X(i + 1)},${Y(b.cum ?? 0)}`).join('L')} fill="none" stroke={INK} strokeWidth={g.lineWidth} />
        {M.bars.map((b, i) => <circle key={`c${i}`} cx={X(i + 1)} cy={Y(b.cum ?? 0)} r={2.5} fill={INK} />)}
      </Frame>
    );
  }
  const hitCol = { 1: '#D55E00', '-1': '#0072B2', 0: '#9a9a9a' } as Record<string, string>;
  return (
    <Frame spec={M.spec} yAxis={M.yAxis} xAxis={M.xAxis} legend={[]} L={M.L} selection={selection} onSelect={onSelect} onEdit={onEdit} forExport={forExport} zoom={zoom} onNoteMove={onNoteMove}>
      {M.zeroLines && <g stroke="#bbb" strokeDasharray="3 3"><line x1={X(0)} x2={X(0)} y1={0} y2={M.L.plotH} /><line x1={0} x2={M.L.plotW} y1={Y(0)} y2={Y(0)} /></g>}
      {M.thresholds && <g stroke="#999" strokeDasharray="4 3">{M.thresholds.x?.map((v, i) => <line key={i} x1={X(v)} x2={X(v)} y1={0} y2={M.L.plotH} />)}{M.thresholds.y !== undefined && <line x1={0} x2={M.L.plotW} y1={Y(M.thresholds.y)} y2={Y(M.thresholds.y)} />}</g>}
      {M.pts.map((p, i) => {
        const c = p.hit !== undefined ? hitCol[String(p.hit)] : M.pts.some((q) => q.c > 0) ? cols[p.c % cols.length] : base;
        return p.r ? <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={p.r} fill={c} fillOpacity={0.55} stroke={darken(c, 0.35)} />
          : <Marker key={i} x={X(p.x)} y={Y(p.y)} size={p.hit === 0 ? g.pointSize * 0.8 : g.pointSize} shape={g.pointShape} fill={c} stroke={darken(c, 0.35)} />;
      })}
      {M.pts.filter((p) => p.hit && p.label).sort((a, b) => b.y - a.y).slice(0, 12).map((p, i) => <text key={`l${i}`} x={X(p.x) + 5} y={Y(p.y) - 4} fontSize={fs}>{p.label}</text>)}
      {M.arrows.length > 0 && <defs><marker id={`pcarrow-${sheet.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#c0392b" /></marker></defs>}
      {M.arrows.map((a, i) => (
        <g key={`a${i}`}>
          <line x1={X(0)} y1={Y(0)} x2={X(a.x)} y2={Y(a.y)} stroke="#c0392b" strokeWidth={g.lineWidth} markerEnd={`url(#pcarrow-${sheet.id})`} />
          <text x={X(a.x) + (a.x >= 0 ? 4 : -4)} y={Y(a.y) + (a.y >= 0 ? -4 : 10)} textAnchor={a.x >= 0 ? 'start' : 'end'} fontSize={fs} fill="#c0392b">{a.name}</text>
        </g>
      ))}
    </Frame>
  );
}

/** Where the plot area starts inside the graph (px), so panels in a figure can be lined up by their axes. */
export function otherPlotOrigin(sheet: Sheet): { left: number; top: number } {
  const L = sheet.data.kind === 'xy' ? xyModel(sheet).L : sheet.data.kind === 'survival' ? survModel(sheet).L : sheet.data.kind === 'contingency' ? contModel(sheet).L
    : sheet.data.kind === 'multivar' && !mvModel(sheet).heat ? mvModel(sheet).L : null;
  return L ? { left: L.left + L.pad.l, top: L.top + L.pad.t } : { left: 0, top: 0 };
}

export function otherGraphSize(sheet: Sheet) {
  if (sheet.data.kind === 'xy') return xyModel(sheet).L.size;
  if (sheet.data.kind === 'survival') return survModel(sheet).L.size;
  if (sheet.data.kind === 'parts') { const p = pieSize(sheet); return roomFor(sheet.graph, p.width, p.height).size; }
  if (sheet.data.kind === 'multivar') {
    const M = mvModel(sheet);
    if (M.heat) { const vars: string[] = [].concat(M.heat.vars); const k = vars.length; const cell = Math.min(60, (sheet.graph.widthCm * PX_PER_CM) / k); const lab = Math.max(...vars.map((v) => v.length)) * sheet.graph.fontSize * 0.56 + 10; return roomFor(sheet.graph, lab + k * cell + 70, lab + k * cell + 20 + (sheet.graph.title ? sheet.graph.fontSize * 2 : 0)).size; }
    return M.L.size;
  }
  return contModel(sheet).L.size;
}
