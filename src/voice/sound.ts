// Words that sound alike. The speech model writes ordinary English ("one way and over"), so names from statistics are
// recognised by their sound: a word becomes a short string of sounds, and two strings are compared with small costs for
// sounds that are easily mixed up (p and b, m and n, one vowel and another).
const LETTER: Record<string, string> = { a: 'ay', b: 'bee', c: 'see', d: 'dee', e: 'ee', f: 'ef', g: 'jee', h: 'aych', i: 'eye', j: 'jay', k: 'kay', l: 'el', m: 'em', n: 'en', o: 'oh', p: 'pee', q: 'kew', r: 'ar', s: 'es', t: 'tee', u: 'yoo', v: 'vee', w: 'dubbelyoo', x: 'eks', y: 'wy', z: 'zed' };

export function sounds(words: string): string {
  return words.split(/[\s.-]+/).map((raw) => {
    let w = raw.replace(/[^A-Za-z0-9']/g, ''); if (!w) return '';
    if (/^[A-Z]{2,4}$/.test(w)) w = [...w.toLowerCase()].map((c) => LETTER[c]).join('');
    else if (/^[a-z]$/i.test(w) && !/^[ai]$/i.test(w)) w = LETTER[w.toLowerCase()];
    w = w.toLowerCase().replace(/'/g, '');
    w = w.replace(/^wh/, 'w').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/ph/g, 'f').replace(/tch/g, 'C').replace(/ch/g, 'C').replace(/sh/g, 'S').replace(/th/g, 'T').replace(/ck/g, 'k').replace(/qu/g, 'kw').replace(/x/g, 'ks')
      .replace(/dge?/g, (m) => (m.includes('g') ? 'j' : 'd')).replace(/gh/g, '').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k').replace(/([aeiou])[wy]/g, '$1').replace(/y/g, 'i').replace(/([a-zCST])\1+/g, '$1');
    if (w.length > 3) w = w.replace(/e$/, '').replace(/es$/, 's');
    return w.replace(/[aeiou]+/g, (v) => v[0]).replace(/h/g, '');
  }).join('');
}
const V = 'aeiou';
const NEAR = ['pb', 'td', 'kg', 'fv', 'sz', 'mn', 'sS', 'SC', 'jC', 'tT', 'dT', 'fT', 'sT', 'rl', 'wr', 'vb', 'zS', 'tC'];
const near = new Set(NEAR.flatMap((p) => [p, p[1] + p[0]]));
const swap = (a: string, b: string) => (a === b ? 0 : V.includes(a) && V.includes(b) ? 0.3 : near.has(a + b) ? 0.4 : 1);
const drop = (c: string) => (V.includes(c) ? 0.4 : c === 't' || c === 'd' || c === 'r' || c === 's' || c === 'n' ? 0.6 : 0.9);

/** How different two strings sound: 0 is the same, 1 is nothing alike. */
export function apart(a: string, b: string): number {
  if (a === b) return 0; if (!a || !b) return 1;
  let p = [0]; for (const c of b) p.push(p[p.length - 1] + drop(c));
  for (const x of a) { const q = [p[0] + drop(x)]; for (let j = 1; j <= b.length; j++) q.push(Math.min(p[j - 1] + swap(x, b[j - 1]), p[j] + drop(x), q[j - 1] + drop(b[j - 1]))); p = q; }
  return Math.min(1, p[b.length] / Math.max(a.length, b.length));
}
