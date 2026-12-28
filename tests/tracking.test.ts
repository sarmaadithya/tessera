import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { analyseAnimal, booleanColumns, buildSheets, defaultSettings, parseTrackText, readAnimal, animalName, fromRLE, toRLE, rebuildInto, sameAnimal, matchObject } from '../src/model/tracking';

// optional real tracking exports to check against: TESSERA_TRACKING_SAMPLES=/path/to/folder
const dir = process.env.TESSERA_TRACKING_SAMPLES ?? '';
const files = dir && existsSync(dir) ? readdirSync(dir).filter((f) => /OS_displacement_Rat\d+_cropped\.csv$/.test(f)) : [];

describe('tracking', () => {
  it('run-length codes round-trip', () => {
    const bits = [false, true, true, false, false, true];
    expect([...fromRLE(toRLE(bits), 6)]).toEqual(bits.map(Number));
    expect([...fromRLE(toRLE([true, true]), 2)]).toEqual([1, 1]);
  });
  it('names animals from file names', () => {
    expect(animalName('f62e0cfa-Day1_OS_displacement_Rat9_cropped.csv')).toBe('Rat9');
    expect(animalName('mouse_12.csv')).toBe('Mouse12');
  });
  it.skipIf(!files.length)('reads the uploaded files and matches a direct count', () => {
    const f = files.find((x) => x.includes('Rat1_'))!;
    const text = readFileSync(`${dir}/${f}`, 'utf8');
    const p = parseTrackText(text);
    const cols = booleanColumns(p);
    expect(cols.slice(0, 2)).toEqual(['Object_1 Animal_1 nose in zone', 'Object_2 Animal_1 nose in zone']);
    const s = { ...defaultSettings(cols.slice(0, 2)), novelMode: 'same' as const };
    const a = readAnimal(f, p, cols.slice(0, 2));
    const r = analyseAnimal(a, s);
    const j1 = p.header.indexOf(cols[0]), j2 = p.header.indexOf(cols[1]);
    const n1 = p.rows.filter((row) => row[j1].trim() === '1').length, n2 = p.rows.filter((row) => row[j2].trim() === '1').length;
    expect(r.perObject['Object 1']).toBeCloseTo(n1 / 30, 6);
    expect(r.perObject['Object 2']).toBeCloseTo(n2 / 30, 6);
    expect(r.di).toBeCloseTo((n2 - n1) / (n1 + n2), 6);
    const binSum = r.bins.reduce((x, b) => x + b.total, 0);
    expect(binSum).toBeLessThanOrEqual(r.total + 1e-9);
    expect(r.bins.length).toBe(Math.floor(p.rows.length / 1800));
    console.log(`Rat1: ${p.rows.length} frames, O1 ${r.perObject['Object 1'].toFixed(2)} s, O2 ${r.perObject['Object 2'].toFixed(2)} s, DI ${r.di?.toFixed(3)}, ${r.bins.length} bins`);
  });
  it.skipIf(!files.length)('builds experiments for 16 rats in two groups', () => {
    const animals = files.map((f) => { const p = parseTrackText(readFileSync(`${dir}/${f}`, 'utf8')); return readAnimal(f, p, booleanColumns(p).slice(0, 2)); });
    animals.forEach((a, i) => { a.group = i % 2 ? 'Sleep' : 'Wake'; });
    const s = { ...defaultSettings(['Object_1 Animal_1 nose in zone', 'Object_2 Animal_1 nose in zone']), novelMode: 'same' as const };
    s.outputs = { perObject: true, total: true, di: true, overTime: true, totalOverTime: true, diOverTime: true, perAnimal: true };
    const set = { id: 'x', name: 'Day 1', animals, settings: s };
    const sh = buildSheets(set);
    expect(sh.map((x) => x.tracking!.part)).toEqual(['perObject', 'total', 'di', 'overTime', 'totalOverTime', 'diOverTime', 'perAnimal']);
    const di = sh[2];
    expect(di.data.kind).toBe('column');
    if (di.data.kind === 'column') { expect(di.data.groups).toEqual(['Wake', 'Sleep']); expect(di.data.values[0].length + di.data.values[1].length).toBe(16); }
    const ot = sh[3];
    if (ot.data.kind === 'xy') { expect(ot.data.series.length).toBe(4); expect(ot.data.x.length).toBeGreaterThan(3); }
    // rebuild with 30 s bins keeps ids
    const again = rebuildInto(sh, { ...set, settings: { ...s, bin: 30, binUnit: 's' } });
    expect(again.map((x) => x.id)).toEqual(sh.map((x) => x.id));
    const ot2 = again[3];
    if (ot2.data.kind === 'xy') expect(ot2.data.x.length).toBeGreaterThan(9);
  });
});

describe('tracking: novel object per animal and metadata', () => {
  const mk = (name: string, o1: boolean[], o2: boolean[]) => ({ id: name, file: `${name}.csv`, name, group: 'G', frames: o1.length, objects: { A: toRLE(o1), B: toRLE(o2) } });
  const T = true, F = false;
  it('matches metadata rows to animals', () => {
    const a = mk('Rat1', [T], [F]); const b = mk('Rat16', [T], [F]);
    expect(sameAnimal('1', a)).toBe(true); expect(sameAnimal('1', b)).toBe(false); expect(sameAnimal('16', b)).toBe(true); expect(sameAnimal('rat 16', b)).toBe(true);
  });
  it('reads novel-object values', () => {
    const s = defaultSettings(['Object_1 Animal_1 nose in zone', 'Object_2 Animal_1 nose in zone']);
    expect(matchObject('Object 2', s)).toBe('Object_2 Animal_1 nose in zone');
    expect(matchObject('1', s)).toBe('Object_1 Animal_1 nose in zone');
    expect(matchObject('object_2', s)).toBe('Object_2 Animal_1 nose in zone');
    expect(matchObject('unknown', s)).toBeNull();
  });
  it('uses each animal’s own novel object', () => {
    // 30 fps, 2 s: animal x explores A 1 s and B 0.5 s; y explores A 0.5 s and B 1 s
    const on = (n: number) => Array.from({ length: 60 }, (_, i) => i < n);
    const x = { ...mk('Rat1', on(30), on(15)), novel: 'A' }, y = { ...mk('Rat2', on(15), on(30)), novel: 'B' }, z = { ...mk('Rat3', on(30), on(30)), novel: null };
    const s = { ...defaultSettings(['A', 'B']), novelMode: 'perAnimal' as const, bin: 1, binUnit: 's' as const };
    expect(analyseAnimal(x, s).di).toBeCloseTo(1 / 3); expect(analyseAnimal(y, s).di).toBeCloseTo(1 / 3); expect(analyseAnimal(z, s).di).toBeNull();
    const sh = buildSheets({ id: 's', name: '', animals: [x, y, z], settings: s });
    const po = sh.find((q) => q.tracking!.part === 'perObject')!;
    expect(po.data.kind === 'column' && po.data.groups).toEqual(['Novel', 'Familiar']);
    if (po.data.kind === 'column') { expect(po.data.values[0]).toEqual([1, 1, null]); expect(po.data.values[1]).toEqual([0.5, 0.5, null]); }
    const unk = buildSheets({ id: 's', name: '', animals: [x, y], settings: { ...s, novelMode: 'unknown' } });
    expect(unk.some((q) => q.tracking!.part === 'di')).toBe(false);
    const po2 = unk.find((q) => q.tracking!.part === 'perObject')!;
    expect(po2.data.kind === 'column' && po2.data.groups).toEqual(['Object 1', 'Object 2'].map((_, i) => s.columns[i].name));
  });
});
