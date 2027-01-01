// Symbols on the light buttons of the Format panel must be visible, whatever the colour of the group.
import { expect, test } from 'vitest'; import { seenOnLight } from '../src/palettes';
test('pale colours are not used for symbols on light buttons', () => { for (const c of ['#ffffff', '#fefefe', '#e9ebf0', '#f5edd6', '#d0d0d0']) expect([c, seenOnLight(c)]).toEqual([c, false]); for (const c of ['#1a1a1a', '#d1342b', '#2f6fdb', '#e8862a', '#808080']) expect([c, seenOnLight(c)]).toEqual([c, true]); });
