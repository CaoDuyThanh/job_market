import { describe, expect, it, vi } from 'vitest';
import { runAgentAction, type AgentActionContext } from '../src/agent/actions';
import { registerWebMcp } from '../src/agent/webmcp';
import { DashboardChartState } from '../src/charts/state';
import { defaultCharts } from '../src/charts/templates';

function context(): AgentActionContext {
  const charts = new DashboardChartState();
  for (const chart of defaultCharts()) charts.create(chart);
  return { charts, worker: { query: vi.fn().mockResolvedValue({ ok: true, groups: [{ key: 'IT', label: 'IT', value: 2, jobCount: 2, sampleSize: 2 }], filteredCount: 2, groupBy: 'market', aggregate: 'count' }) } as unknown as AgentActionContext['worker'], changed: vi.fn() };
}

describe('browser agent actions', () => {
  it('returns aggregates only and rejects invalid query input', async () => {
    const ctx = context();
    const result = await runAgentAction('query_data', { query: defaultCharts()[0]!.query }, ctx);
    expect(result).toMatchObject({ filteredCount: 2, groups: [{ label: 'IT', jobCount: 2 }] });
    expect(JSON.stringify(result)).not.toMatch(/publicId|title|company/);
    await expect(runAgentAction('query_data', { query: { unsafe: 'javascript:alert(1)' } }, ctx)).rejects.toThrow();
  });

  it('creates, updates, moves, and removes only validated existing charts', async () => {
    const ctx = context();
    const chart = { ...defaultCharts()[0]!, id: undefined, title: 'Agent created chart' };
    const created = await runAgentAction('create_chart', { chart }, ctx) as { id: string };
    expect(ctx.charts.get(created.id)?.title).toBe('Agent created chart');
    await runAgentAction('update_chart', { id: 'default-full-time', patch: { title: 'Updated chart' } }, ctx);
    expect(ctx.charts.get('default-full-time')?.title).toBe('Updated chart');
    await runAgentAction('move_chart', { id: 'default-full-time', columns: 9, rows: 4, order: 3 }, ctx);
    expect(ctx.charts.get('default-full-time')?.layout).toMatchObject({ columns: 9, rows: 4, order: 3 });
    await runAgentAction('remove_chart', { id: created.id }, ctx);
    expect(ctx.charts.get(created.id)).toBeUndefined();
    await expect(runAgentAction('remove_chart', { id: 'missing' }, ctx)).rejects.toThrow('Unknown chart ID');
    expect(ctx.changed).toHaveBeenCalledTimes(4);
  });

  it('bounds input and feature-detects WebMCP', async () => {
    const ctx = context();
    await expect(runAgentAction('remove_chart', { id: 'a', extra: 'x'.repeat(32_100) }, ctx)).rejects.toThrow(/32 KB/);
    const unsupported = await registerWebMcp(ctx, {} as Document, {} as Navigator);
    expect(unsupported.supported).toBe(false);
    const definitions = new Map<string, { execute: (input: unknown) => Promise<unknown> }>();
    const doc = { modelContext: { registerTool: (tool: { name: string; execute: (input: unknown) => Promise<unknown> }) => { definitions.set(tool.name, tool); } } } as unknown as Document;
    const supported = await registerWebMcp(ctx, doc, {} as Navigator);
    expect(supported.supported).toBe(true);
    expect(definitions.size).toBe(5);
    await expect(definitions.get('remove_chart')!.execute({ id: 'not-known' })).rejects.toThrow(/Unknown chart ID/);
    supported.dispose();
  });

  it('rejects malformed chart patches and non-numeric or out-of-range moves without changing state', async () => {
    const ctx = context();
    const original = ctx.charts.get('default-full-time');

    await expect(runAgentAction('update_chart', { id: 'default-full-time', patch: null }, ctx)).rejects.toThrow(/patch must be an object/i);
    await expect(runAgentAction('update_chart', { id: 'default-full-time', patch: { typo: 'ignored' } }, ctx)).rejects.toThrow(/supported chart fields/i);
    await expect(runAgentAction('update_chart', { id: 'default-full-time', patch: {} }, ctx)).rejects.toThrow(/supported chart fields/i);
    await expect(runAgentAction('move_chart', { id: 'default-full-time', columns: '9' }, ctx)).rejects.toThrow(/columns must be an integer/i);
    await expect(runAgentAction('move_chart', { id: 'default-full-time', order: 101 }, ctx)).rejects.toThrow(/order is out of range/i);

    expect(ctx.charts.get('default-full-time')).toEqual(original);
    expect(ctx.changed).not.toHaveBeenCalled();
  });

  it('limits aggregate tool response size', async () => {
    const ctx = context();
    vi.mocked(ctx.worker.query).mockResolvedValue({ ok: true, groups: Array.from({ length: 1_000 }, () => ({ key: 'k', label: 'x'.repeat(100), value: 1, jobCount: 1, sampleSize: 1 })), filteredCount: 1_000, groupBy: 'skills', aggregate: 'count' });
    await expect(runAgentAction('query_data', { query: defaultCharts()[0]!.query }, ctx)).rejects.toThrow(/64 KB/);
  });
});
