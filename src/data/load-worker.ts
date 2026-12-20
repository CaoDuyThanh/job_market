import { loadJobs } from './load';

type WorkerRequest = { type: 'load'; requestId: number; url: string };
type WorkerResponse = { type: 'loaded'; requestId: number; result: Awaited<ReturnType<typeof loadJobs>> };

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message?.type !== 'load' || !Number.isSafeInteger(message.requestId)) return;
  const result = await loadJobs(new URL(message.url), fetch);
  self.postMessage({ type: 'loaded', requestId: message.requestId, result } satisfies WorkerResponse);
});
