import { validateQuery } from '../query/validate';
import type { QuerySpec } from '../query/types';

export const CHART_KINDS = ['bar', 'line', 'pie', 'scatter', 'table'] as const;
export type ChartKind = typeof CHART_KINDS[number];
export type Layout = { order: number; columns: number; rows: number };
export type ChartSpec = {
  id: string;
  title: string;
  kind: ChartKind;
  query: QuerySpec;
  layout: Layout;
  xField?: string;
  yField?: string;
};
export type NewChartSpec = Omit<ChartSpec, 'id'> & { id?: string };
export type ChartPatch = Partial<Omit<ChartSpec, 'id'>>;

export class ChartValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ChartValidationError'; }
}

export function validateChartSpec(input: unknown): ChartSpec | ChartValidationError {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ChartValidationError('Chart must be an object.');
    const value = input as Record<string, unknown>;
    if (typeof value.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value.id)) throw new ChartValidationError('Chart ID is invalid.');
    if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 80) throw new ChartValidationError('Chart title must be 1–80 characters.');
    if (!CHART_KINDS.includes(value.kind as ChartKind)) throw new ChartValidationError('Choose bar, line, pie, scatter, or table.');
    if (!value.layout || typeof value.layout !== 'object') throw new ChartValidationError('Chart layout is missing.');
    const layout = value.layout as Record<string, unknown>;
    if (!Number.isSafeInteger(layout.order) || (layout.order as number) < 0
        || !Number.isSafeInteger(layout.columns) || (layout.columns as number) < 3 || (layout.columns as number) > 12
        || !Number.isSafeInteger(layout.rows) || (layout.rows as number) < 2 || (layout.rows as number) > 8) throw new ChartValidationError('Chart layout is outside supported bounds.');
    const query = validateQuery(value.query);
    if (query instanceof Error) throw new ChartValidationError(query.message);
    let xField: string | undefined;
    let yField: string | undefined;
    if (value.kind === 'scatter') {
      const axes = new Set(['experienceMinYears', 'experienceMaxYears', 'payMin', 'payMax']);
      if (typeof value.xField !== 'string' || !axes.has(value.xField) || typeof value.yField !== 'string' || !axes.has(value.yField) || value.xField === value.yField) throw new ChartValidationError('Scatter charts need two distinct numeric axes.');
      if (query.groupBy !== value.xField || query.aggregate.field !== value.yField || !['average', 'median', 'min', 'max'].includes(query.aggregate.op)) throw new ChartValidationError('Scatter query must group by X and aggregate numeric Y values.');
      if ((value.xField.startsWith('pay') || value.yField.startsWith('pay')) && !query.payProfile) throw new ChartValidationError('Pay axes need an explicit pay profile.');
      xField = value.xField;
      yField = value.yField;
    }
    return { id: value.id, title: value.title.trim(), kind: value.kind as ChartKind, query,
      layout: { order: layout.order as number, columns: layout.columns as number, rows: layout.rows as number },
      ...(xField ? { xField } : {}), ...(yField ? { yField } : {}) };
  } catch (error) {
    return error instanceof ChartValidationError ? error : new ChartValidationError('Chart specification is invalid.');
  }
}
