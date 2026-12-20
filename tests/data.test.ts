import { describe, expect, it, vi } from 'vitest';
import { countInvalidIssues, MAX_JOB_ROWS, parseJobs } from '../src/data/schema';
import { loadJobs, MAX_CSV_BYTES, resolveSheetCsvUrl } from '../src/data/load';
import { loadErrorMessage, translate } from '../src/ui/i18n';

const header = 'public_id,source,market,role_categories,skills,locations,work_arrangement,employment_type,seniority,experience_min_years,experience_max_years,posted_at,expires_at,last_observed_at,status,pay_type,pay_min,pay_max,currency,pay_period,gross_net';
const valid = (overrides: Record<string, string> = {}) => {
  const row: Record<string, string> = {
    public_id: 'anon-001', source: 'sample', market: 'IT',
    role_categories: '["Backend engineer"]', skills: '["Go","PostgreSQL"]',
    locations: '[{"country":"VN","city":"Hà Nội"}]',
    work_arrangement: 'remote', employment_type: 'full_time', seniority: 'mid',
    experience_min_years: '2', experience_max_years: '4', posted_at: '2026-11-01',
    expires_at: '', last_observed_at: '2026-11-08', status: 'open', pay_type: 'salary',
    pay_min: '', pay_max: '3200', currency: 'USD', pay_period: 'month', gross_net: 'unknown',
    ...overrides,
  };
  return Object.values(row).map((value) => `"${value.replaceAll('"', '""')}"`).join(',');
};

describe('parseJobs', () => {
  it('preserves approved job statuses and maps open to active', () => {
    const rows = ['active', 'closed', 'expired', '', 'open'].map((status, index) =>
      valid({ public_id: `status-${index}`, status }),
    );
    const { jobs, issues } = parseJobs(`${header}\n${rows.join('\n')}`);
    expect(issues).toEqual([]);
    expect(jobs.map((job) => job.status)).toEqual(['active', 'closed', 'expired', 'unknown', 'active']);
  });
  it('continues rejecting unsupported job statuses', () => {
    const { jobs, issues } = parseJobs(`${header}\n${valid({ status: 'paused' })}`);
    expect(jobs).toHaveLength(0);
    expect(issues.map((issue) => issue.code)).toContain('status');
  });
  it('parses quoted UTF-8, JSON arrays, and paired country/city values', () => {
    const { jobs, issues } = parseJobs(`${header}\n${valid({ skills: '["Go","C#"]', locations: '[{"country":"VN","city":"Hồ Chí Minh"}]' })}`);
    expect(issues).toEqual([]);
    expect(jobs[0].skills).toEqual(['Go', 'C#']);
    expect(jobs[0].locations).toEqual([{ country: 'VN', city: 'Hồ Chí Minh' }]);
  });

  it('keeps blank scalar values unknown and never coerces them to zero', () => {
    const { jobs } = parseJobs(`${header}\n${valid({ pay_min: '', experience_min_years: '', expires_at: '' })}`);
    expect(jobs[0].payMin).toBeNull();
    expect(jobs[0].experienceMinYears).toBeNull();
    expect(jobs[0].expiresAt).toBeNull();
  });

  it('rejects malformed JSON arrays and malformed scalar values visibly', () => {
    const { jobs, issues } = parseJobs(`${header}\n${valid({ skills: '["Go"', pay_min: '-12' })}`);
    expect(jobs).toHaveLength(0);
    expect(issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['array_json', 'negative_pay']));
  });

  it('skips duplicate source/public ID pairs but accepts same pseudonym from another source', () => {
    const first = valid();
    const duplicate = valid({ market: 'changed' });
    const otherSource = valid({ source: 'other' });
    const result = parseJobs(`${header}\n${first}\n${duplicate}\n${otherSource}`);
    expect(result.jobs).toHaveLength(2);
    expect(result.issues.filter((issue) => issue.code === 'duplicate_id')).toHaveLength(1);
  });

  it('rejects HTML responses masquerading as CSV and reports HTTP errors', async () => {
    const htmlFetcher = vi.fn(async () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } }));
    const html = await loadJobs(new URL('https://docs.google.com/synthetic/export'), htmlFetcher as typeof fetch);
    expect(html.ok).toBe(false);
    expect(html.error).toMatch(/HTML|CSV/i);

    const failedFetcher = vi.fn(async () => new Response('quota', { status: 429 }));
    const failed = await loadJobs(new URL('https://docs.google.com/synthetic/export'), failedFetcher as typeof fetch);
    expect(failed.ok).toBe(false);
    expect(failed.error).toMatch(/429/);
  });

  it('normalizes a public Google Sheet edit URL into its CSV endpoint', () => {
    const result = resolveSheetCsvUrl('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/edit?gid=42');
    expect(result.origin).toBe('https://docs.google.com');
    expect(result.pathname).toBe('/spreadsheets/d/Abcdefghijklmnop12345/export');
    expect(result.searchParams.get('format')).toBe('csv');
    expect(result.searchParams.get('gid')).toBe('42');
    expect(() => resolveSheetCsvUrl('file:///etc/passwd')).toThrow(/public Google Sheets/);
  });

  it('normalizes share, export, and published URLs while preserving tab IDs', () => {
    const id = 'Abcdefghijklmnop12345';
    const share = resolveSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing&gid=42`);
    expect(share.pathname).toBe(`/spreadsheets/d/${id}/export`);
    expect(share.searchParams.get('format')).toBe('csv');
    expect(share.searchParams.get('gid')).toBe('42');
    const hashTab = resolveSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=13`);
    expect(hashTab.searchParams.get('gid')).toBe('13');

    const exportUrl = resolveSheetCsvUrl(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=17`);
    expect(exportUrl.pathname).toBe(`/spreadsheets/d/${id}/export`);
    expect(exportUrl.searchParams.get('gid')).toBe('17');

    const published = resolveSheetCsvUrl('https://docs.google.com/spreadsheets/d/e/2PACX-synthetic-public-id/pubhtml?gid=88&single=true');
    expect(published.pathname).toBe('/spreadsheets/d/e/2PACX-synthetic-public-id/pub');
    expect(published.searchParams.get('output')).toBe('csv');
    expect(published.searchParams.get('gid')).toBe('88');
    const publishedCsv = resolveSheetCsvUrl('https://docs.google.com/spreadsheets/d/e/2PACX-synthetic-public-id/pub?gid=12');
    expect(publishedCsv.searchParams.get('output')).toBe('csv');
    expect(publishedCsv.searchParams.get('gid')).toBe('12');
  });

  it('returns actionable mocked network/schema failures and counts duplicate or invalid rows', async () => {
    const network = await loadJobs(new URL('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/edit'), vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch);
    expect(network.ok).toBe(false);
    expect(network.error).toMatch(/CORS|connection/i);

    const badHeader = await loadJobs(new URL('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/export?format=csv'), vi.fn(async () => new Response('wrong,headers', { headers: { 'content-type': 'text/csv' } })) as typeof fetch);
    expect(badHeader.ok).toBe(false);
    expect(badHeader.error).toMatch(/documented.*schema/i);

    const duplicateCsv = `${header}\n${valid({ public_id: 'same' })}\n${valid({ public_id: 'same' })}\n${valid({ public_id: 'bad', status: 'paused' })}`;
    const loaded = await loadJobs(new URL('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/export?format=csv'), vi.fn(async () => new Response(duplicateCsv, { headers: { 'content-type': 'text/csv' } })) as typeof fetch);
    expect(loaded.ok).toBe(true);
    expect(loaded.jobs).toHaveLength(1);
    expect(loaded.duplicateCount).toBe(1);
    expect(loaded.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['duplicate_id', 'status']));
    expect(countInvalidIssues(loaded.issues)).toBe(1);
  });

  it('shows specific localized messages for malformed public CSV responses', () => {
    expect(loadErrorMessage('CSV header must match the documented 21-column schema exactly.', 'en')).toMatch(/documented schema/i);
    expect(loadErrorMessage('The data URL returned HTML, not CSV.', 'vi')).toMatch(/HTML.*CSV/i);
    expect(loadErrorMessage('The CSV could not be read. Check browser CORS.', 'en')).toMatch(/CORS/i);
  });

  it('gives fixed-source visitors retry guidance and localizes builder validation summaries', () => {
    expect(loadErrorMessage('Enter a public Google Sheets URL or use the synthetic sample.', 'en', true)).toMatch(/configured data source.*Refresh/i);
    expect(loadErrorMessage('The request failed with HTTP 503.', 'vi', true)).toMatch(/Làm mới.*quản trị viên/i);
    expect(loadErrorMessage('Enter a public Google Sheets URL or use the synthetic sample.', 'en', true)).not.toMatch(/enter a.*URL|synthetic sample/i);
    expect(translate('vi', 'chartValidationSummary')).toContain('thử lưu lại');
  });

  it('fetches a public edit URL as its CSV endpoint and bounds response size', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      expect(new URL(String(input)).searchParams.get('gid')).toBe('42');
      return new Response(`${header}\n${valid()}`, { headers: { 'content-type': 'text/csv' } });
    });
    const loaded = await loadJobs(new URL('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/edit?gid=42'), fetcher as typeof fetch);
    expect(loaded.ok).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();

    const large = await loadJobs(new URL('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/export?format=csv'), vi.fn(async () => new Response('', { headers: { 'content-length': String(MAX_CSV_BYTES + 1) } })) as typeof fetch);
    expect(large.ok).toBe(false);
    expect(large.error).toMatch(/25 MB/);

    const minimal = Array(21).fill(''); minimal[0] = 'synthetic'; minimal[1] = 'sample'; minimal[2] = 'IT';
    const rowOverflow = `${header}\n${Array(MAX_JOB_ROWS + 1).fill(minimal.join(',')).join('\n')}`;
    const rowLimited = await loadJobs(new URL('https://docs.google.com/spreadsheets/d/Abcdefghijklmnop12345/export?format=csv'), vi.fn(async () => new Response(rowOverflow)) as typeof fetch);
    expect(rowLimited.ok).toBe(false);
    expect(rowLimited.error).toMatch(/100,000 job rows/);
  });

  it('rejects more than the supported row count and bounds reported issues', () => {
    const minimal = Array(21).fill(''); minimal[0] = 'synthetic'; minimal[1] = 'sample'; minimal[2] = 'IT';
    const tooMany = parseJobs(`${header}\n${Array(MAX_JOB_ROWS + 1).fill(minimal.join(',')).join('\n')}`);
    expect(tooMany.issues[0]?.code).toBe('row_limit');
    expect(tooMany.jobs).toHaveLength(0);

    const manyInvalid = parseJobs(`${header}\n${Array(2_000).fill('too,few,columns').join('\n')}`);
    expect(manyInvalid.issues.length).toBeLessThanOrEqual(500);
    expect(manyInvalid.issues.at(-1)?.code).toBe('issue_limit');
  });

  it('bounds JSON array size and item count', () => {
    const oversized = JSON.stringify(Array(101).fill('skill'));
    const result = parseJobs(`${header}\n${valid({ skills: oversized })}`);
    expect(result.jobs).toHaveLength(0);
    expect(result.issues.map((issue) => issue.code)).toContain('array_limit');
  });
});
