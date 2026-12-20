import { describe, expect, it } from 'vitest';
import { comparePayRows, convertPay, type PayProfile } from '../src/data/pay';
import type { JobRow } from '../src/data/schema';
import type { RateResult } from '../src/data/currency';

const job = (changes: Partial<JobRow> = {}): JobRow => ({
  publicId: 'job-1', source: 'sample', market: 'IT', roleCategories: [], skills: [], locations: [],
  workArrangement: null, employmentType: null, seniority: null, experienceMinYears: null, experienceMaxYears: null,
  postedAt: null, expiresAt: null, lastObservedAt: null, status: 'unknown', payType: 'salary',
  payMin: 100, payMax: null, currency: 'USD', payPeriod: 'month', grossNet: 'gross', ...changes,
});
const profile: PayProfile = { payType: 'salary', period: 'month', grossNet: 'gross', currency: 'USD', convert: false };
const rates: RateResult = { ok: true, base: 'USD', date: '2026-12-18', dates: { EUR: '2026-12-18', VND: '2026-12-18', USD: '2026-12-18' }, rates: { USD: 1, EUR: 0.9, VND: 26000 }, source: 'Frankfurter' };

describe('pay correctness', () => {
  it('returns same-currency values and converts a matching target rate', () => {
    expect(convertPay(100, 'USD', 'USD', null)).toBe(100);
    expect(convertPay(100, 'EUR', 'USD', rates)).toBeCloseTo(100 / 0.9);
  });

  it('keeps missing or stale pairs unknown', () => {
    expect(convertPay(100, 'ABC', 'USD', rates)).toBeNull();
    expect(convertPay(100, 'EUR', 'USD', { ...rates, dates: { ...rates.dates, EUR: '2026-10-01' } })).toBeNull();
  });

  it('requires exact pay type, period, currency and gross/net profile', () => {
    const result = comparePayRows([
      job(), job({ publicId: 'hourly', payType: 'hourly', payPeriod: 'hour' }),
      job({ publicId: 'net', grossNet: 'net' }), job({ publicId: 'unknown-type', payType: 'unknown' }),
      job({ publicId: 'unknown-period', payPeriod: 'unknown' }), job({ publicId: 'unknown-basis', grossNet: 'unknown' }),
      job({ publicId: 'project', payType: 'fixed_project', payPeriod: 'project' }),
      job({ publicId: 'blank', payMin: null }),
    ], profile, rates);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.values.map((value) => value.publicId)).toEqual(['job-1']);
      expect(result.excludedCount).toBe(7);
    }
  });

  it('excludes unknown pay type/period but allows an explicitly selected unknown gross/net basis', () => {
    const unknownTerms = [
      job({ publicId: 'unknown-type', payType: 'unknown' }),
      job({ publicId: 'unknown-period', payPeriod: 'unknown' }),
      job({ publicId: 'unknown-basis', grossNet: 'unknown' }),
    ];
    const selectedUnknown = { ...profile, grossNet: 'unknown' as const };
    const result = comparePayRows(unknownTerms, selectedUnknown, rates);
    expect(result).toMatchObject({ ok: true, values: [{ publicId: 'unknown-basis', value: 100 }], excludedCount: 2 });
  });

  it('does not include rows with mixed periods or gross/net even when conversion is requested', () => {
    const result = comparePayRows([job(), job({ publicId: 'hourly', payType: 'hourly', payPeriod: 'hour' })], { ...profile, convert: true, currency: 'EUR' }, rates);
    expect(result.ok && result.values.map((value) => value.publicId)).toEqual(['job-1']);
  });
});
