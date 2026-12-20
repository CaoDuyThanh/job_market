import { parseJobs, type JobRow, type RowIssue } from './schema';

export type LoadResult = {
  ok: boolean;
  jobs: JobRow[];
  issues: RowIssue[];
  duplicateCount: number;
  error?: string;
};
export const MAX_CSV_BYTES = 25 * 1024 * 1024;

function parseCsv(body: string): LoadResult {
  const result = parseJobs(body);
  if (result.error) return { ok: false, ...result, error: result.error };
  const headerIssue = result.issues.find((issue) => ['header', 'empty_csv', 'csv_syntax'].includes(issue.code));
  if (headerIssue) return { ok: false, ...result, error: headerIssue.message };
  return { ok: true, ...result };
}

export function googleSheetCsvUrl(sheetId: string, gid?: string): URL {
  const id = sheetId.trim();
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new Error('Enter a valid public Google Sheet ID.');
  const url = new URL(`https://docs.google.com/spreadsheets/d/${id}/export`);
  url.searchParams.set('format', 'csv');
  if (gid && /^\d+$/.test(gid)) url.searchParams.set('gid', gid);
  return url;
}

export function resolveSheetCsvUrl(input: string): URL {
  let url: URL;
  try { url = new URL(input); }
  catch { throw new Error('Enter a public Google Sheets URL or use the synthetic sample.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.username || url.password) {
    throw new Error('Enter a public Google Sheets URL over HTTPS or use the synthetic sample.');
  }
  const gid = url.searchParams.get('gid') ?? new URLSearchParams(url.hash.replace(/^#/, '')).get('gid') ?? undefined;
  const published = /^\/spreadsheets\/d\/e\/([A-Za-z0-9_-]{10,})\/(pub|pubhtml)\/?$/.exec(url.pathname);
  if (published) {
    url.pathname = `/spreadsheets/d/e/${published[1]}/pub`;
    url.searchParams.set('output', 'csv');
    if (gid && /^\d+$/.test(gid)) url.searchParams.set('gid', gid);
    url.hash = '';
    return url;
  }
  const match = /^\/spreadsheets\/d\/([A-Za-z0-9_-]{10,})(?:\/|$)/.exec(url.pathname);
  if (!match) throw new Error('Google Sheet URL must identify a spreadsheet tab.');
  if (url.pathname.endsWith('/export') && url.searchParams.get('format') === 'csv') {
    if (gid && !url.searchParams.has('gid') && /^\d+$/.test(gid)) url.searchParams.set('gid', gid);
    url.hash = '';
    return url;
  }
  return googleSheetCsvUrl(match[1], gid);
}

export async function loadJobs(url: URL, fetcher: typeof fetch = fetch): Promise<LoadResult> {
  let target = url;
  if (url.hostname === 'docs.google.com' && url.pathname.startsWith('/spreadsheets/d/')) {
    try { target = resolveSheetCsvUrl(url.toString()); }
    catch (error) { return { ok: false, jobs: [], issues: [], duplicateCount: 0, error: error instanceof Error ? error.message : 'Invalid Google Sheet URL.' }; }
  }
  const pageOrigin = typeof location === 'undefined' ? null : location.origin;
  const sameOrigin = pageOrigin !== null && target.origin === pageOrigin;
  const isGoogleSheet = target.protocol === 'https:' && target.hostname === 'docs.google.com';
  if (!isGoogleSheet && !sameOrigin) {
    return { ok: false, jobs: [], issues: [], duplicateCount: 0, error: 'Use this dashboard’s sample CSV or a public Google Sheets URL over HTTPS.' };
  }
  try {
    const response = await fetcher(target, {
      headers: { Accept: 'text/csv, text/plain;q=0.9' }, cache: 'no-store',
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(30_000) : undefined,
    });
    if (!response.ok) return { ok: false, jobs: [], issues: [], duplicateCount: 0, error: `Data request failed with HTTP ${response.status}. Check that the sheet is public and published as CSV.` };
    const declaredLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_CSV_BYTES) throw new Error('CSV exceeds the 25 MB limit. Reduce the public sheet.');
    const body = await readResponseText(response);
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType.includes('text/html') || /^\s*<!doctype html|^\s*<html/i.test(body)) {
      return { ok: false, jobs: [], issues: [], duplicateCount: 0, error: 'The data URL returned HTML, not CSV. Publish the Google Sheet as CSV and check its access settings.' };
    }
    return parseCsv(body);
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TypeError'
      ? 'The CSV could not be read. Check the public URL, browser CORS access, and connection.'
      : error instanceof Error ? error.message : 'Unknown network error.';
    return { ok: false, jobs: [], issues: [], duplicateCount: 0, error: reason };
  }
}

async function readResponseText(response: Response): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_CSV_BYTES) throw new Error('CSV exceeds the 25 MB limit. Reduce the public sheet.');
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_CSV_BYTES) {
      await reader.cancel();
      throw new Error('CSV exceeds the 25 MB limit. Reduce the public sheet.');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
