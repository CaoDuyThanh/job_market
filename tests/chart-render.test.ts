import { describe, expect, it } from 'vitest';
import { categoryTickLabel, chartViewData } from '../src/charts/render';
import type { ChartSpec } from '../src/charts/types';
import { executeQuery } from '../src/query/engine';
import type { QueryResult } from '../src/query/types';
import type { JobRow } from '../src/data/schema';
import { translateGroupLabel } from '../src/ui/i18n';

const result: QueryResult = { ok: true, groups: [
  { key: '2', label: '2', value: 3, jobCount: 3, sampleSize: 3 },
  { key: '4', label: '4', value: 5, jobCount: 5, sampleSize: 5 },
], filteredCount: 8, groupBy: 'experienceMinYears', aggregate: 'average', field: 'payMin' };
const chart = (kind: ChartSpec['kind']): ChartSpec => ({ id: 'c', title: 'Aggregate', kind,
  query: { version: 1, filters: { kind: 'group', logic: 'and', children: [] }, calculatedFields: [], groupBy: 'experienceMinYears', aggregate: { op: 'average', field: 'payMin' }, includeUnknown: false, sort: { by: 'value', direction: 'desc' }, limit: 20 },
  layout: { order: 0, columns: 6, rows: 3 }, ...(kind === 'scatter' ? { xField: 'experienceMinYears', yField: 'payMin' } : {}) });
const job = (publicId: string, experienceMinYears: number | null, experienceMaxYears: number | null): JobRow => ({
  publicId, source: 'synthetic', market: 'IT', roleCategories: ['Backend'], skills: [], locations: [],
  workArrangement: 'remote', employmentType: 'full_time', seniority: 'mid', experienceMinYears, experienceMaxYears,
  postedAt: '2026-01-01', expiresAt: null, lastObservedAt: '2026-01-01', status: 'active',
  payType: 'unknown', payMin: null, payMax: null, currency: null, payPeriod: null, grossNet: 'unknown',
});

describe('aggregate chart views', () => {
  it('shortens only narrow category ticks while retaining source labels for details and tooltips', () => {
    const fullLabel = 'Distributed systems engineering';
    expect(categoryTickLabel(fullLabel, 390)).toBe('Distributed…');
    expect(categoryTickLabel(fullLabel, 800)).toBe(fullLabel);
    expect(chartViewData(chart('bar'), { ...result, groups: [{ ...result.groups[0], label: fullLabel }] }).labels).toEqual([fullLabel]);
  });

  it('prepares safe chart-ready data for all chart kinds without job rows', () => {
    for (const kind of ['bar', 'line', 'pie', 'table'] as const) {
      expect(chartViewData(chart(kind), result)).toMatchObject({ labels: ['2', '4'], values: [3, 5], points: [] });
    }
    expect(chartViewData(chart('scatter'), result).points).toEqual([{ x: 2, y: 3 }, { x: 4, y: 5 }]);
  });

  it('localizes generated and known enum labels while preserving raw group text', () => {
    const remote = { ...result.groups[0]!, key: 'remote', label: 'remote' };
    const generatedUnknown = { ...result.groups[0]!, key: 'unknown', label: 'Unknown', labelKey: 'unknown' as const };
    const rawSkill = { ...result.groups[0]!, key: 'Unknown', label: 'Unknown' };
    expect(translateGroupLabel('vi', 'workArrangement', remote)).toBe('Từ xa');
    expect(translateGroupLabel('vi', 'skills', generatedUnknown)).toBe('Chưa rõ');
    expect(translateGroupLabel('vi', 'skills', rawSkill)).toBe('Unknown');
    expect(chartViewData(chart('bar'), { ...result, groups: [remote] }, (group) => translateGroupLabel('vi', 'workArrangement', group)).labels).toEqual(['Từ xa']);
  });

  it('groups scatter X/Y values and omits missing coordinates from points', () => {
    const query = { ...chart('scatter').query, aggregate: { op: 'average' as const, field: 'experienceMaxYears' } };
    const response = executeQuery([
      job('a', 2, 4), job('b', 2, 8), job('c', 4, null), job('d', null, 6),
    ], query);
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    expect(response.groups).toMatchObject([
      { key: '2', value: 6, jobCount: 2, sampleSize: 2 },
      { key: '4', value: null, jobCount: 1, sampleSize: 0 },
    ]);
    expect(chartViewData(chart('scatter'), response).points).toEqual([{ x: 2, y: 6 }]);
  });

  it('renders query errors and unknown numeric groups as error/empty states', () => {
    expect(chartViewData(chart('bar'), { ok: false, error: 'Invalid filter.' }).error).toBe('Invalid filter.');
    expect(chartViewData(chart('bar'), { ...result, groups: [{ ...result.groups[0], value: null }] }).error).toMatch(/No aggregate/);
  });
});
