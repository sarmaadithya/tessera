import { expect, test } from 'vitest';
import * as XLSX from 'xlsx';
import { withDpi } from '../src/export';
import { sourceDataWorkbook } from '../src/model/figure';
import { newItem, newLayout } from '../src/model/layout';
import { sampleProject } from '../src/model/defaults';

test('a PNG carries its resolution', () => {
  // the smallest valid header: signature + IHDR (25 bytes) + anything
  const png = new Uint8Array(60); png.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const out = withDpi(png, 300), v = new DataView(out.buffer);
  expect(out.length).toBe(81);
  expect(String.fromCharCode(...out.subarray(37, 41))).toBe('pHYs');
  expect(v.getUint32(41)).toBe(11811);
  expect(v.getUint32(50)).toBe(0x78a53f76); // CRC as written by other programs for 300 dpi
});

test('source data has a real table for every kind of panel, and unique sheet names', () => {
  const sheets = sampleProject();
  const l = newLayout('Figure 1');
  l.items = [...sheets, sheets[0]].map((s) => newItem('graph', 0, 0, { sheetId: s.id, w: 80 }));
  const wb = XLSX.read(sourceDataWorkbook(l, sheets, () => 'A'), { type: 'array' });
  expect(wb.SheetNames.length).toBe(sheets.length + 2);
  expect(new Set(wb.SheetNames.map((n) => n.toLowerCase())).size).toBe(wb.SheetNames.length);
  for (const n of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1 });
    expect(rows.flat().some((c) => typeof c === 'string' && c.includes('{"'))).toBe(false);
    if (n !== 'About') expect(rows.filter((r) => r.filter((c) => typeof c === 'number').length >= 1).length).toBeGreaterThan(1);
  }
});
