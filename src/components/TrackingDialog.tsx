// Object exploration from tracking files: choose files, the 0/1 column per object, fps, window, bins and groups.
import { useMemo, useRef, useState } from 'react';
import Tip from './Tip';
import * as XLSX from 'xlsx';
import { uid } from '../model/defaults';
import {
  analyseAnimal, animalName, booleanColumns, defaultSettings, matchObject, modeOf, parseTrackText, readAnimal, sameAnimal, type ParsedTrack, type TrackAnimal, type TrackingSet, type TrackSettings
} from '../model/tracking';

interface Meta { file: string; p: ParsedTrack; animal: number; group: number; novel: number; keep: boolean }
const guessCol = (h: string[], re: RegExp) => h.findIndex((x) => re.test(x));

/** Applies a metadata table to the animals: group, novel object and any other columns. Returns how many animals matched. */
function applyMeta(as: TrackAnimal[], m: Meta, st: TrackSettings): { animals: TrackAnimal[]; matched: number; unmatched: string[] } {
  let matched = 0; const unmatched: string[] = [];
  const animals = as.map((a) => {
    const row = m.p.rows.find((r) => sameAnimal(r[m.animal] ?? '', a));
    if (!row) { unmatched.push(a.name); return a; }
    matched++;
    const meta: Record<string, string> = {};
    if (m.keep) m.p.header.forEach((h, j) => { if (j !== m.animal && j !== m.group && j !== m.novel && h && (row[j] ?? '').trim()) meta[h] = row[j].trim(); });
    return { ...a, group: m.group >= 0 && (row[m.group] ?? '').trim() ? row[m.group].trim() : a.group, novel: m.novel >= 0 ? matchObject(row[m.novel], st) : a.novel, meta: m.keep ? meta : a.meta };
  });
  return { animals, matched, unmatched };
}

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const f2 = (x: number | null) => (x === null || !Number.isFinite(x) ? '—' : x.toFixed(2));

async function readFile(f: File): Promise<ParsedTrack> {
  if (/\.(xlsx|xls|ods)$/i.test(f.name)) {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, blankrows: false }) as unknown[][];
    return { header: (rows[0] ?? []).map((x) => String(x ?? '').trim()), rows: rows.slice(1).map((r) => r.map((x) => (x === null || x === undefined ? '' : String(x)))) };
  }
  return parseTrackText(await f.text());
}

export default function TrackingDialog({ existing, onCreate, onClose }: { existing?: TrackingSet; onCreate: (set: TrackingSet) => void; onClose: () => void }) {
  const [name, setName] = useState(existing?.name ?? '');
  const [parsed, setParsed] = useState<{ file: string; p: ParsedTrack }[]>([]);
  const [animals, setAnimals] = useState<TrackAnimal[]>(existing?.animals ?? []);
  const [cands, setCands] = useState<string[]>(existing ? existing.settings.columns.map((c) => c.column) : []);
  const [header, setHeader] = useState<string[]>([]);
  const [st, setSt] = useState<TrackSettings | null>(existing?.settings ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pasteGroups, setPasteGroups] = useState(false);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaMsg, setMetaMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const metaRef = useRef<HTMLInputElement>(null);
  const useMeta = (m: Meta, as: TrackAnimal[], s0: TrackSettings | null) => {
    setMeta(m);
    if (!as.length || !s0) { setMetaMsg(`Metadata loaded (${m.p.rows.length} rows); it will be applied when the tracking files are chosen.`); return as; }
    const r = applyMeta(as, m, s0);
    setAnimals(r.animals);
    if (m.novel >= 0 && s0) setSt({ ...s0, novelMode: 'perAnimal' });
    setMetaMsg(`Matched ${r.matched} of ${as.length} animals from ${m.file}${r.unmatched.length ? ` — not found: ${r.unmatched.join(', ')}` : ''}.`);
    return r.animals;
  };
  const loadMeta = async (f: File) => {
    try {
      const p = await readFile(f);
      const h = p.header;
      const m: Meta = { file: f.name, p, keep: true,
        animal: Math.max(0, guessCol(h, /^(rat|mouse|animal|subject|id|animal[ _]?id|rat[ _]?id|mouse[ _]?id)$/i) >= 0 ? guessCol(h, /^(rat|mouse|animal|subject|id|animal[ _]?id|rat[ _]?id|mouse[ _]?id)$/i) : guessCol(h, /rat|mouse|animal|subject|id/i)),
        group: guessCol(h, /group|condition|treat|housing|cage|cohort|genotype/i),
        novel: guessCol(h, /novel|moved|displac|new[ _]?object/i) };
      useMeta(m, animals, st);
    } catch (e) { setErr(`${f.name}: ${(e as Error).message}`); }
  };
  const set = (p: Partial<TrackSettings>) => setSt((s) => (s ? { ...s, ...p } : s));

  const load = async (files: FileList) => {
    setErr(null);
    const list = [...files].sort((a, b) => natural(animalName(a.name), animalName(b.name)) || natural(a.name, b.name));
    const out: { file: string; p: ParsedTrack }[] = [];
    for (let i = 0; i < list.length; i++) {
      setBusy(`Reading ${list[i].name} (${i + 1} of ${list.length})…`);
      try { out.push({ file: list[i].name, p: await readFile(list[i]) }); } catch (e) { setErr(`${list[i].name}: ${(e as Error).message}`); }
      await new Promise((r) => setTimeout(r, 0));
    }
    setBusy(null);
    if (!out.length) return;
    const b = booleanColumns(out[0].p);
    if (!b.length) { setErr('No 0/1 (or TRUE/FALSE) columns were found. The files need a column that says, for every frame, whether the animal is exploring.'); return; }
    const zone = b.filter((c) => /in[ _]?zone|explor|interact|sniff/i.test(c));
    const chosen = zone.length ? zone : b.slice(0, 2);
    const s0 = st ?? defaultSettings(chosen);
    const s1 = { ...s0, columns: chosen.map((c) => s0.columns.find((x) => x.column === c) ?? defaultSettings([c]).columns[0]), novel: chosen.includes(s0.novel) ? s0.novel : chosen[chosen.length - 1] };
    s1.columns = s1.columns.map((c, i) => ({ ...c, name: /^Object \d+$/.test(c.name) || !c.name ? defaultSettings(chosen).columns[i].name : c.name }));
    setParsed(out); setHeader(out[0].p.header); setCands(b); setSt(s1);
    const fresh = out.map((o) => { const a = readAnimal(o.file, o.p, chosen); const prev = animals.find((x) => x.name === a.name); return prev ? { ...a, group: prev.group, novel: prev.novel, meta: prev.meta } : a; });
    setAnimals(fresh);
    if (meta) useMeta(meta, fresh, s1);
  };

  // re-read the chosen columns when the selection changes (only possible while the files are loaded)
  const setColumns = (cols: string[]) => {
    if (!st) return;
    const columns = cols.map((c, i) => st.columns.find((x) => x.column === c) ?? { column: c, name: defaultSettings(cols).columns[i]?.name ?? c });
    setSt({ ...st, columns, novel: cols.includes(st.novel) ? st.novel : cols[cols.length - 1] ?? '' });
    if (parsed.length) setAnimals((as) => as.map((a, i) => ({ ...readAnimal(parsed[i].file, parsed[i].p, cols), id: a.id, name: a.name, group: a.group, novel: a.novel && cols.includes(a.novel) ? a.novel : null, meta: a.meta })));
  };

  const results = useMemo(() => (st && st.columns.length ? animals.map((a) => analyseAnimal(a, st)) : []), [animals, st]);
  const groups = useMemo(() => { const g = animals.map((a) => a.group || 'Group 1'); return g.filter((x, i) => g.indexOf(x) === i); }, [animals]);
  const durations = animals.map((a) => (st ? a.frames / st.fps : 0));
  const canReadColumns = parsed.length > 0;

  const create = () => {
    if (!st || !animals.length || !st.columns.length) return;
    onCreate({ id: existing?.id ?? uid(), name: name.trim(), animals, settings: { ...st, groupOrder: groups } });
    onClose();
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide-modal tool-modal tracking" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>{existing ? 'Object exploration — settings' : 'Object exploration from tracking files'}</h3><button className="x" onClick={onClose}>×</button></div>
        {!animals.length && (
          <div className="trk-start">
            <p>Choose one file per animal (CSV, TSV or Excel), for example DeepLabCut / SimBA output. Each file needs a column per object that is 1 (or TRUE) in frames where the animal explores it.</p>
            <div className="row-btns"><button className="primary" onClick={() => fileRef.current?.click()}>Choose tracking files…</button>
              <button onClick={() => metaRef.current?.click()}>Add a metadata file…</button></div>
            {metaMsg && <p className="muted small">{metaMsg}</p>}
          </div>
        )}
        <input ref={metaRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) loadMeta(f); e.target.value = ''; }} />
        <input ref={fileRef} type="file" multiple accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" hidden onChange={(e) => { if (e.target.files?.length) load(e.target.files); e.target.value = ''; }} />
        {busy && <p className="muted">{busy}</p>}
        {err && <p className="error">{err}</p>}

        {st && animals.length > 0 && (
          <div className="trk-grid">
            <section>
              <h4>Exploration columns</h4>
              {canReadColumns ? (
                <div className="trk-cols">
                  {cands.map((c) => {
                    const on = st.columns.some((x) => x.column === c);
                    const col = st.columns.find((x) => x.column === c);
                    return (
                      <div key={c} className={`trk-col${on ? ' on' : ''}`}>
                        <label className="check"><input type="checkbox" checked={on} onChange={() => setColumns(on ? st.columns.filter((x) => x.column !== c).map((x) => x.column) : [...st.columns.map((x) => x.column), c])} /> <code>{c}</code></label>
                        {on && <>
                          <input className="objname" value={col!.name} onChange={(e) => set({ columns: st.columns.map((x) => (x.column === c ? { ...x, name: e.target.value } : x)) })} title="Name on graphs" />
                          {modeOf(st) === 'same' && <label className="radio" title="The novel or displaced object, for the discrimination index"><input type="radio" checked={st.novel === c} onChange={() => set({ novel: c })} /> novel / moved</label>}
                        </>}
                      </div>
                    );
                  })}
                  <Tip line="0/1 columns only">Only 0/1 or TRUE/FALSE columns are listed ({header.length} columns in the files). 1 means exploring in that frame.</Tip>
                </div>
              ) : (
                <p className="muted small">{st.columns.map((c) => `${c.name} (${c.column})`).join(', ')}. To use other columns, <button className="link" onClick={() => fileRef.current?.click()}>choose the files again</button>.</p>
              )}
              <h4>Novel / moved object</h4>
              <div className="seg trk-mode">
                {([['unknown', 'Not known yet'], ['same', 'Same for every animal'], ['perAnimal', 'Differs per animal']] as const).map(([k, l]) => (
                  <button key={k} className={modeOf(st) === k ? 'on' : ''} onClick={() => set({ novelMode: k })}>{l}</button>
                ))}
              </div>
              <p className="muted small">
                {modeOf(st) === 'unknown' && 'Objects are kept by name (no novel/familiar), and no discrimination index is made. Change this when you know which object was novel for each animal.'}
                {modeOf(st) === 'same' && <>Choose the novel object above. Discrimination index = (novel − other) ÷ (novel + other), −1 to 1; above 0 means more exploration of the novel object.</>}
                {modeOf(st) === 'perAnimal' && <>Set the novel object for each animal in the table (or from a metadata column). Graphs then show <b>Novel</b> vs <b>Familiar</b>, and each animal’s DI uses its own novel object. Animals left as “unknown” are left out of novel/familiar graphs and the DI.</>}
              </p>

              <h4>Timing</h4>
              <div className="tool-form">
                <label>Frames per second<input type="number" min={1} step={0.01} value={st.fps} onChange={(e) => set({ fps: Number(e.target.value) || 30 })} /></label>
                <label>Analyse from (s)<input type="number" min={0} value={st.from ?? ''} placeholder="start" onChange={(e) => set({ from: e.target.value === '' ? null : Number(e.target.value) })} /></label>
                <label>…to (s)<input type="number" min={0} value={st.to ?? ''} placeholder="end of file" onChange={(e) => set({ to: e.target.value === '' ? null : Number(e.target.value) })} /></label>
                <label>Ignore bouts shorter than (s)<input type="number" min={0} step={0.05} value={st.minBout} onChange={(e) => set({ minBout: Number(e.target.value) || 0 })} /></label>
                <label>Time bins
                  <span className="inline2"><input type="number" min={0.01} step="any" value={st.bin} onChange={(e) => set({ bin: Number(e.target.value) || 1 })} />
                    <select value={st.binUnit} onChange={(e) => set({ binUnit: e.target.value as 'min' })}><option value="frames">frames</option><option value="s">seconds</option><option value="min">minutes</option></select></span>
                </label>
                <label>Time course<select value={st.cumulative ? 'cum' : 'bin'} onChange={(e) => set({ cumulative: e.target.value === 'cum' })}><option value="bin">exploration in each bin</option><option value="cum">cumulative exploration</option></select></label>
              </div>
              <p className="muted small">Files are {durations.length ? `${f2(Math.min(...durations))}–${f2(Math.max(...durations))}` : '—'} s long at {st.fps} fps.</p>

              <h4>Make these</h4>
              <div className="trk-outs">
                {([['perObject', modeOf(st) === 'perAnimal' ? 'Exploration of novel vs familiar' : 'Exploration per object'], ['total', 'Total exploration'], ['di', 'Discrimination index (# vs 0, * between groups)'], ['overTime', 'Each object over time'], ['totalOverTime', 'All objects over time'], ['diOverTime', 'Discrimination index over time'], ['perAnimal', 'Table per animal (for mixed models, export)']] as const).map(([k, l]) => (
                  <label key={k} className={`check${modeOf(st) === 'unknown' && (k === 'di' || k === 'diOverTime') ? ' muted' : ''}`} title={modeOf(st) === 'unknown' && (k === 'di' || k === 'diOverTime') ? 'Needs the novel object' : undefined}><input type="checkbox" disabled={modeOf(st) === 'unknown' && (k === 'di' || k === 'diOverTime')} checked={st.outputs[k]} onChange={(e) => set({ outputs: { ...st.outputs, [k]: e.target.checked } })} /> {l}</label>
                ))}
              </div>
              <label className="inline">Name<input value={name} placeholder="e.g. Day 1 OS" onChange={(e) => setName(e.target.value)} /></label>
            </section>

            <section>
              <h4>Animals and groups <span className="muted small">({animals.length} animals, {groups.length} group{groups.length === 1 ? '' : 's'})</span></h4>
              <div className="row-btns">
                <button onClick={() => metaRef.current?.click()}>{meta ? 'Other metadata file…' : 'Metadata file…'}</button>
                <button onClick={() => setPasteGroups((v) => !v)}>Paste groups…</button>
                <button onClick={() => setAnimals((as) => as.map((a) => ({ ...a, group: 'Group 1' })))}>One group</button>
                <button onClick={() => setAnimals((as) => as.map((a, i) => ({ ...a, group: i % 2 ? 'Group B' : 'Group A' })))}>Alternate A/B</button>
              </div>
              {meta && (
                <div className="trk-meta">
                  <span className="muted small">{meta.file}:</span>
                  {([['animal', 'Animal'], ['group', 'Group'], ['novel', 'Novel object']] as const).map(([k, l]) => (
                    <label key={k}>{l}
                      <select value={meta[k]} onChange={(e) => useMeta({ ...meta, [k]: Number(e.target.value) }, animals, st)}>
                        {k !== 'animal' && <option value={-1}>— none —</option>}
                        {meta.p.header.map((h, j) => <option key={j} value={j}>{h || `column ${j + 1}`}</option>)}
                      </select>
                    </label>
                  ))}
                  <label className="check"><input type="checkbox" checked={meta.keep} onChange={(e) => useMeta({ ...meta, keep: e.target.checked }, animals, st)} /> keep other columns</label>
                </div>
              )}
              {metaMsg && <p className="muted small">{metaMsg}</p>}
              {pasteGroups && (
                <textarea className="trk-paste" placeholder={'One group per line, in the order of the animals below.\nOr "Rat1 Control" / "Rat1,Control" to match by name.'}
                  onBlur={(e) => {
                    const lines = e.target.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                    if (!lines.length) return;
                    const byName = new Map<string, string>();
                    lines.forEach((l) => { const m = l.split(/[\t,;]|\s+/); if (m.length > 1) byName.set(m[0].toLowerCase(), m.slice(1).join(' ')); });
                    setAnimals((as) => as.map((a, i) => ({ ...a, group: byName.get(a.name.toLowerCase()) ?? (byName.size ? a.group : lines[i] ?? a.group) })));
                    setPasteGroups(false);
                  }} />
              )}
              <datalist id="trk-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
              <div className="trk-table">
                <table className="results compact">
                  <thead><tr><th>Animal</th><th>Group</th>{modeOf(st) === 'perAnimal' && <th>Novel</th>}{st.columns.map((c) => <th key={c.column}>{c.name} (s)</th>)}<th>Total (s)</th><th>{modeOf(st) === 'unknown' ? '' : 'DI'}</th></tr></thead>
                  <tbody>{animals.map((a, i) => {
                    const r = results[i];
                    return (
                      <tr key={a.id}>
                        <td><input className="cellin" value={a.name} onChange={(e) => setAnimals((as) => as.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)))} title={a.file} /></td>
                        <td><input className="cellin" list="trk-groups" value={a.group} onChange={(e) => setAnimals((as) => as.map((x) => (x.id === a.id ? { ...x, group: e.target.value } : x)))} /></td>
                        {modeOf(st) === 'perAnimal' && <td><select className="cellin" value={a.novel ?? ''} onChange={(e) => setAnimals((as) => as.map((x) => (x.id === a.id ? { ...x, novel: e.target.value || null } : x)))}>
                          <option value="">unknown</option>{st.columns.map((c) => <option key={c.column} value={c.column}>{c.name}</option>)}</select></td>}
                        {st.columns.map((c) => <td key={c.column}>{f2(r?.perObject[c.name] ?? null)}</td>)}
                        <td>{f2(r?.total ?? null)}</td><td className={r?.di !== null && r?.di !== undefined && r.di > 0 ? 'sig' : ''}>{modeOf(st) === 'unknown' ? '' : f2(r?.di ?? null)}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
              {groups.length > 1 && (
                <div className="trk-order"><span className="muted small">Group order on graphs:</span>
                  {groups.map((g, i) => <span key={g} className="chip">{g}{i > 0 && <button className="link" title="Move left" onClick={() => {
                    const o = [...groups]; [o[i - 1], o[i]] = [o[i], o[i - 1]];
                    setAnimals((as) => [...as].sort((x, y) => o.indexOf(x.group) - o.indexOf(y.group)));
                  }}>◀</button>}</span>)}
                </div>
              )}
            </section>
          </div>
        )}
        <div className="tool-actions">
          {animals.length > 0 && !existing && <button onClick={() => fileRef.current?.click()}>Choose other files…</button>}
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!st || !animals.length || !st.columns.length} onClick={create}>{existing ? 'Update experiments' : 'Make experiments'}</button>
        </div>
      </div>
    </div>
  );
}
