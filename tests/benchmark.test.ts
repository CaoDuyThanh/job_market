import { describe, expect, it } from 'vitest';
import { benchmarkEngines, generateSyntheticRows } from '../src/query/benchmark';

describe('query engine benchmark', () => {
  it('generates deterministic synthetic rows without importing project data', () => {
    const a = generateSyntheticRows(100);
    const b = generateSyntheticRows(100);
    expect(a).toEqual(b);
    expect(a).toHaveLength(100);
    expect(a.every((row) => row.publicId.startsWith('synthetic-'))).toBe(true);
  });

  it('compares native and Arquero filters, distinct skill counts, and medians equivalently', () => {
    const result = benchmarkEngines(generateSyntheticRows(1000), { repeats: 2 });
    expect(result.native.jobsMatched).toBe(result.arquero.jobsMatched);
    expect(result.native.distinctSkillCounts).toEqual(result.arquero.distinctSkillCounts);
    expect(result.native.medianPay).toBe(result.arquero.medianPay);
    expect(result.native.filterGroupMedianMs).toBeGreaterThanOrEqual(0);
    expect(result.arquero.filterGroupMedianMs).toBeGreaterThanOrEqual(0);
  });
});
