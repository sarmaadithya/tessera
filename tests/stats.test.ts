import { describe, expect, it } from 'vitest';
import { qt, pt, summarize, quantile6 } from '../src/model/stats';

describe('stats used for drawing', () => {
  it('t quantiles match R qt()', () => {
    expect(qt(0.975, 5)).toBeCloseTo(2.570582, 5);
    expect(qt(0.975, 23)).toBeCloseTo(2.068658, 5);
    expect(pt(2.068658, 23)).toBeCloseTo(0.975, 5);
  });
  it('summary matches R', () => {
    const s = summarize([4.2, 5.1, 3.9, 4.8, 5.0, 4.4, 4.6, 3.8, null]);
    expect(s.n).toBe(8);
    expect(s.mean).toBeCloseTo(4.475, 10);
    expect(s.sd).toBeCloseTo(0.4862392, 6);
    expect(s.ci).toBeCloseTo(0.4065063, 5);
  });
  it('type-6 quartiles match R quantile(type = 6)', () => {
    const v = [3.8, 3.9, 4.2, 4.4, 4.6, 4.8, 5.0, 5.1];
    expect(quantile6(v, 0.25)).toBeCloseTo(3.975, 10);
    expect(quantile6(v, 0.75)).toBeCloseTo(4.95, 10);
  });
});
