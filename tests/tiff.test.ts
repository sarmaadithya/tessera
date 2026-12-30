import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { encodeTIFF } from '../src/model/tiff';

describe('TIFF export', () => {
  it('writes a valid RGB TIFF with resolution', () => {
    const w = 3, h = 2; const px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { px[i * 4] = 255 * (i % 2); px[i * 4 + 1] = 100; px[i * 4 + 2] = 7; px[i * 4 + 3] = 255; }
    const t = encodeTIFF(px, w, h, 300);
    expect(t[0]).toBe(0x49); expect(t[2]).toBe(42);
    writeFileSync(path.join(os.tmpdir(), 'tessera-test.tif'), t);
  });
});
