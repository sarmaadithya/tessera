import { expect, test } from 'vitest'; import { often, stutters } from '../src/effects';
test('what counts as slow', () => { const g = (ms: number) => Array(Math.round(1000 / ms)).fill(ms); expect([8, 16.7, 33.4].map((x) => stutters(g(x)))).toEqual([false, false, false]); expect([45, 70, 300].map((x) => stutters(g(x)))).toEqual([true, true, true]); });
test('one hiccup in a smooth second is not slow', () => expect(stutters([...Array(40).fill(16.7), 330])).toBe(false));
test('asks after four of six, not after a single long calculation', () => { expect(often([true, true, true, false, false])).toBe(false); expect(often([true, true, false, true, true])).toBe(true); expect(often([true, true, true, false, false, false, true])).toBe(false); });
