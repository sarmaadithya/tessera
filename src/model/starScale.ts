// What the significance symbols mean: one setting for the whole project, so graphs and result tables agree.
// Default (the common convention): * P ≤ 0.05, ** P ≤ 0.01, *** P ≤ 0.001, **** P ≤ 0.0001.

export interface StarScale {
  /** P cut-offs for 1, 2, 3 and 4 symbols (from large to small) */
  cuts: number[];
  /** P ≤ cut-off (true, the common convention) or P < cut-off */
  inclusive: boolean;
  /** multiple comparisons: symbols from the multiplicity-adjusted P (recommended) or the unadjusted P */
  basis: 'adjusted' | 'unadjusted';
}

export const DEFAULT_STAR_SCALE: StarScale = { cuts: [0.05, 0.01, 0.001, 0.0001], inclusive: true, basis: 'adjusted' };

let scale: StarScale = DEFAULT_STAR_SCALE;
const listeners = new Set<(s: StarScale) => void>();

export const getStarScale = () => scale;
export function setStarScale(next: StarScale | undefined | null, notify = true) {
  const s = next && Array.isArray(next.cuts) && next.cuts.length ? { ...DEFAULT_STAR_SCALE, ...next } : DEFAULT_STAR_SCALE;
  scale = { ...s, cuts: s.cuts.filter((c) => Number.isFinite(c) && c > 0).sort((a, b) => b - a) };
  if (notify) listeners.forEach((f) => f(scale));
}
export function onStarScale(f: (s: StarScale) => void) { listeners.add(f); return () => { listeners.delete(f); }; }

/** number of symbols for a P value (0 = not significant) */
export function starCount(p: number, s: StarScale = scale): number {
  let k = 0;
  s.cuts.forEach((c, i) => { if (s.inclusive ? p <= c : p < c) k = i + 1; });
  return k;
}

/** P value the symbols of a multiple comparison come from */
export const comparisonP = (c: { p?: number | null; p_adj?: number | null }) => (scale.basis === 'unadjusted' ? c.p ?? c.p_adj : c.p_adj ?? c.p) ?? null;

const cutText = (c: number) => (c < 0.001 ? String(c) : String(Number(c.toPrecision(3))));
/** "* P ≤ 0.05, ** P ≤ 0.01, …" for a figure legend; one line per symbol used, with what it marks */
export function starKey(symbols: { symbol: string; what?: string }[] = [{ symbol: '*' }], s: StarScale = scale): string {
  const rel = s.inclusive ? '≤' : '<';
  const seen = new Set<string>();
  const lines = symbols.filter((x) => x.symbol && x.symbol !== 'p' && !seen.has(x.symbol) && seen.add(x.symbol)).map(({ symbol, what }) =>
    `${what ? `${what}: ` : ''}${s.cuts.map((c, i) => `${symbol.repeat(i + 1)} P ${rel} ${cutText(c)}`).join(', ')}`);
  return lines.length ? lines.join('; ') : starKey([{ symbol: '*' }], s);
}
