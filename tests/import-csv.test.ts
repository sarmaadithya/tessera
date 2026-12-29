import { expect, test } from 'vitest';
import * as XLSX from 'xlsx';
import { tableFromLinked } from '../src/components/ImportDialog';
const read = (t: string | Buffer, target = 'column') => { const d = tableFromLinked((Buffer.isBuffer(t) ? t : Buffer.from(t, 'utf8')).toString('base64'), { path: '', sheet: 'Sheet1', target: target as 'column', header: true }) as any; return [d.groups ?? d.series ?? d.vars, d.values, d.x, d.labels]; };

test('decimal commas and semicolons, as Excel writes them in much of Europe', () => {
  expect(read('a;b\n1,5;2,3\n1234,5;0,07\n')).toEqual([['a', 'b'], [[1.5, 1234.5], [2.3, 0.07]], undefined, undefined]);
  expect(read('a;b\n1.234,5;2,3\n1.234;4\n')[1]).toEqual([[1234.5, 1234], [2.3, 4]]);
  expect(read('a\tb\n1,5\t2\n0,125\t3\n')[1]).toEqual([[1.5, 0.125], [2, 3]]);
  expect(read('a;b\n1.5;2.3\n')[1]).toEqual([[1.5], [2.3]]);
  expect(read('a;b\r\n1,234;0,5\r\n')[1]).toEqual([[1.234], [0.5]]);
});
test('decimal points and commas between the columns', () => {
  expect(read('a,b\n1.5,2.3\n"1,234.5",3\n')[1]).toEqual([[1.5, 1234.5], [2.3, 3]]);
  expect(read('a,b\n1,\n,2\n\n3,4\n')[1]).toEqual([[1, null, 3], [null, 2, 4]]);
  expect(read('a,b,c\n1,5,3\n2,6,4\n')[1]).toEqual([[1, 2], [5, 6], [3, 4]]);
  expect(read('"Group; A",b\n1,2\n1e-5,3')).toEqual([['Group; A', 'b'], [[1, 1e-5], [2, 3]], undefined, undefined]);
});
test('one column, other encodings, a sep= line, quotes over lines, percent', () => {
  expect(read('a\n1,5\n2,25\n')[1]).toEqual([[1.5, 2.25]]);
  expect(read(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('α\tb\n1,5\t2\n', 'utf16le')]))[0]).toEqual(['α', 'b']);
  expect(read(Buffer.from('caf\xe9;b\n1;2\n', 'latin1'))[0]).toEqual(['café', 'b']);
  expect(read('\ufeffnaïve;β\n1,25;3\n')).toEqual([['naïve', 'β'], [[1.25], [3]], undefined, undefined]);
  expect(read('sep=;\na;b\n1;2\n')[1]).toEqual([[1], [2]]);
  expect(read('"a\nb",c\n1,2\n')[0]).toEqual(['a\nb', 'c']);
  expect(read('a,b\n12%,3\n')[1]).toEqual([[0.12], [3]]);
});
test('text columns become labels, X in the first column', () => {
  const d = tableFromLinked(Buffer.from('Mouse;Dose;Score\nm1;1,5;2\nm2;3;4\n').toString('base64'), { path: '', sheet: '', target: 'multivar', header: true }) as any;
  expect(d.vars).toEqual(['Dose', 'Score']); expect(d.labels[0]).toEqual({ name: 'Mouse', values: ['m1', 'm2'] });
  expect(read('t,y\n0.5,1\n1.5,3\n', 'xy')[2]).toEqual([0.5, 1.5]);
});
test('Excel files still work, with numbers typed as text', () => {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a', 'b'], [1.5, '2,5'], [3, 'x']]), 'Sheet1');
  expect(read(Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })))[1]).toEqual([[1.5, 3], [2.5]]);
});
