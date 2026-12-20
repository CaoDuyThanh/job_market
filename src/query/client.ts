import type { JobRow } from '../data/schema';
import type { RateResult } from '../data/currency';
import type { QueryResponse, QuerySpec } from './types';

type WorkerLike = Pick<Worker, 'postMessage' | 'addEventListener' | 'removeEventListener' | 'terminate'>;
type Pending = { resolve: (value: QueryResponse) => void; queryId?: string };

export class QueryWorkerClient {
  private nextId = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly latestByQuery = new Map<string, number>();
  private readonly onMessage = (event: MessageEvent) => this.receive(event.data);
  constructor(private readonly worker: WorkerLike) { worker.addEventListener('message', this.onMessage); }

  setRows(rows: JobRow[]): Promise<QueryResponse> {
    const requestId = ++this.nextId;
    return new Promise((resolve) => {
      this.pending.set(requestId, { resolve });
      this.worker.postMessage({ type: 'set-rows', requestId, rows });
    });
  }

  setRates(rates: RateResult | null): Promise<QueryResponse> {
    const requestId = ++this.nextId;
    return new Promise((resolve) => {
      this.pending.set(requestId, { resolve });
      this.worker.postMessage({ type: 'set-rates', requestId, rates });
    });
  }

  query(queryId: string, spec: QuerySpec, rates?: RateResult | null): Promise<QueryResponse> {
    const requestId = ++this.nextId;
    const previous = this.latestByQuery.get(queryId);
    if (previous) {
      this.pending.get(previous)?.resolve({ ok: false, error: 'Superseded by a newer chart query.' });
      this.pending.delete(previous);
    }
    this.latestByQuery.set(queryId, requestId);
    return new Promise((resolve) => {
      this.pending.set(requestId, { resolve, queryId });
      this.worker.postMessage({ type: 'query', requestId, queryId, spec, ...(rates !== undefined ? { rates } : {}) });
    });
  }

  destroy(): void {
    this.worker.removeEventListener('message', this.onMessage);
    this.worker.terminate();
    for (const pending of this.pending.values()) pending.resolve({ ok: false, error: 'Query worker was closed.' });
    this.pending.clear();
    this.latestByQuery.clear();
  }

  private receive(message: { type?: string; requestId?: number; queryId?: string; count?: number; result?: QueryResponse }): void {
    if (!Number.isSafeInteger(message?.requestId)) return;
    const id = message.requestId as number;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    if (pending.queryId && this.latestByQuery.get(pending.queryId) !== id) return;
    if (message.type === 'rows-ready' || message.type === 'rates-ready') pending.resolve({ ok: true, groups: [], filteredCount: message.count ?? 0, groupBy: null, aggregate: 'count' });
    else if (message.type === 'query-result' && message.result) pending.resolve(message.result);
    else pending.resolve({ ok: false, error: 'Query worker returned an invalid response.' });
  }
}
