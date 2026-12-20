import { describe, expect, it, vi } from 'vitest';
import { CsvLoadWorkerClient } from '../src/data/load-client';

describe('CSV loading worker client', () => {
  it('loads a URL off the UI thread and resolves the matching response', async () => {
    const listeners = new Map<string, EventListener>();
    const postMessage = vi.fn();
    const worker = {
      postMessage,
      addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name),
      terminate: vi.fn(),
    } as unknown as Worker;
    const client = new CsvLoadWorkerClient(worker);
    const pending = client.load(new URL('https://docs.google.com/spreadsheets/d/synthetic/export?format=csv'));
    expect(postMessage).toHaveBeenCalledWith({ type: 'load', requestId: 1, url: 'https://docs.google.com/spreadsheets/d/synthetic/export?format=csv' });
    const result = { ok: true, jobs: [], issues: [], duplicateCount: 0 };
    listeners.get('message')?.({ data: { type: 'loaded', requestId: 1, result } } as MessageEvent);
    expect(await pending).toEqual(result);
    client.destroy();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('fails pending work on worker errors and on close', async () => {
    const listeners = new Map<string, EventListener>();
    const worker = { postMessage: vi.fn(), addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener), removeEventListener: (name: string) => listeners.delete(name), terminate: vi.fn() } as unknown as Worker;
    const client = new CsvLoadWorkerClient(worker);
    const broken = client.load(new URL('https://example.test/jobs.csv'));
    listeners.get('error')?.({} as ErrorEvent);
    expect(await broken).toMatchObject({ ok: false, error: /CSV worker failed/ });
    const closed = client.load(new URL('https://example.test/jobs.csv'));
    client.destroy();
    expect(await closed).toMatchObject({ ok: false, error: /worker was closed/ });
  });
});
