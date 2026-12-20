import { CsvLoadWorkerClient } from './data/load-client';
import { getRates } from './data/currency';
import { countInvalidIssues } from './data/schema';
import { QueryWorkerClient } from './query/client';
import { JobDashboard } from './ui/dashboard';
import './ui/styles.css';
import { loadErrorMessage } from './ui/i18n';
import { initializeAnalytics } from './analytics';
import type { LoadResult } from './data/load';

initializeAnalytics(import.meta.env.VITE_GA_MEASUREMENT_ID);

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Dashboard root element is missing.');
const worker = new QueryWorkerClient(new Worker(new URL('./query/worker.ts', import.meta.url), { type: 'module' }));
const loader = new CsvLoadWorkerClient(new Worker(new URL('./data/load-worker.ts', import.meta.url), { type: 'module' }));
const sampleUrl = new URL(`${import.meta.env.BASE_URL}sample-jobs.csv`, window.location.href);
const configuredSheet = import.meta.env.VITE_GOOGLE_SHEET_URL?.trim();
const useLocalData = import.meta.env.DEV && import.meta.env.VITE_USE_LOCAL_CSV === '1';
const dataStatus = useLocalData ? 'localStatus' : configuredSheet ? 'sheetStatus' : 'sampleStatus';
async function loadConfigured(): Promise<LoadResult> {
  try {
    const url = useLocalData ? new URL('/__local_jobs.csv', window.location.origin) : configuredSheet ? new URL(configuredSheet) : sampleUrl;
    return await loader.load(url);
  } catch {
    return { ok: false, jobs: [], issues: [], duplicateCount: 0, error: 'Enter a public Google Sheets URL or use the synthetic sample.' };
  }
}
const initial = await loadConfigured();
const rateCache = new Map<string, ReturnType<typeof getRates>>();
const ratesForCurrency = (currency: string) => {
  const key = currency.toUpperCase();
  let request = rateCache.get(key);
  if (!request) { request = getRates(key); rateCache.set(key, request); }
  return request;
};
const dashboard = new JobDashboard({
  root, worker, initialRows: initial.jobs, dataStatus,
  invalidCount: countInvalidIssues(initial.issues), duplicateCount: initial.duplicateCount,
  ratesForCurrency,
  reload: async () => {
    dashboard.setLoading(true);
    applyResult(await loadConfigured());
  },
});

function applyResult(result: LoadResult): void {
  if (!root) return;
  root.querySelector('.global-error')?.remove();
  if (!result.ok) { dashboard.setLoading(false); const error = result.error ?? 'Data load failed.'; root.dataset.error = error; const notice = document.createElement('p'); notice.className = 'global-error'; notice.setAttribute('role', 'alert'); notice.textContent = loadErrorMessage(error, document.documentElement.lang === 'vi' ? 'vi' : 'en', Boolean(configuredSheet) || useLocalData); notice.title = notice.textContent; root.prepend(notice); return; }
  delete root.dataset.error;
  dashboard.setData(result.jobs, dataStatus, countInvalidIssues(result.issues), result.duplicateCount);
}

if (!initial.ok) applyResult(initial);

window.addEventListener('pagehide', () => { loader.destroy(); dashboard.destroy(); }, { once: true });
