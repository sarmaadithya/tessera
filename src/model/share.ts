// A whole project as one self-contained, read-only HTML page: graphs, figures, plain-language
// results, data tables and notes. The project file is embedded so the recipient can save it and
// open it in Tessera.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Project } from '../types';
import GraphSVG from '../graph/GraphSVG';
import { LayoutSVG } from '../components/LayoutView';
import { allSlots, slotSheet } from './slots';
import { plainSummary } from './plain';
import { tableForR } from '../components/Tools';
import { effectiveData } from './extract';
import { serializeProject } from '../export';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function shareHTML(project: Project, title: string): string {
  const sections = project.sheets.map((s, i) => {
    let graph = '';
    try { graph = renderToStaticMarkup(createElement(GraphSVG, { sheet: s, forExport: true })); } catch { graph = '<p class="muted">This graph could not be drawn.</p>'; }
    const results = allSlots(s).map((slot) => {
      const v = slotSheet(s, slot.id);
      if (!v.result && !v.resultError) return '';
      const p = plainSummary(v.result, v.resultError);
      return `<div class="res ${p.tone}"><b>${esc((v.result as any)?.test_label ?? '')}</b><p>${esc(p.headline)}</p>${p.lines.length ? `<ul>${p.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</div>`;
    }).join('');
    const t = tableForR(effectiveData(s));
    const L = Math.max(0, ...t.columns.map((c) => c.values.length));
    const table = t.columns.length ? `<details><summary>Data (${L} rows)</summary><div class="tbl"><table><thead><tr>${t.columns.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${
      Array.from({ length: L }, (_, r) => `<tr>${t.columns.map((c) => `<td>${esc(c.values[r] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '';
    const notes = s.notes?.trim() ? `<div class="notes"><b>Notes</b><p>${esc(s.notes).replace(/\n/g, '<br>')}</p></div>` : '';
    return `<section id="e${i}"><h2>${esc(s.name)}</h2><div class="row"><div class="graph">${graph}</div><div class="side">${results || '<p class="muted">No analysis.</p>'}</div></div>${notes}${table}</section>`;
  }).join('\n');
  const figs = (project.layouts ?? []).map((l) => {
    let svg = '';
    try { svg = renderToStaticMarkup(createElement(LayoutSVG, { layout: l, sheets: project.sheets, forExport: true })); } catch { svg = ''; }
    return svg ? `<section><h2>${esc(l.name)}</h2><div class="figure">${svg}</div></section>` : '';
  }).join('\n');
  const json = serializeProject(project).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font:14px/1.45 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;margin:0;background:#f5f5f7;color:#1c1c1e}
header{padding:22px 32px;background:#fff;border-bottom:1px solid #e5e5ea;display:flex;align-items:center;gap:16px;position:sticky;top:0;z-index:2}
header h1{font-size:18px;margin:0;flex:1}header span{color:#6e6e73;font-size:12px}
button{font:inherit;border:1px solid #d1d1d6;background:#fff;border-radius:8px;padding:5px 12px;cursor:pointer}
nav{padding:10px 32px;display:flex;flex-wrap:wrap;gap:6px}nav a{font-size:12px;color:#0a7aff;text-decoration:none;background:#fff;border-radius:99px;padding:3px 10px;border:1px solid #e5e5ea}
section{background:#fff;margin:16px 32px;border-radius:14px;padding:18px 22px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
h2{font-size:16px;margin:0 0 12px}.row{display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start}.graph svg{max-width:100%;height:auto}.figure svg{max-width:100%;height:auto;background:#fff}
.side{flex:1;min-width:260px}.res{border-left:3px solid #c7c7cc;padding:4px 0 4px 12px;margin-bottom:12px}.res.sig{border-color:#2b8cff}.res.error{border-color:#c9433a}
.res p{margin:4px 0}.res ul{margin:4px 0;padding-left:18px;color:#3a3a3c;font-size:13px}.notes{margin-top:10px;background:#fffbe8;border-radius:8px;padding:8px 12px}.notes p{margin:4px 0}
details{margin-top:12px}summary{cursor:pointer;color:#0a7aff}.tbl{overflow:auto;max-height:340px}table{border-collapse:collapse;font-size:12px;margin-top:6px}th,td{border:1px solid #e5e5ea;padding:3px 8px;text-align:right}th{background:#f2f2f7;position:sticky;top:0}
.muted{color:#8e8e93}footer{color:#8e8e93;font-size:11px;padding:10px 32px 40px}
</style></head><body>
<header><h1>${esc(title)}</h1><span>Read-only copy made with Tessera on ${new Date().toLocaleDateString()}</span><button onclick="dl()">Download the project file</button></header>
<nav>${project.sheets.map((s, i) => `<a href="#e${i}">${esc(s.name)}</a>`).join('')}</nav>
${figs}
${sections}
<footer>Open the project file in Tessera to edit the data, analyses and graphs.</footer>
<script id="tessera-project" type="application/json">${json}</script>
<script>function dl(){var t=document.getElementById('tessera-project').textContent;var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'application/json'}));a.download=${JSON.stringify((title || 'project') + '.tessera')};a.click();}</script>
</body></html>`;
}
