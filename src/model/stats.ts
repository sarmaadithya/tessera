import { starCount } from './starScale';
// Descriptive statistics used to draw graphs instantly (tests are run in R).

export interface Summary {
  n: number;
  mean: number;
  sd: number;
  sem: number;
  ci: number; // half-width of 95% CI
  median: number;
  q1: number;
  q3: number;
  min: number;
  max: number;
}

export function clean(v: (number | null | undefined)[]): number[] {
  return v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
}

/** Percentile with R's type 6 definition. */
export function quantile6(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const h = (n + 1) * p;
  if (h <= 1) return sorted[0];
  if (h >= n) return sorted[n - 1];
  const lo = Math.floor(h);
  return sorted[lo - 1] + (h - lo) * (sorted[lo] - sorted[lo - 1]);
}

export function summarize(values: (number | null)[]): Summary {
  const v = clean(values);
  const n = v.length;
  const s = [...v].sort((a, b) => a - b);
  const mean = n ? v.reduce((a, b) => a + b, 0) / n : NaN;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : NaN;
  const sem = n > 1 ? sd / Math.sqrt(n) : NaN;
  const ci = n > 1 ? qt(0.975, n - 1) * sem : NaN;
  return {
    n, mean, sd, sem, ci,
    median: quantile6(s, 0.5), q1: quantile6(s, 0.25), q3: quantile6(s, 0.75),
    min: n ? s[0] : NaN, max: n ? s[n - 1] : NaN
  };
}

/** Summary for pre-averaged data: a mean with an SD or SEM and (optionally) N. */
export function summaryFromMean(mean: number | null, err: number | null, kind: 'sd' | 'sem', n: number | null): Summary {
  const N = n && n > 0 ? n : NaN;
  const m = mean ?? NaN;
  const e = err ?? NaN;
  const sd = kind === 'sd' ? e : e * Math.sqrt(N);
  const sem = kind === 'sem' ? e : e / Math.sqrt(N);
  const ci = Number.isFinite(N) && N > 1 ? qt(0.975, N - 1) * sem : NaN;
  const ok = Number.isFinite(m);
  return { n: ok ? (Number.isFinite(N) ? N : 1) : 0, mean: m, sd, sem, ci, median: m, q1: m, q3: m, min: ok && Number.isFinite(sd) ? m - sd : m, max: ok && Number.isFinite(sd) ? m + sd : m };
}

// ---- Student t quantile via the regularised incomplete beta function

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const cj of c) ser += cj / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200, EPS = 3e-14, FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function ibeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function pt(t: number, df: number): number {
  const x = df / (df + t * t);
  const tail = 0.5 * ibeta(x, df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
}

export function qt(p: number, df: number): number {
  let lo = -1e3, hi = 1e3;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (pt(mid, df) < p) lo = mid; else hi = mid;
    if (hi - lo < 1e-12) break;
  }
  return (lo + hi) / 2;
}

/** Gaussian kernel density, Silverman bandwidth. */
export function kde(values: number[], points = 64): { y: number; d: number }[] {
  const n = values.length;
  if (n < 2) return [];
  const s = [...values].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const iqr = quantile6(s, 0.75) - quantile6(s, 0.25);
  const spread = Math.min(sd, iqr / 1.34) || sd || 1;
  const bw = 0.9 * spread * Math.pow(n, -0.2);
  const lo = s[0], hi = s[n - 1];
  const out: { y: number; d: number }[] = [];
  for (let i = 0; i < points; i++) {
    const y = lo + ((hi - lo) * i) / (points - 1);
    let d = 0;
    for (const v of s) d += Math.exp(-0.5 * ((y - v) / bw) ** 2);
    out.push({ y, d: d / (n * bw * Math.sqrt(2 * Math.PI)) });
  }
  return out;
}

export function errorExtent(s: Summary, kind: string): [number, number] | null {
  switch (kind) {
    case 'sd': return Number.isFinite(s.sd) ? [s.mean - s.sd, s.mean + s.sd] : null;
    case 'sem': return Number.isFinite(s.sem) ? [s.mean - s.sem, s.mean + s.sem] : null;
    case 'ci95': return Number.isFinite(s.ci) ? [s.mean - s.ci, s.mean + s.ci] : null;
    case 'range': return s.n ? [s.min, s.max] : null;
    default: return null;
  }
}

export function formatP(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  if (p < 0.0001) return '<0.0001';
  return p.toFixed(4);
}

export function stars(p: number | null | undefined, symbol = '*'): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '';
  // what each number of symbols means is set for the project (model/starScale.ts)
  const k = starCount(p);
  return k ? symbol.repeat(k) : 'ns';
}

export function fmt(x: number | null | undefined, digits = 4): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  if (x !== 0 && (Math.abs(x) >= 1e6 || Math.abs(x) < 1e-3)) return x.toExponential(3);
  return Number(x.toPrecision(digits)).toString();
}
