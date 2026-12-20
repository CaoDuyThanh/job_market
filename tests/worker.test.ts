import { describe, expect, it, vi } from 'vitest';
import { QueryWorkerClient } from '../src/query/client';
import type { QuerySpec } from '../src/query/types';

class FakeWorker {
  listeners = new Set<(event: MessageEvent) => void>();
  sent: Array<Record<string, unknown>> = [];
  postMessage(message: Record<string, unknown>) { this.sent.push(message); }
  addEventListener(_type: string, listener: EventListenerOrEventListenerObject) { this.listeners.add(listener as (event: MessageEvent) => void); }
  removeEventListener(_type: string, listener: EventListenerOrEventListenerObject) { this.listeners.delete(listener as (event: MessageEvent) => void); }
  terminate = vi.fn();
  emit(data: Record<string, unknown>) { for (const listener of this.listeners) listener({ data } as MessageEvent); }
}

const spec: QuerySpec = { version: 1, filters: { kind: 'group', logic: 'and', children: [] }, calculatedFields: [], groupBy: null, aggregate: { op: 'count' }, includeUnknown: false, sort: { by: 'value', direction: 'desc' }, limit: 10 };

describe('query worker client', () => {
  it('does not apply an older response after a newer query for the same chart', async () => {
    const worker = new FakeWorker();
    const client = new QueryWorkerClient(worker);
    const oldResult = client.query('chart-a', spec);
    const newResult = client.query('chart-a', spec);
    expect(await oldResult).toMatchObject({ ok: false, error: /Superseded/ });
    const latestId = worker.sent[1].requestId as number;
    worker.emit({ type: 'query-result', requestId: latestId, queryId: 'chart-a', result: { ok: true, groups: [], filteredCount: 0, groupBy: null, aggregate: 'count' } });
    expect(await newResult).toMatchObject({ ok: true, filteredCount: 0 });
    client.destroy();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
