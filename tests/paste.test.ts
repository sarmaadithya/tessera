import { describe, it, expect } from 'vitest';
import { parseNumber } from '../src/model/xdates';
import { parseClipboard } from '../src/components/DataGrid';

describe('numbers pasted from Excel in any language', () => {
  it.each([
    ['4.5', 4.5], ['4,5', 4.5], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['1 234,5', 1234.5], ['1\u00a0234,5', 1234.5],
    ['−4,5', -4.5], ['-2722,5', -2722.5], ['2722,5,', 2722.5], ['1.234.567', 1234567], [',5', 0.5], ['+3', 3], [' 7 ', 7]
  ])('%s → %s', (t, v) => expect(parseNumber(t)).toBe(v));
  it('empty and text', () => { expect(parseNumber('')).toBeNull(); expect(parseNumber('abc')).toBeUndefined(); expect(parseNumber('-')).toBeUndefined(); });
});

describe('clipboard blocks', () => {
  it('tabs and newlines, CR-only line ends, semicolons', () => {
    expect(parseClipboard('1\t2\n3\t4\n', false)).toEqual([['1', '2'], ['3', '4']]);
    expect(parseClipboard('1\r2\r3\r', false)).toEqual([['1'], ['2'], ['3']]);
    expect(parseClipboard('1,5;2,5\n3;4', false)).toEqual([['1,5', '2,5'], ['3', '4']]);
  });
  it('transposed', () => expect(parseClipboard('a\t1\t2\nb\t3\t4', true)).toEqual([['a', 'b'], ['1', '3'], ['2', '4']]));
});
