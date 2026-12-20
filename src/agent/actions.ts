import { validateChartSpec, type NewChartSpec } from '../charts/types';
import type { DashboardChartState } from '../charts/state';
import { validateQuery } from '../query/validate';
import type { QueryWorkerClient } from '../query/client';

const MAX_INPUT_BYTES = 32_000;
const MAX_OUTPUT_BYTES = 64_000;
export type AgentActionContext = { charts: DashboardChartState; worker: QueryWorkerClient; changed: () => void };
export type AgentToolName = 'query_data' | 'create_chart' | 'update_chart' | 'remove_chart' | 'move_chart';

function objectInput(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Tool input must be an object.');
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_INPUT_BYTES) throw new Error('Tool input exceeds the 32 KB limit.');
  return value as Record<string, unknown>;
}
function chartId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)) throw new Error('Chart ID is invalid.');
  return value;
}

function chartPatch(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('Chart patch must be an object.');
  }
  const patch = value as Record<string, unknown>;
  const allowed = new Set(['title', 'kind', 'query', 'layout', 'xField', 'yField']);
  const keys = Object.keys(patch);
  if (!keys.length || keys.some((key) => !allowed.has(key))) throw new Error('Chart patch must contain supported chart fields.');
  return patch;
}

function moveValue(value: unknown, fallback: number, field: 'columns' | 'rows' | 'order'): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error(`Chart ${field} must be an integer.`);
  const bounds = field === 'columns' ? [3, 12] : field === 'rows' ? [2, 8] : [0, 100];
  if (value < bounds[0]! || value > bounds[1]!) throw new Error(`Chart ${field} is out of range.`);
  return value;
}
function boundedResult(value: unknown): unknown {
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_OUTPUT_BYTES) throw new Error('Result exceeds the 64 KB response limit. Reduce the query limit.');
  return value;
}

export async function runAgentAction(name: AgentToolName, input: unknown, context: AgentActionContext): Promise<unknown> {
  const args = objectInput(input);
  if (name === 'query_data') {
    const spec = validateQuery(args.query);
    if (spec instanceof Error) throw new Error(spec.message);
    const result = await context.worker.query('agent-query', spec);
    if (!result.ok) throw new Error(result.error);
    return boundedResult({ filteredCount: result.filteredCount, groupBy: result.groupBy, aggregate: result.aggregate, issue: result.issue, groups: result.groups });
  }
  if (name === 'create_chart') {
    if (!args.chart || typeof args.chart !== 'object' || Array.isArray(args.chart)) throw new Error('Chart specification is required.');
    const { id: _ignored, ...chart } = args.chart as NewChartSpec;
    const id = context.charts.create(chart);
    context.changed();
    return { id, status: 'created' };
  }
  if (name === 'update_chart') {
    const id = chartId(args.id);
    const current = context.charts.get(id);
    if (!current) throw new Error('Unknown chart ID.');
    const candidate = validateChartSpec({ ...current, ...chartPatch(args.patch), id });
    if (candidate instanceof Error) throw new Error(candidate.message);
    context.charts.update(id, candidate);
    context.changed();
    return { id, status: 'updated' };
  }
  if (name === 'remove_chart') {
    const id = chartId(args.id);
    if (!context.charts.get(id)) throw new Error('Unknown chart ID.');
    context.charts.remove(id); context.changed();
    return { id, status: 'removed' };
  }
  if (name === 'move_chart') {
    const id = chartId(args.id);
    const chart = context.charts.get(id);
    if (!chart) throw new Error('Unknown chart ID.');
    const columns = moveValue(args.columns, chart.layout.columns, 'columns');
    const rows = moveValue(args.rows, chart.layout.rows, 'rows');
    const order = moveValue(args.order, chart.layout.order, 'order');
    context.charts.move(id, { columns, rows, order });
    context.changed();
    return { id, status: 'moved', layout: context.charts.get(id)?.layout };
  }
  throw new Error('Unsupported tool.');
}
