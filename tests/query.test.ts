import { describe, expect, it } from 'vitest';
import { executeQuery } from '../src/query/engine';
import { validateQuery } from '../src/query/validate';
import type { JobRow } from '../src/data/schema';

const row = (changes: Partial<JobRow> = {}): JobRow => ({
  publicId: 'job-a', source: 'sample', market: 'IT', roleCategories: ['Backend'],
  skills: ['SQL', 'SQL', 'Python'], locations: [{ country: 'VN', city: 'Hà Nội' }],
  workArrangement: 'remote', employmentType: 'full_time', seniority: 'mid',
  experienceMinYears: 2, experienceMaxYears: 4, postedAt: '2026-11-01', expiresAt: null,
  lastObservedAt: '2026-11-08', status: 'active', payType: 'salary', payMin: 2000,
  payMax: 3000, currency: 'USD', payPeriod: 'month', grossNet: 'gross', ...changes,
});

const query = (changes: Record<string, unknown> = {}) => ({
  version: 1, filters: { kind: 'group', logic: 'and', children: [] }, calculatedFields: [],
  groupBy: 'skills', aggregate: { op: 'count' }, includeUnknown: false,
  sort: { by: 'value', direction: 'desc' }, limit: 100, ...changes,
});

describe('query validation and execution', () => {
  it('marks generated unknown and all-job groups for presentation without changing field values', () => {
    const unknown = executeQuery([row({ workArrangement: null })], query({ groupBy: 'workArrangement', includeUnknown: true }));
    expect(unknown.ok && unknown.groups).toMatchObject([{ key: 'unknown', label: 'Unknown', labelKey: 'unknown' }]);
    const allJobs = executeQuery([row()], query({ groupBy: null }));
    expect(allJobs.ok && allJobs.groups).toMatchObject([{ key: '__all__', label: 'All jobs', labelKey: 'allJobs' }]);
    const raw = executeQuery([row({ workArrangement: 'remote' })], query({ groupBy: 'workArrangement' }));
    expect(raw.ok && raw.groups).toMatchObject([{ key: 'remote', label: 'remote' }]);
  });

  it('counts each job once per distinct skill even if source arrays repeat values', () => {
    const result = executeQuery([row(), row({ publicId: 'job-b', skills: ['SQL'] })], query());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.groups.find((group) => group.label === 'SQL')?.jobCount).toBe(2);
    expect(result.groups.find((group) => group.label === 'Python')?.jobCount).toBe(1);
  });

  it('applies nested AND/OR predicates independently for each query', () => {
    const filters = { kind: 'group', logic: 'and', children: [
      { kind: 'condition', field: 'market', op: 'equals', value: 'IT' },
      { kind: 'group', logic: 'or', children: [
        { kind: 'condition', field: 'employmentType', op: 'equals', value: 'freelance' },
        { kind: 'condition', field: 'employmentType', op: 'equals', value: 'contract' },
      ] },
    ] };
    const rows = [row(), row({ publicId: 'b', employmentType: 'freelance' }), row({ publicId: 'c', employmentType: 'contract' }), row({ publicId: 'd', market: 'Other', employmentType: 'freelance' })];
    const first = executeQuery(rows, query({ filters }));
    const second = executeQuery(rows, query({ filters: { kind: 'group', logic: 'and', children: [
      { kind: 'condition', field: 'employmentType', op: 'equals', value: 'full_time' },
    ] } }));
    expect(first.ok && first.filteredCount).toBe(2);
    expect(second.ok && second.filteredCount).toBe(1);
  });

  it('handles missing values inside nested known/unknown filter groups', () => {
    const rows = [
      row({ publicId: 'known', seniority: 'mid' }),
      row({ publicId: 'blank', seniority: null }),
      row({ publicId: 'empty', seniority: '' }),
    ];
    const filters = { kind: 'group', logic: 'and', children: [
      { kind: 'condition', field: 'market', op: 'equals', value: 'IT' },
      { kind: 'group', logic: 'or', children: [
        { kind: 'condition', field: 'seniority', op: 'isUnknown' },
        { kind: 'group', logic: 'and', children: [
          { kind: 'condition', field: 'seniority', op: 'isKnown' },
          { kind: 'condition', field: 'seniority', op: 'notEquals', value: 'junior' },
        ] },
      ] },
    ] };
    const result = executeQuery(rows, query({ filters }));
    expect(result.ok && result.filteredCount).toBe(3);
    const knownOnly = executeQuery(rows, query({ filters: {
      kind: 'group', logic: 'and', children: [
        { kind: 'condition', field: 'seniority', op: 'isKnown' },
      ],
    } }));
    expect(knownOnly.ok && knownOnly.filteredCount).toBe(1);
  });

  it('keeps country/city pairings intact when grouping locations', () => {
    const result = executeQuery([
      row({ locations: [{ country: 'VN', city: 'Springfield' }, { country: 'US', city: 'Springfield' }] }),
    ], query({ groupBy: 'locations' }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.groups.map((group) => group.label)).toEqual(['Springfield · US', 'Springfield · VN']);
    expect(result.groups.every((group) => group.jobCount === 1)).toBe(true);
  });

  it('excludes blank numeric values from aggregates and reports sample size', () => {
    const result = executeQuery([row({ publicId: 'a', payMin: 100 }), row({ publicId: 'b', payMin: null })], query({
      groupBy: null, aggregate: { op: 'median', field: 'payMin' },
      payProfile: { payType: 'salary', period: 'month', grossNet: 'gross', currency: 'USD', convert: false },
    }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.groups[0]).toMatchObject({ value: 100, jobCount: 2, sampleSize: 1 });
  });

  it('can include a visible Unknown bucket without treating missing numbers as zero', () => {
    const result = executeQuery([row({ publicId: 'a', seniority: null }), row({ publicId: 'b', seniority: 'mid' })], query({ groupBy: 'seniority', includeUnknown: true }));
    expect(result.ok && result.groups.some((group) => group.label === 'Unknown')).toBe(true);
  });

  it('assigns each numeric job to one correct distribution bin', () => {
    const result = executeQuery([
      row({ publicId: 'a', payMin: 10 }), row({ publicId: 'b', payMin: 20 }),
      row({ publicId: 'c', payMin: 30 }), row({ publicId: 'd', payMin: null }),
    ], query({ groupBy: null, aggregate: { op: 'distribution', field: 'payMin', bins: 2 },
      payProfile: { payType: 'salary', period: 'month', grossNet: 'gross', currency: 'USD', convert: false } }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.groups.reduce((sum, group) => sum + group.jobCount, 0)).toBe(3);
  });

  it('requires an explicit pay basis and converts only the selected period and gross/net basis', () => {
    const rows = [row({ publicId: 'usd', payMin: 90, currency: 'USD' }),
      row({ publicId: 'eur', payMin: 90, currency: 'EUR' }),
      row({ publicId: 'hourly', payMin: 90, currency: 'USD', payType: 'hourly', payPeriod: 'hour' }),
      row({ publicId: 'net', payMin: 90, currency: 'USD', grossNet: 'net' })];
    const noProfile = executeQuery(rows, query({ groupBy: null, aggregate: { op: 'median', field: 'payMin' } }));
    expect(noProfile).toMatchObject({ ok: false, error: /explicit pay type/ });
    const rates = { ok: true, base: 'USD', date: '2026-12-18', dates: { USD: '2026-12-18', EUR: '2026-12-18' }, rates: { USD: 1, EUR: 0.9 }, source: 'Frankfurter' as const };
    const result = executeQuery(rows, query({ groupBy: null, aggregate: { op: 'median', field: 'payMin' },
      payProfile: { payType: 'salary', period: 'month', grossNet: 'gross', currency: 'USD', convert: true } }), rates);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.groups[0]).toMatchObject({ value: 95, jobCount: 2, sampleSize: 2 });
      expect(result.fxInfo).toEqual({ source: 'Frankfurter', date: '2026-12-18', base: 'USD' });
    }
  });

  it('surfaces missing or stale exchange-rate warnings when no pay values convert', () => {
    const rows = [row({ publicId: 'eur', currency: 'EUR', payMin: 90 })];
    const payProfile = { payType: 'salary', period: 'month', grossNet: 'gross' as const, currency: 'USD', convert: true };
    const rates = { ok: true as const, base: 'USD', date: '2026-12-18', dates: { USD: '2026-12-18', EUR: '2026-12-18' }, rates: { USD: 1, EUR: 0.9 }, source: 'Frankfurter' as const };
    for (const rateSet of [null, { ...rates, dates: { ...rates.dates, EUR: '2026-10-01' } }]) {
      const result = executeQuery(rows, query({ groupBy: null, aggregate: { op: 'median', field: 'payMin' }, payProfile }), rateSet);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.issue).toMatch(/No current exchange rate/);
    }
  });

  it('requires a pay profile before grouping salary values and normalizes currencies when requested', () => {
    const rows = [row({ publicId: 'usd', payMin: 100, currency: 'USD' }), row({ publicId: 'eur', payMin: 90, currency: 'EUR' })];
    const unqualified = executeQuery(rows, query({ groupBy: 'payMin', aggregate: { op: 'count' } }));
    expect(unqualified).toMatchObject({ ok: false, error: /explicit pay type/ });

    const payProfile = { payType: 'salary' as const, period: 'month' as const, grossNet: 'gross' as const, currency: 'USD', convert: true };
    const rates = { ok: true as const, base: 'USD', date: '2026-12-18', dates: { USD: '2026-12-18', EUR: '2026-12-18' }, rates: { USD: 1, EUR: 0.9 }, source: 'Frankfurter' as const };
    const converted = executeQuery(rows, query({ groupBy: 'payMin', aggregate: { op: 'count' }, payProfile }), rates);
    expect(converted.ok).toBe(true);
    if (converted.ok) expect(converted.groups).toMatchObject([{ label: '100', jobCount: 2 }]);

    const noConversion = executeQuery(rows, query({ groupBy: 'payMin', aggregate: { op: 'count' }, payProfile: { ...payProfile, convert: false } }));
    expect(noConversion.ok).toBe(true);
    if (noConversion.ok) expect(noConversion.filteredCount).toBe(1);
  });

  it('keeps an explicitly selected unknown gross/net group separate and reports its sample size', () => {
    const rows = [row({ publicId: 'unknown-basis', payMin: 80, grossNet: 'unknown' }), row({ publicId: 'gross', payMin: 120, grossNet: 'gross' })];
    const result = executeQuery(rows, query({ groupBy: null, aggregate: { op: 'average', field: 'payMin' },
      payProfile: { payType: 'salary', period: 'month', grossNet: 'unknown', currency: 'USD', convert: false } }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.groups[0]).toMatchObject({ value: 80, jobCount: 1, sampleSize: 1 });
  });

  it('rejects invalid field, operator, and value type independently', () => {
    expect(validateQuery(query({ filters: { kind: 'condition', field: 'constructor', op: 'equals', value: 'x' } }))).toBeInstanceOf(Error);
    expect(validateQuery(query({ filters: { kind: 'condition', field: 'market', op: 'execute', value: 'x' } })).toString()).toMatch(/unsupported operator/);
    expect(validateQuery(query({ filters: { kind: 'condition', field: 'payMin', op: 'contains', value: 10 } })).toString()).toMatch(/Contains filters need text/);
  });

  it('enforces documented filter depth and total node limits', () => {
    const nested = (depth: number): unknown => depth === 0
      ? { kind: 'condition', field: 'market', op: 'equals', value: 'IT' }
      : { kind: 'group', logic: 'and', children: [nested(depth - 1)] };
    expect(validateQuery(query({ filters: nested(5) }))).not.toBeInstanceOf(Error);
    expect(validateQuery(query({ filters: nested(6) })).toString()).toMatch(/5 levels/);

    const manyNodes = { kind: 'group', logic: 'and', children: Array.from({ length: 12 }, () => ({ kind: 'group', logic: 'or', children: [
      { kind: 'condition', field: 'market', op: 'equals', value: 'IT' },
    ] })) };
    expect(validateQuery(query({ filters: manyNodes })).toString()).toMatch(/24 conditions\/groups/);
  });
});
