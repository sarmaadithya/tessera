// Turns the picture Tessera draws (its SVG) into ggplot2 code that draws the same shapes in the same places:
// rectangles, lines, curves, symbols and text, with their colours, line widths, dashes, clipping and hatching.
// Used for graph types whose R code is not written from the data step by step (XY fits, survival curves, heat maps,
// violins, histograms, …): the data and statistics are still rebuilt in R above it, and the graph matches exactly.

type M = [number, number, number, number, number, number]; // a b c d e f
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ap = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function parseTransform(t: string | undefined): M {
  let m = I;
  if (!t) return m;
  const re = /(matrix|translate|scale|rotate)\(([^)]*)\)/g;
  let k: RegExpExecArray | null;
  while ((k = re.exec(t))) {
    const v = k[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (k[1] === 'translate') m = mul(m, [1, 0, 0, 1, v[0] || 0, v[1] || 0]);
    else if (k[1] === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (k[1] === 'matrix') m = mul(m, v as M);
    else if (k[1] === 'rotate') {
      const a = (v[0] * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const cx = v[1] || 0, cy = v[2] || 0;
      m = mul(m, [1, 0, 0, 1, cx, cy]); m = mul(m, [c, s, -s, c, 0, 0]); m = mul(m, [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

// ---- a small, forgiving XML reader (React's static markup is well formed)
interface Node { tag: string; attrs: Record<string, string>; children: (Node | string)[] }
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#x27': "'", '#39': "'" };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (ENT[e] ?? (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : m)));
export function parseXml(xml: string): Node {
  const root: Node = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([\w:-]+)\s*>|<([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    if (m[1]) { if (stack.length > 1) stack.pop(); }
    else if (m[2]) {
      const attrs: Record<string, string> = {};
      const ar = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a: RegExpExecArray | null;
      while ((a = ar.exec(m[3]))) attrs[a[1]] = decode(a[2] ?? a[3] ?? '');
      const node: Node = { tag: m[2], attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (!m[4]) stack.push(node);
    } else if (m[5] !== undefined && !/^<!--|^<\?/.test(m[0])) stack[stack.length - 1].children.push(decode(m[5]));
  }
  return root;
}

// ---- path data → lists of points (curves and arcs are sampled finely)
function pathPoints(d: string): { pts: [number, number][]; closed: boolean }[] {
  const toks = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const out: { pts: [number, number][]; closed: boolean }[] = [];
  let cur: [number, number][] = [];
  let x = 0, y = 0, sx = 0, sy = 0, cmd = '', i = 0;
  let lastC: [number, number] | null = null;
  const num = () => Number(toks[i++]);
  const flush = (closed: boolean) => { if (cur.length) out.push({ pts: cur, closed }); cur = []; };
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'M') { flush(false); x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); sx = x; sy = y; cur.push([x, y]); cmd = rel ? 'l' : 'L'; lastC = null; }
    else if (C === 'L') { x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); cur.push([x, y]); lastC = null; }
    else if (C === 'H') { x = (rel ? x : 0) + num(); cur.push([x, y]); lastC = null; }
    else if (C === 'V') { y = (rel ? y : 0) + num(); cur.push([x, y]); lastC = null; }
    else if (C === 'Z') { x = sx; y = sy; flush(true); cur = []; lastC = null; if (i < toks.length && !/[a-zA-Z]/.test(toks[i])) cmd = 'L'; }
    else if (C === 'C' || C === 'S' || C === 'Q' || C === 'T') {
      let x1: number, y1: number, x2: number, y2: number;
      if (C === 'C') { x1 = (rel ? x : 0) + num(); y1 = (rel ? y : 0) + num(); x2 = (rel ? x : 0) + num(); y2 = (rel ? y : 0) + num(); }
      else if (C === 'S') { x1 = lastC ? 2 * x - lastC[0] : x; y1 = lastC ? 2 * y - lastC[1] : y; x2 = (rel ? x : 0) + num(); y2 = (rel ? y : 0) + num(); }
      else if (C === 'Q') { x1 = (rel ? x : 0) + num(); y1 = (rel ? y : 0) + num(); x2 = x1; y2 = y1; }
      else { x1 = lastC ? 2 * x - lastC[0] : x; y1 = lastC ? 2 * y - lastC[1] : y; x2 = x1; y2 = y1; }
      const ex = (rel ? x : 0) + num(), ey = (rel ? y : 0) + num();
      const quad = C === 'Q' || C === 'T';
      for (let k = 1; k <= 12; k++) {
        const t = k / 12, u = 1 - t;
        cur.push(quad ? [u * u * x + 2 * u * t * x1 + t * t * ex, u * u * y + 2 * u * t * y1 + t * t * ey]
          : [u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey]);
      }
      lastC = [x2, y2]; x = ex; y = ey;
    } else if (C === 'A') {
      const rx0 = num(), ry0 = num(), rot = num(), large = num(), sweep = num();
      const ex = (rel ? x : 0) + num(), ey = (rel ? y : 0) + num();
      cur.push(...arc(x, y, rx0, ry0, rot, !!large, !!sweep, ex, ey)); x = ex; y = ey; lastC = null;
    } else i++;
  }
  flush(false);
  return out;
}
function arc(x1: number, y1: number, rx: number, ry: number, phiDeg: number, fa: boolean, fs: boolean, x2: number, y2: number): [number, number][] {
  if (!rx || !ry) return [[x2, y2]];
  const phi = (phiDeg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * y1p) / ry, cyp = (-k * ry * x1p) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 36)));
  const pts: [number, number][] = [];
  for (let i = 1; i <= n; i++) { const t = t1 + (dt * i) / n; pts.push([cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c]); }
  return pts;
}

// ---- clipping to a rectangle (plot areas of XY graphs)
interface Box { x0: number; y0: number; x1: number; y1: number }
function clipPoly(pts: [number, number][], b: Box): [number, number][] {
  const edges: [(p: [number, number]) => boolean, (a: [number, number], c: [number, number]) => [number, number]][] = [
    [(p) => p[0] >= b.x0, (a, c) => [b.x0, a[1] + ((c[1] - a[1]) * (b.x0 - a[0])) / (c[0] - a[0])]],
    [(p) => p[0] <= b.x1, (a, c) => [b.x1, a[1] + ((c[1] - a[1]) * (b.x1 - a[0])) / (c[0] - a[0])]],
    [(p) => p[1] >= b.y0, (a, c) => [a[0] + ((c[0] - a[0]) * (b.y0 - a[1])) / (c[1] - a[1]), b.y0]],
    [(p) => p[1] <= b.y1, (a, c) => [a[0] + ((c[0] - a[0]) * (b.y1 - a[1])) / (c[1] - a[1]), b.y1]]
  ];
  let out = pts;
  for (const [inside, cut] of edges) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const p = src[i], q = src[(i + src.length - 1) % src.length];
      if (inside(p)) { if (!inside(q)) out.push(cut(q, p)); out.push(p); } else if (inside(q)) out.push(cut(q, p));
    }
  }
  return out;
}
function clipLine(pts: [number, number][], b: Box): [number, number][][] {
  const out: [number, number][][] = []; let cur: [number, number][] = [];
  const inB = (p: [number, number]) => p[0] >= b.x0 - 0.01 && p[0] <= b.x1 + 0.01 && p[1] >= b.y0 - 0.01 && p[1] <= b.y1 + 0.01;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i === 0) { if (inB(p)) cur.push(p); continue; }
    const a = pts[i - 1];
    // Liang–Barsky on the segment a→p
    let t0 = 0, t1 = 1; const dx = p[0] - a[0], dy = p[1] - a[1]; let ok = true;
    for (const [pp, qq] of [[-dx, a[0] - b.x0], [dx, b.x1 - a[0]], [-dy, a[1] - b.y0], [dy, b.y1 - a[1]]] as [number, number][]) {
      if (pp === 0) { if (qq < 0) { ok = false; break; } continue; }
      const r = qq / pp; if (pp < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (!ok) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const A: [number, number] = [a[0] + t0 * dx, a[1] + t0 * dy], B: [number, number] = [a[0] + t1 * dx, a[1] + t1 * dy];
    if (!cur.length || t0 > 0) { if (cur.length > 1) out.push(cur); cur = [A]; }
    cur.push(B);
    if (t1 < 1) { out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

// ---- styles
interface St { fill: string; stroke: string; sw: number; fo: number; so: number; op: number; dash: string; fs: number; fw: string; fstyle: string; anchor: string; baseline: string; clip?: Box; family: string }
const colour = (c: string | undefined): string | null => {
  if (!c || c === 'none' || c === 'transparent') return null;
  if (c === 'currentColor') return '#111111';
  const m = c.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const v = m[1].split(',').map((x) => parseFloat(x)); if (v.length === 4 && v[3] === 0) return null; return '#' + v.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''); }
  if (c === 'white') return '#ffffff'; if (c === 'black') return '#000000';
  return hex6(c);
};
/** #abc → #aabbcc (R wants six or eight hex digits) */
export const hex6 = (c: string) => (/^#[0-9a-f]{3}$/i.test(c) ? '#' + c.slice(1).split('').map((x) => x + x).join('') : /^#[0-9a-f]{4}$/i.test(c) ? '#' + c.slice(1).split('').map((x) => x + x).join('') : c);
function gradColour(stops: { o: number; c: string }[], t: number): string {
  if (!stops.length) return '#ffffff';
  const sorted = [...stops].sort((a, b) => a.o - b.o);
  let a = sorted[0], b = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) if (t >= sorted[i].o && t <= sorted[i + 1].o) { a = sorted[i]; b = sorted[i + 1]; break; }
  const f = b.o === a.o ? 0 : Math.max(0, Math.min(1, (t - a.o) / (b.o - a.o)));
  const rgb = (h: string) => { const x = hex6(h).replace('#', ''); return [0, 2, 4].map((k) => parseInt(x.slice(k, k + 2), 16)); };
  const A = rgb(a.c), B = rgb(b.c);
  return '#' + A.map((v, k) => Math.round(v + (B[k] - v) * f).toString(16).padStart(2, '0')).join('');
}
const alphaOf = (c: string | undefined) => { const m = c?.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/); return m ? Number(m[1]) : 1; };

interface Poly { k: 'poly'; pts: [number, number][]; fill: string | null; alpha: number; stroke: string | null; lwd: number; dash: string; pattern?: string }
interface Path { k: 'path'; pts: [number, number][]; stroke: string; lwd: number; alpha: number; dash: string; cap: string }
interface Text { k: 'text'; x: number; y: number; label: string; size: number; face: string; colour: string; hjust: number; angle: number; alpha: number; family: string }
type Shape = Poly | Path | Text;

/** read the SVG into flat shapes in picture coordinates (1/96 inch, from the top left) */
export function svgShapes(svg: string): { W: number; H: number; shapes: Shape[]; skipped: string[] } {
  const root = parseXml(svg);
  const svgEl = root.children.find((c): c is Node => typeof c !== 'string' && c.tag === 'svg');
  if (!svgEl) return { W: 0, H: 0, shapes: [], skipped: ['no picture'] };
  const vb = (svgEl.attrs.viewBox ?? '').split(/[\s,]+/).map(Number);
  const W = vb[2] || Number(svgEl.attrs.width) || 400, H = vb[3] || Number(svgEl.attrs.height) || 300;
  const shapes: Shape[] = []; const skipped = new Set<string>();
  const clips: Record<string, Box> = {}; const patterns: Record<string, string> = {};
  const gradients: Record<string, { x1: number; y1: number; x2: number; y2: number; stops: { o: number; c: string }[] }> = {};
  // first pass: clip paths and fill patterns
  const scan = (n: Node, m: M) => {
    const mm = mul(m, parseTransform(n.attrs.transform));
    if (n.tag === 'clipPath' && n.attrs.id) { const r = n.children.find((c): c is Node => typeof c !== 'string' && c.tag === 'rect'); if (r) { const [x0, y0] = ap(mm, +r.attrs.x || 0, +r.attrs.y || 0); const [x1, y1] = ap(mm, (+r.attrs.x || 0) + +r.attrs.width, (+r.attrs.y || 0) + +r.attrs.height); clips[n.attrs.id] = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) }; } }
    if (n.tag === 'pattern' && n.attrs.id) patterns[n.attrs.id] = n.attrs.id;
    if (n.tag === 'linearGradient' && n.attrs.id) {
      const stops = n.children.filter((c): c is Node => typeof c !== 'string' && c.tag === 'stop').map((c) => ({ o: parseFloat(c.attrs.offset ?? '0'), c: colour(c.attrs['stop-color'] ?? '#000000') ?? '#ffffff' }));
      gradients[n.attrs.id] = { x1: parseFloat(n.attrs.x1 ?? '0'), y1: parseFloat(n.attrs.y1 ?? '0'), x2: parseFloat(n.attrs.x2 ?? '1'), y2: parseFloat(n.attrs.y2 ?? '0'), stops };
    }
    n.children.forEach((c) => typeof c !== 'string' && scan(c, mm));
  };
  scan(svgEl, I);
  const base: St = { fill: '#000000', stroke: 'none', sw: 1, fo: 1, so: 1, op: 1, dash: '', fs: Number(svgEl.attrs['font-size'] ?? svgEl.attrs.fontSize) || 12, fw: 'normal', fstyle: 'normal', anchor: 'start', baseline: 'auto', family: svgEl.attrs['font-family'] ?? '' };
  const px = (v: string | undefined, d = 0) => (v === undefined ? d : parseFloat(v));
  const walk = (n: Node, m0: M, st0: St) => {
    if (['defs', 'clipPath', 'pattern', 'title', 'desc', 'metadata', 'style'].includes(n.tag)) return;
    const a = n.attrs;
    if (a.display === 'none' || a.visibility === 'hidden') return;
    const m = mul(m0, parseTransform(a.transform));
    const st: St = { ...st0 };
    if (a.fill !== undefined) st.fill = a.fill;
    if (a.stroke !== undefined) st.stroke = a.stroke;
    if (a['stroke-width'] !== undefined) st.sw = parseFloat(a['stroke-width']);
    if (a['fill-opacity'] !== undefined) st.fo = parseFloat(a['fill-opacity']);
    if (a['stroke-opacity'] !== undefined) st.so = parseFloat(a['stroke-opacity']);
    if (a.opacity !== undefined) st.op = st0.op * parseFloat(a.opacity);
    if (a['stroke-dasharray'] !== undefined) st.dash = a['stroke-dasharray'];
    if (a['font-size'] !== undefined) st.fs = parseFloat(a['font-size']);
    if (a['font-weight'] !== undefined) st.fw = a['font-weight'];
    if (a['font-style'] !== undefined) st.fstyle = a['font-style'];
    if (a['font-family'] !== undefined) st.family = a['font-family'];
    if (a['text-anchor'] !== undefined) st.anchor = a['text-anchor'];
    if (a['dominant-baseline'] !== undefined) st.baseline = a['dominant-baseline'];
    if (a['clip-path']) { const id = a['clip-path'].match(/#([^)]+)/)?.[1]; if (id && clips[id]) st.clip = clips[id]; }
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
    const fillC = (() => { if (st.fill.startsWith('url(')) return { c: null, pat: st.fill.match(/#([^)]+)/)?.[1] }; return { c: colour(st.fill), pat: undefined }; })();
    const strokeC = colour(st.stroke);
    const lwd = st.sw * scale;
    const addPoly = (pts: [number, number][], closed: boolean) => {
      const T = pts.map(([x, y]) => ap(m, x, y));
      if (closed && (fillC.c || fillC.pat)) {
        const P = st.clip ? clipPoly(T, st.clip) : T;
        const grad = fillC.pat && gradients[fillC.pat] ? gradColour(gradients[fillC.pat].stops, 0.5) : null;
        if (P.length > 2) shapes.push({ k: 'poly', pts: P, fill: fillC.c ?? grad ?? patternBg(fillC.pat!), alpha: st.fo * st.op * alphaOf(st.fill), stroke: null, lwd: 0, dash: '', pattern: grad ? undefined : fillC.pat });
      }
      if (strokeC && lwd > 0) {
        const line = closed ? [...T, T[0]] : T;
        for (const seg of st.clip ? clipLine(line, st.clip) : [line]) if (seg.length > 1) shapes.push({ k: 'path', pts: seg, stroke: strokeC, lwd, alpha: st.so * st.op * alphaOf(st.stroke), dash: st.dash, cap: a['stroke-linecap'] ?? 'butt' });
      }
    };
    switch (n.tag) {
      case 'svg': case 'g': case 'a': case 'switch': break;
      case 'rect': {
        const x = px(a.x), y = px(a.y), w = px(a.width), h = px(a.height);
        const gid = fillC.pat && gradients[fillC.pat] ? fillC.pat : null;
        if (gid && w > 0 && h > 0) {
          // a colour scale: drawn as thin slices along the gradient
          const gr = gradients[gid]; const N = 60;
          for (let k = 0; k < N; k++) {
            const t0 = k / N, t1 = (k + 1) / N, tm = (t0 + t1) / 2;
            const pt = (t: number): [number, number] => [x + w * (gr.x1 + (gr.x2 - gr.x1) * t), y + h * (gr.y1 + (gr.y2 - gr.y1) * t)];
            const [ax, ay] = pt(t0), [bx, by] = pt(t1);
            const vert = Math.abs(gr.y2 - gr.y1) > Math.abs(gr.x2 - gr.x1);
            const q4: [number, number][] = vert ? [[x, ay], [x + w, ay], [x + w, by], [x, by]] : [[ax, y], [bx, y], [bx, y + h], [ax, y + h]];
            shapes.push({ k: 'poly', pts: q4.map(([u, v]) => ap(m, u, v)), fill: gradColour(gr.stops, tm), alpha: st.op, stroke: null, lwd: 0, dash: '' });
          }
          if (strokeC && lwd > 0) { const T = ([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]] as [number, number][]).map(([u, v]) => ap(m, u, v)); shapes.push({ k: 'path', pts: T, stroke: strokeC, lwd, alpha: 1, dash: st.dash, cap: 'butt' }); }
          return;
        }
        if (w > 0 && h > 0) addPoly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true); return;
      }
      case 'circle': case 'ellipse': { const cx = px(a.cx), cy = px(a.cy), rx = px(a.r ?? a.rx), ry = px(a.r ?? a.ry); if (rx > 0) addPoly(Array.from({ length: 28 }, (_, i) => [cx + rx * Math.cos((i / 28) * 2 * Math.PI), cy + ry * Math.sin((i / 28) * 2 * Math.PI)] as [number, number]), true); return; }
      case 'line': {
        const x1 = px(a.x1), y1 = px(a.y1), x2 = px(a.x2), y2 = px(a.y2);
        addPoly([[x1, y1], [x2, y2]], false);
        if (a['marker-end'] && strokeC) { // the arrowhead: 6 line widths long, its tip just past the end of the line
          const u = Math.atan2(y2 - y1, x2 - x1), k = 0.6 * st.sw;
          shapes.push({ k: 'poly', pts: ([[-9, -5], [1, 0], [-9, 5]] as [number, number][]).map(([p, q0]) => ap(m, x2 + k * (p * Math.cos(u) - q0 * Math.sin(u)), y2 + k * (p * Math.sin(u) + q0 * Math.cos(u)))), fill: strokeC, alpha: st.op, stroke: null, lwd: 0, dash: '' });
        }
        return;
      }
      case 'polyline': case 'polygon': { const v = (a.points ?? '').trim().split(/[\s,]+/).map(Number); const pts: [number, number][] = []; for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]); addPoly(pts, n.tag === 'polygon'); return; }
      case 'path': for (const sp of pathPoints(a.d ?? '')) addPoly(sp.pts, sp.closed || (!!fillC.c && !strokeC)); return;
      case 'text': textNode(n, m, st); return;
      case 'image': skipped.add('pictures'); return;
      default: break;
    }
    n.children.forEach((c) => { if (typeof c !== 'string') walk(c, m, st); });
  };
  const patternBg = (id: string) => { const mm = id.match(/^pat-[a-z-]+-([0-9a-f]{3,8})/i); return mm ? `#${mm[1]}` : '#ffffff'; };
  const textNode = (n: Node, m: M, st: St) => {
    // a text is one label, or several lines (tspans with their own x and dy)
    const em = (v: string | undefined, fs: number) => (!v ? 0 : v.endsWith('em') ? parseFloat(v) * fs : parseFloat(v));
    const x0 = parseFloat(n.attrs.x ?? '0'), y0 = parseFloat(n.attrs.y ?? '0');
    const lines: { x: number; y: number; text: string; fs: number; fw: string; fstyle: string; fill: string }[] = [];
    // a dy on the first line's own tspan replaces the text's dy
    const first = n.children.find((c) => typeof c !== 'string' || c.trim());
    let cx = x0, cy = y0 + (first && typeof first !== 'string' && first.attrs.dy !== undefined ? 0 : em(n.attrs.dy, st.fs));
    let cur: (typeof lines)[number] | null = null;
    const push = (t: string, s: St, nx?: number, dy?: number) => {
      if (nx !== undefined || (dy && cur)) { if (cur) lines.push(cur); cur = null; if (nx !== undefined) cx = nx; }
      if (dy) cy += dy;
      if (!cur) cur = { x: cx, y: cy, text: '', fs: s.fs, fw: s.fw, fstyle: s.fstyle, fill: s.fill };
      cur.text += t;
    };
    for (const c of n.children) {
      if (typeof c === 'string') { push(c, st); continue; }
      if (c.tag !== 'tspan') continue;
      const s2: St = { ...st, fs: c.attrs['font-size'] ? parseFloat(c.attrs['font-size']) : st.fs, fw: c.attrs['font-weight'] ?? st.fw };
      const t = c.children.filter((z): z is string => typeof z === 'string').join('');
      push(t, cur ? { ...st } : s2, c.attrs.x !== undefined ? parseFloat(c.attrs.x) : undefined, em(c.attrs.dy, st.fs));
    }
    if (cur) lines.push(cur);
    const angle = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
    for (const l of lines) {
      if (!l.text.trim()) continue;
      // SVG places the baseline; ggplot2 centres the text: move up by about a third of the font size
      const mid = st.baseline === 'middle' || st.baseline === 'central';
      const [x, y] = ap(m, l.x, mid ? l.y - l.fs * 0.1 : l.y - l.fs * 0.35);
      const c = colour(l.fill) ?? '#111111';
      shapes.push({ k: 'text', x, y, label: l.text, size: l.fs * scale, face: (/bold|[6-9]00/.test(l.fw) ? 'bold' : 'plain') + (l.fstyle === 'italic' ? (/bold|[6-9]00/.test(l.fw) ? '.italic' : 'italic') : '') .replace('plainitalic', 'italic'),
        colour: c, hjust: st.anchor === 'middle' ? 0.5 : st.anchor === 'end' ? 1 : 0, angle: -angle, alpha: st.op, family: st.family });
    }
  };
  walk(svgEl, I, base);
  return { W, H, shapes, skipped: [...skipped] };
}

// ---- text R's standard PDF fonts can show
const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
/** characters outside R's PDF fonts written in a form they can show */
export function rSafe(t: string): string {
  return t.replace(/\u2212|\u2013/g, '-').replace(/\u2014/g, '--').replace(/\u2264/g, '<=').replace(/\u2265/g, '>=').replace(/[\u2009\u202f\u2007]/g, ' ').replace(/\u2026/g, '...').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
}
/** "10⁻⁹" → the plotmath expression 10^{-9}; null when the text has no superscripts */
export function plotmath(t: string): string | null {
  if (!/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/.test(t)) return null;
  const m = t.match(/^(.*?)([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)$/);
  if (!m) return null;
  const base = rSafe(m[1]).trim(); const sup = m[2].split('').map((c) => SUP[c]).join('');
  if (!/^[\w.]*$/.test(base)) return null;
  return `${base || "''"}^{${sup}}`;
}

// ---- R code
const r1 = (v: number) => (Math.round(v * 100) / 100).toString();
const q = (s: string) => JSON.stringify(s);
const linetype = (dash: string, lwd: number) => {
  if (!dash) return 'solid';
  const v = dash.split(/[\s,]+/).map(Number).filter((x) => x > 0);
  if (!v.length) return 'solid';
  // ggplot2 dash patterns are hex digits in units of the line width
  const hex = v.slice(0, 4).map((x) => Math.max(1, Math.min(15, Math.round(x / Math.max(0.5, lwd))))).map((x) => x.toString(16)).join('');
  return hex.length % 2 ? hex + hex : hex;
};
const famOf = (f: string) => (/times|georgia|serif(?!-)/i.test(f) && !/sans/i.test(f) ? 'serif' : /mono|courier/i.test(f) ? 'mono' : 'sans');

/** ggplot2 code drawing the picture shape for shape, in the order Tessera draws it */
export function svgToR(svg: string, note = ''): { code: string; W: number; H: number } {
  const { W, H, shapes, skipped } = svgShapes(svg);
  const out: string[] = [];
  out.push(`library(ggplot2)

# ---- the picture, shape by shape, exactly where Tessera draws it ----------------
# ${note || 'Positions were worked out by Tessera from the data above.'}
# Units are Tessera's: 1/96 inch from the top left of a ${r1(W)} x ${r1(H)} picture.${skipped.length ? `\n# Not drawn here: ${skipped.join(', ')}.` : ''}
W <- ${r1(W)}; H <- ${r1(H)}
up <- function(y) H - y                                  # ggplot2 counts heights from the bottom
gscale <- if (exists("panel_scale")) panel_scale else 1  # a figure script shrinks or enlarges the whole graph
txt <- function(px) px * gscale * 0.75 / ggplot2::.pt    # text size: Tessera px -> ggplot2 size
lin <- function(px) px * gscale / ggplot2::.pt           # line width: Tessera px -> ggplot2 linewidth
p <- ggplot()
`);
  // consecutive shapes of one kind go into one layer, so the drawing order is kept and the code stays short
  let i = 0, id = 0;
  while (i < shapes.length) {
    const k = shapes[i].k;
    let j = i; while (j < shapes.length && shapes[j].k === k && !(k === 'poly' && (shapes[j] as Poly).pattern)) j++;
    if (k === 'poly' && (shapes[i] as Poly).pattern) j = i + 1;
    const grp = shapes.slice(i, Math.max(j, i + 1));
    if (k === 'poly') {
      const xs: string[] = [], ys: string[] = [], ids: number[] = [], fill: string[] = [], alpha: string[] = [], cnt: number[] = [];
      for (const s of grp as Poly[]) { id++; for (const [x, y] of s.pts) { xs.push(r1(x)); ys.push(r1(y)); ids.push(id); } fill.push(q(s.fill ?? '#ffffff')); alpha.push(r1(s.alpha)); cnt.push(s.pts.length); }
      const rep = (a: string[]) => (a.every((x) => x === a[0]) ? a[0] : `rep(c(${a.join(',')}), times = c(${cnt.join(',')}))`);
      out.push(`p <- p + geom_polygon(data = data.frame(x = c(${xs.join(',')}), y = up(c(${ys.join(',')})), g = ${rle(ids)},
  f = ${rep(fill)}, a = ${rep(alpha)}), aes(x, y, group = g, fill = f, alpha = a), colour = NA)\n`);
      const pat = (grp[0] as Poly).pattern;
      if (pat) out.push(`p <- p + hatch_poly(c(${(grp[0] as Poly).pts.map((p) => r1(p[0])).join(',')}), c(${(grp[0] as Poly).pts.map((p) => r1(p[1])).join(',')}), ${q(pat.replace(/^pat-([a-z-]+?)-[0-9a-f]+.*$/i, '$1'))})\n`);
    } else if (k === 'path') {
      const xs: string[] = [], ys: string[] = [], ids: number[] = [], col: string[] = [], lw: string[] = [], lt: string[] = [], al: string[] = [], cnt: number[] = [];
      for (const s of grp as Path[]) { id++; for (const [x, y] of s.pts) { xs.push(r1(x)); ys.push(r1(y)); ids.push(id); } col.push(q(s.stroke)); lw.push(r1(s.lwd)); lt.push(q(linetype(s.dash, s.lwd))); al.push(r1(s.alpha)); cnt.push(s.pts.length); }
      const rep = (a: string[]) => (a.every((x) => x === a[0]) ? a[0] : `rep(c(${a.join(',')}), times = c(${cnt.join(',')}))`);
      out.push(`p <- p + geom_path(data = data.frame(x = c(${xs.join(',')}), y = up(c(${ys.join(',')})), g = ${rle(ids)},
  cl = ${rep(col)}, lw = lin(${rep(lw)}), lt = ${rep(lt)}, a = ${rep(al)}), aes(x, y, group = g, colour = cl, linewidth = lw, linetype = lt, alpha = a), lineend = "butt", linejoin = "round")\n`);
    } else {
      const T = (grp as Text[]).map((t) => ({ ...t, math: plotmath(t.label), label: rSafe(t.label) }));
      for (const math of [false, true]) {
        const G = T.filter((t) => !!t.math === math);
        if (!G.length) continue;
        const col = (f: (t: (typeof G)[number]) => string) => `c(${G.map(f).join(',')})`;
        out.push(`p <- p + annotate("text", x = ${col((t) => r1(t.x))}, y = up(${col((t) => r1(t.y))}), label = ${col((t) => q(math ? t.math! : t.label))},${math ? ' parse = TRUE,' : ''}
  size = txt(${col((t) => r1(t.size))}), fontface = ${col((t) => q(t.face))}, colour = ${col((t) => q(t.colour))}, hjust = ${col((t) => r1(t.hjust))}, vjust = 0.5, angle = ${col((t) => r1(t.angle))}, family = ${col((t) => q(famOf(t.family)))})\n`);
      }
    }
    i = Math.max(j, i + 1);
  }
  out.push(`
# the picture is exactly W x H, with nothing added around it
p <- p + scale_fill_identity() + scale_colour_identity() + scale_alpha_identity() + scale_linewidth_identity() + scale_linetype_identity() +
  scale_x_continuous(limits = c(0, W), expand = c(0, 0)) + scale_y_continuous(limits = c(0, H), expand = c(0, 0)) +
  coord_cartesian(clip = "off") + theme_void() + theme(plot.margin = margin(0, 0, 0, 0), plot.background = element_rect(fill = "white", colour = NA))
p
`);
  let code = out.join('');
  // the same group ids compressed as runs
  if (code.includes('hatch_poly(')) code = code.replace('p <- ggplot()\n', `p <- ggplot()\n${HATCH_POLY}`);
  return { code, W, H };
}

/** group ids as R code, compressed as runs: rep(c(1,2,3), times = c(4,4,28)) */
function rle(ids: number[]): string {
  const v: number[] = [], t: number[] = [];
  for (const x of ids) { if (v.length && v[v.length - 1] === x) t[t.length - 1]++; else { v.push(x); t.push(1); } }
  return `rep(c(${v.join(',')}), times = c(${t.join(',')}))`;
}

const HATCH_POLY = `# hatching inside a bar (Tessera's fill patterns)
hatch_poly <- function(px, py, kind, ink = "#333333") {
  x0 <- min(px); x1 <- max(px); y0 <- min(py); y1 <- max(py); s <- list(); g <- 6
  if (kind %in% c("diagonal", "cross")) for (cc in seq(floor((x0 + y0) / g) * g, x1 + y1, by = g)) { a <- max(x0, cc - y1); b <- min(x1, cc - y0); if (a < b) s[[length(s) + 1]] <- c(a, cc - a, b, cc - b) }
  if (kind %in% c("diagonal-back", "cross")) for (cc in seq(floor((y0 - x1) / g) * g, y1 - x0, by = g)) { a <- max(x0, y0 - cc); b <- min(x1, y1 - cc); if (a < b) s[[length(s) + 1]] <- c(a, a + cc, b, b + cc) }
  if (kind == "horizontal") for (y in seq(ceiling(y0 / g) * g + 3, y1, by = g)) s[[length(s) + 1]] <- c(x0, y, x1, y)
  if (kind == "vertical") for (x in seq(ceiling(x0 / g) * g + 3, x1, by = g)) s[[length(s) + 1]] <- c(x, y0, x, y1)
  if (kind == "dots") { d <- expand.grid(x = seq(ceiling(x0 / g) * g + 3, x1, by = g), y = seq(ceiling(y0 / g) * g + 3, y1, by = g)); return(annotate("point", x = d$x, y = up(d$y), shape = 16, stroke = 0, size = 2.2 * gscale / ggplot2::.pt, colour = ink)) }
  if (!length(s)) return(NULL)
  m <- do.call(rbind, s)
  annotate("segment", x = m[, 1], y = up(m[, 2]), xend = m[, 3], yend = up(m[, 4]), colour = ink, linewidth = lin(1.1))
}
`;
