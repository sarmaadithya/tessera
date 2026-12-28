import { expect, it } from 'vitest';
import { detectXFormat, firstDateIso, formatX, parseClock, parseDate, parseX } from '../src/model/xdates';

it('reads dates day-first, ISO, and month-first when it must', () => {
  expect(parseDate('2026-12-10')).toBe(Date.UTC(2026, 11, 10));
  expect(parseDate('10/12/2026')).toBe(Date.UTC(2026, 11, 10));
  expect(parseDate('12/25/2026')).toBe(Date.UTC(2026, 11, 25));
  expect(parseDate('10.12.26 14:30')).toBe(Date.UTC(2026, 11, 10, 14, 30));
  expect(parseDate('12.5')).toBeNull();
});
it('stores dates as days from day 0 and shows them back', () => {
  const d: any = { kind: 'xy', xFormat: 'date', xOrigin: '2026-12-01', x: [] };
  expect(parseX('2026-12-10', d)).toBe(9);
  expect(formatX(9, d)).toBe('2026-12-10');
  expect(formatX(9.5, d)).toBe('2026-12-10 12:00');
  expect(formatX(9, d, true)).toBe('10 Dec');
});
it('reads times and durations as hours', () => {
  expect(parseClock('1:30')).toBe(1.5);
  expect(parseClock('0:00:36')).toBe(0.01);
  const d: any = { kind: 'xy', xFormat: 'elapsed', x: [] };
  expect(formatX(1.5, d)).toBe('1:30');
  expect(formatX(25.25, { ...d, xFormat: 'time' })).toBe('01:15');
});
it('recognises a pasted column of dates', () => {
  expect(detectXFormat(['2026-01-03', '2026-01-01', ''])).toBe('date');
  expect(detectXFormat(['0:30', '1:00'])).toBe('elapsed');
  expect(detectXFormat(['1', '2'])).toBeNull();
  expect(firstDateIso(['3/1/2026', '1/1/2026'])).toBe('2026-01-01');
});
