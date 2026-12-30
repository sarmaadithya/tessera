// Release notes as plain blocks: read from the changelog that ships with the app (What's new) or from the notes of a
// release on GitHub (update window). Only text comes out of either, never markup.
export interface NoteBlock { kind: 'h' | 'p' | 'li'; /** pieces of text; odd ones are bold */ text: string[] }

const plain = (t: string) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`([^`]+)`/g, '$1');
const bold = (t: string) => plain(t.trim()).split('**');

export function fromMarkdown(md: string): NoteBlock[] {
  const out: NoteBlock[] = [];
  let open = false; // the last block goes on with the next line
  for (const line of md.split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.*)$/.exec(line), li = /^\s*[-*]\s+(.*)$/.exec(line), own = /^\*\*([^*]+)\*\*:?\s*$/.exec(line);
    if (!line.trim()) { open = false; continue; }
    if (h || own) { out.push({ kind: 'h', text: [plain((h ?? own)![1]).replace(/\*\*/g, '')] }); open = false; }
    else if (li) { out.push({ kind: 'li', text: bold(li[1]) }); open = true; }
    else if (open) { const b = out[out.length - 1]; const more = bold(line); b.text[b.text.length - 1] += ` ${more[0]}`; b.text.push(...more.slice(1)); }
    else { out.push({ kind: 'p', text: bold(line) }); open = true; }
  }
  return out;
}

export function fromHtml(html: string): NoteBlock[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: NoteBlock[] = [];
  doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li').forEach((n) => {
    if (n.tagName === 'P' && n.closest('li')) return;
    const text: string[] = [''];
    const walk = (m: Node, b: boolean) => m.childNodes.forEach((c) => {
      if (c.nodeType === 3) { const t = (c.textContent ?? '').replace(/\s+/g, ' '); if ((text.length % 2 === 0) !== b) text.push(''); text[text.length - 1] += t; }
      else if (c.nodeType === 1 && !/^(UL|OL|LI|SCRIPT|STYLE)$/.test((c as Element).tagName)) walk(c, b || /^(B|STRONG)$/.test((c as Element).tagName));
    });
    walk(n, false);
    const all = text.join('').trim(); if (!all) return;
    const isHead = n.tagName[0] === 'H' || (n.tagName === 'P' && text.length <= 3 && text[1]?.trim() === all);
    out.push(isHead ? { kind: 'h', text: [all] } : { kind: n.tagName === 'LI' ? 'li' : 'p', text });
  });
  return out;
}

/** Notes of a release, without the part on how to install it. */
export function releaseBlocks(notes: string): NoteBlock[] {
  const all = /<(p|ul|h\d|li)\b/i.test(notes) ? fromHtml(notes) : fromMarkdown(notes);
  const cut = all.findIndex((b) => b.kind === 'h' && /^(updating|update|installing|installation|install|download|downloads)\b/i.test(b.text[0]));
  return cut > 0 ? all.slice(0, cut) : all;
}

export const newerVersion = (a: string, b: string) => { const p = (v: string) => v.replace(/^v/, '').split(/[.-]/).map((n) => Number(n) || 0); const x = p(a), y = p(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };

/** The changelog's sections from newest to oldest. */
export function versions(changelog: string): { version: string; blocks: NoteBlock[] }[] {
  return changelog.split(/^## \[/m).slice(1).map((s) => { const i = s.indexOf(']'); return { version: s.slice(0, i), blocks: fromMarkdown(s.slice(s.indexOf('\n', i) + 1)) }; }).filter((v) => /^\d/.test(v.version));
}
/** What came since a version (only the current one when the previous version isn't known). */
export function since(changelog: string, current: string, last: string | null) {
  return versions(changelog).filter((v) => !newerVersion(v.version, current) && (last ? newerVersion(v.version, last) : v.version === current));
}
