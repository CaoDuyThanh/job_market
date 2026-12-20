import type { LoadResult } from './load';

type WorkerLike = Pick<Worker, 'postMessage' | 'addEventListener' | 'removeEventListener' | 'terminate'>;
type WorkerMessage = { type?: string; requestId?: number; result?: LoadResult };

export class CsvLoadWorkerClient {
  private nextId = 0;
  private readonly pending = new Map<number, (result: LoadResult) => void>();
  private readonly onMessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message?.type !== 'loaded' || !Number.isSafeInteger(message.requestId) || !message.result) return;
    const resolve = this.pending.get(message.requestId as number);
    if (!resolve) return;
    this.pending.delete(message.requestId as number); resolve(message.result);
  };
  private readonly onError = () => {
    for (const resolve of this.pending.values()) resolve({ ok: false, jobs: [], issues: [], duplicateCount: 0, error: 'CSV worker failed. Reload the page and try again.' });
    this.pending.clear();
  };

  constructor(private readonly worker: WorkerLike) {
    worker.addEventListener('message', this.onMessage);
    worker.addEventListener('error', this.onError);
  }

  load(url: URL): Promise<LoadResult> {
    const requestId = ++this.nextId;
    return new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      this.worker.postMessage({ type: 'load', requestId, url: url.toString() });
    });
  }

  destroy(): void {
    this.worker.removeEventListener('message', this.onMessage);
    this.worker.removeEventListener('error', this.onError);
    this.worker.terminate();
    for (const resolve of this.pending.values()) resolve({ ok: false, jobs: [], issues: [], duplicateCount: 0, error: 'CSV worker was closed.' });
    this.pending.clear();
  }
}
