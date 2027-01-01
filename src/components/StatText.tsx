// Statistics set the way journals print them: italic test statistics (F, t, P, r, d…), aligned digits, and
// significant P values picked out. Also the P value badge that leads each result card.
import type { ReactNode } from 'react';
import { starCount } from '../model/starScale';

const STAT = /(\bR²|\bR squared\b|η²|ω²|χ²|\bK2\b|\b[FtPUWHzrdq])(?=\s?[(=<>≤≥]|\s?\(|[ ]?=)/g;
const PVAL = /\bP\s*([=<>≤])\s*([\d.]+)/g;

/** parse every "P = 0.0123" / "P < 0.0001" in a text */
export function pValues(text: string): { p: number; lt: boolean }[] {
  const out: { p: number; lt: boolean }[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(PVAL.source, 'g');
  while ((m = re.exec(text))) { const v = parseFloat(m[2]); if (Number.isFinite(v)) out.push({ p: v, lt: m[1] === '<' }); }
  return out;
}

/** one line of results with italic statistics and the significant P values emphasised */
export function StatText({ text, warn }: { text: string; warn?: boolean }) {
  const parts: ReactNode[] = [];
  // split at P values first, so they can be styled as a unit
  let last = 0, k = 0;
  const re = new RegExp(PVAL.source, 'g');
  let m: RegExpExecArray | null;
  const italics = (s: string) => {
    const out: ReactNode[] = []; let i = 0; let mm: RegExpExecArray | null;
    const r2 = new RegExp(STAT.source, 'g');
    while ((mm = r2.exec(s))) { if (mm.index > i) out.push(s.slice(i, mm.index)); out.push(<i key={`i${k++}`} className="st-sym">{mm[1]}</i>); i = mm.index + mm[1].length; }
    if (i < s.length) out.push(s.slice(i));
    return out;
  };
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(...italics(text.slice(last, m.index)));
    const v = parseFloat(m[2]);
    const sig = Number.isFinite(v) && (m[1] === '<' ? v <= 0.05 : starCount(v) > 0);
    parts.push(<span key={`p${k++}`} className={`st-p${sig ? (warn ? ' warn' : ' sig') : ''}`}><i className="st-sym">P</i> {m[1]} {m[2]}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(...italics(text.slice(last)));
  return <>{parts}</>;
}

/** "Day 3: mean 0.115, above 0 (…)" → label and value, for a two-column list */
export function splitLine(line: string, testLabel?: string): { label: string | null; value: string } {
  const m = line.match(/^([^:()]{1,48}):\s+(.+)$/);
  if (!m) return { label: null, value: line };
  const label = m[1].trim();
  // the test's own name is already in the card header
  if (testLabel && label.toLowerCase() === testLabel.toLowerCase()) return { label: null, value: m[2] };
  if (/anova|test$|test \(|regression|correlation|model/i.test(label) && label.length > 24) return { label: null, value: m[2] };
  return { label, value: m[2] };
}

/** the badge on the right of a result card: the P value (or how many tests were significant) */
export function PBadge({ lines, special, symbol = '*', failed }: { lines: string[]; special?: string; symbol?: string; failed?: number }) {
  let ps = pValues(lines.join('\n'));
  if (!ps.length) return null;
  // an overall test (ANOVA, t test…) leads with its own P on the first line: that one is the answer, the rest are
  // its follow-up comparisons
  const first = lines[0] ?? '';
  if (special !== 'normality' && special !== 'one_sample' && pValues(first).length === 1 && splitLine(first).label === null) ps = pValues(first);
  if (special !== 'normality' && special !== 'one_sample' && pValues(first).length === 1 && /anova|test|regression|statistic/i.test(first.split(':')[0])) ps = pValues(first);
  const isSig = (x: { p: number; lt: boolean }) => (x.lt ? x.p <= 0.05 : starCount(x.p) > 0);
  const sym = symbol === 'p' ? '*' : symbol;
  if (ps.length === 1 && special !== 'normality') {
    const x = ps[0]; const s = isSig(x);
    const stars = s ? sym.repeat(Math.max(1, x.lt ? 4 : starCount(x.p))) : 'ns';
    return (
      <div className={`p-badge${s ? ' sig' : ''}`} title={s ? 'Statistically significant' : 'Not significant'}>
        <span className="pb-val"><i>P</i> {x.lt ? '<' : '='} {x.p < 0.0001 && !x.lt ? '<0.0001' : x.p}</span>
        <span className="pb-stars" key={stars}>{s ? [...stars].map((c, i) => <span key={i} style={{ animationDelay: `${120 + i * 70}ms` }}>{c}</span>) : stars}</span>
      </div>
    );
  }
  const k = failed ?? ps.filter(isSig).length;
  const what = special === 'normality' ? 'not normal' : special === 'one_sample' ? 'differ' : 'significant';
  return (
    <div className={`p-badge many${k && special !== 'normality' ? ' sig' : ''}${k && special === 'normality' ? ' warn' : ''}`} title={`${k} of ${ps.length} tests have P below the significance threshold`}>
      <span className="pb-val">{k} of {ps.length}</span>
      <span className="pb-stars">{what}</span>
    </div>
  );
}
