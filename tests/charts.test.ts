import { describe, expect, it } from 'vitest';
import { validateChartSpec } from '../src/charts/types';
import { DashboardChartState } from '../src/charts/state';
import { defaultCharts } from '../src/charts/templates';
import { validateQuery } from '../src/query/validate';
import type { QuerySpec } from '../src/query/types';
import { dropInsertionIndex } from '../src/ui/dashboard';
import { gridAxisPitch, gridStepsFromPointer } from '../src/ui/grid-metrics';
import { ChartGridPlacementState, initialChartPlacements, stackedChartRows } from '../src/charts/grid-layout';

const query = (employmentType: string): QuerySpec => ({ version: 1, filters: { kind: 'group', logic: 'and', children: [
  { kind: 'condition', field: 'employmentType', op: 'equals', value: employmentType },
] }, calculatedFields: [], groupBy: 'skills', aggregate: { op: 'count' }, includeUnknown: true, sort: { by: 'value', direction: 'desc' }, limit: 20 });

describe('chart specs and state', () => {
  it('snaps pointer movement to rendered grid tracks plus their responsive gaps', () => {
    const rowPitch = gridAxisPitch('118px 118px 118px', 'auto', '16px');
    const columnPitch = gridAxisPitch('52px 52px 52px', 'auto', '12px');
    expect(rowPitch).toBe(134);
    expect(gridStepsFromPointer(133, rowPitch)).toBe(1);
    expect(gridStepsFromPointer(68, rowPitch)).toBe(1);
    expect(columnPitch).toBe(64);
    expect(gridStepsFromPointer(64, columnPitch)).toBe(1);
    expect(gridAxisPitch('', '90px', '8px')).toBe(98);
  });

  it('packs existing chart sizes into non-overlapping 12-column cells', () => {
    expect(initialChartPlacements([
      { id: 'a', width: 6, height: 3 }, { id: 'b', width: 6, height: 3 }, { id: 'c', width: 6, height: 3 },
    ])).toEqual([
      { id: 'a', row: 0, column: 0, width: 6, height: 3 },
      { id: 'b', row: 0, column: 6, width: 6, height: 3 },
      { id: 'c', row: 3, column: 0, width: 6, height: 3 },
    ]);
  });
  it('stacks mobile placements without overlapping desktop side-by-side cells', () => {
    const placements = initialChartPlacements([
      { id: 'a', width: 6, height: 3 }, { id: 'b', width: 6, height: 3 }, { id: 'c', width: 6, height: 2 },
    ]);
    const rows = stackedChartRows(placements);
    expect([...rows]).toEqual([['a', 0], ['b', 3], ['c', 6]]);
    const ordered = [...placements].sort((a, b) => rows.get(a.id)! - rows.get(b.id)!);
    for (let index = 0; index < ordered.length - 1; index++)
      expect(rows.get(ordered[index]!.id)! + ordered[index]!.height).toBeLessThanOrEqual(rows.get(ordered[index + 1]!.id)!);
  });

  it('previews collisions without mutation, commits candidates, and cancels cleanly', () => {
    const state = new ChartGridPlacementState(initialChartPlacements([
      { id: 'a', width: 6, height: 3 }, { id: 'b', width: 6, height: 3 }, { id: 'c', width: 6, height: 3 },
    ]));
    const before = state.list();
    const preview = state.previewMove('a', 0, 6);
    expect(preview.find((item) => item.id === 'a')).toMatchObject({ row: 0, column: 6 });
    expect(state.list()).toEqual(before);
    expect(() => state.previewMove('a', 0, 8)).toThrow(/width is outside grid bounds/);
    expect(() => state.commitPreview()).toThrow(/no chart placement preview/);
    expect(state.cancelPreview()).toEqual(before);
    state.previewMove('a', 0, 6);
    const committed = state.commitPreview();
    expect(committed.map((item) => item.id).sort()).toEqual(['a', 'b', 'c']);
    expect(committed.find((item) => item.id === 'b')).toMatchObject({ row: 0, column: 0 });
  });
  it('keeps live resize candidates separate until commit and supports placement lifecycle', () => {
    const state = new ChartGridPlacementState(initialChartPlacements([
      { id: 'a', width: 6, height: 3 }, { id: 'b', width: 6, height: 3 },
    ]));
    const before = state.list();
    expect(state.hasPreview()).toBe(false);
    const preview = state.previewResize('a', 12, 3);
    expect(state.hasPreview()).toBe(true);
    expect(state.preview()).toEqual(preview);
    expect(state.list()).toEqual(before);
    expect(preview.find((item) => item.id === 'b')).toMatchObject({ row: 3, column: 0 });
    expect(state.cancelPreview()).toEqual(before);
    expect(state.hasPreview()).toBe(false);
    state.add({ id: 'c', width: 3, height: 2 });
    expect(state.list().some((item) => item.id === 'c')).toBe(true);
    state.remove('c');
    expect(state.list().map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('resizes within bounds and relocates collisions without losing charts', () => {
    const state = new ChartGridPlacementState(initialChartPlacements([
      { id: 'a', width: 6, height: 3 }, { id: 'b', width: 6, height: 3 }, { id: 'c', width: 6, height: 3 },
    ]));
    const resized = state.resize('a', 9, 3);
    expect(resized.find((item) => item.id === 'a')).toMatchObject({ width: 9, height: 3 });
    expect(resized).toHaveLength(3);
    for (let i = 0; i < resized.length; i++) for (let j = i + 1; j < resized.length; j++) {
      const a = resized[i]!; const b = resized[j]!;
      expect(a.column < b.column + b.width && b.column < a.column + a.width && a.row < b.row + b.height && b.row < a.row + a.height).toBe(false);
    }
    expect(() => state.resize('a', 2, 3)).toThrow(/width is outside grid bounds/);
    expect(() => state.move('a', 0, 8)).toThrow(/width is outside grid bounds/);
    expect(() => state.move('a', -1, 0)).toThrow(/row must be a non-negative integer/);
  });

  it('calculates before and after drop positions after removing the dragged chart', () => {
    expect(dropInsertionIndex(1, 3, false)).toBe(2);
    expect(dropInsertionIndex(3, 1, false)).toBe(1);
    expect(dropInsertionIndex(0, 2, true)).toBe(2);
    expect(dropInsertionIndex(1, 3, true)).toBe(3);
    expect(dropInsertionIndex(3, 1, true)).toBe(2);
  });
  it('keeps per-chart filters independent when adding and editing charts', () => {
    const state = new DashboardChartState();
    const fullTime = state.create({ title: 'Full-time', kind: 'bar', query: query('full_time'), layout: { order: 0, columns: 6, rows: 3 } });
    const freelance = state.create({ title: 'Freelance', kind: 'pie', query: query('freelance'), layout: { order: 1, columns: 6, rows: 3 } });
    state.update(fullTime, { title: 'Permanent roles' });
    expect(state.get(fullTime)?.query.filters).not.toEqual(state.get(freelance)?.query.filters);
    expect(state.get(freelance)?.title).toBe('Freelance');
  });

  it('accepts all five visualization types and rejects invalid scatter axes', () => {
    for (const kind of ['bar', 'line', 'pie', 'scatter', 'table'] as const) {
      const chartQuery = query('full_time');
      if (kind === 'scatter') Object.assign(chartQuery, { groupBy: 'experienceMinYears', aggregate: { op: 'average', field: 'payMin' }, payProfile: { payType: 'salary', period: 'month', grossNet: 'gross', currency: 'USD', convert: false } });
      expect(validateChartSpec({ id: 'chart', title: 'Aggregate', kind, query: chartQuery, layout: { order: 0, columns: 6, rows: 3 }, ...(kind === 'scatter' ? { xField: 'experienceMinYears', yField: 'payMin' } : {}) })).not.toBeInstanceOf(Error);
    }
    expect(validateChartSpec({ id: 'chart', title: 'Bad scatter', kind: 'scatter', query: query('full_time'), layout: { order: 0, columns: 6, rows: 3 }, xField: 'market', yField: 'not-a-field' })).toBeInstanceOf(Error);
  });

  it('starts with explicit full-time and freelance aggregate templates', () => {
    const charts = defaultCharts();
    expect(charts.some((chart) => chart.query.filters.kind === 'group' && JSON.stringify(chart.query.filters).includes('full_time'))).toBe(true);
    expect(charts.some((chart) => chart.query.filters.kind === 'group' && JSON.stringify(chart.query.filters).includes('freelance'))).toBe(true);
    expect(charts.every((chart) => validateQuery(chart.query) instanceof Error === false)).toBe(true);
  });

  it('moves, resizes, closes, and resets charts without persisting layout', () => {
    const state = new DashboardChartState();
    const chart = state.create(defaultCharts()[0]);
    state.move(chart, { order: 4, columns: 8, rows: 4 });
    expect(state.get(chart)?.layout).toEqual({ order: 4, columns: 8, rows: 4 });
    state.remove(chart);
    expect(state.get(chart)).toBeUndefined();
    expect(state.list()).toHaveLength(0);
  });
});
