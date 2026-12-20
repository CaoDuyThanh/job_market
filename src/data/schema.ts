export const CSV_COLUMNS = [
  'public_id', 'source', 'market', 'role_categories', 'skills', 'locations',
  'work_arrangement', 'employment_type', 'seniority', 'experience_min_years',
  'experience_max_years', 'posted_at', 'expires_at', 'last_observed_at', 'status',
  'pay_type', 'pay_min', 'pay_max', 'currency', 'pay_period', 'gross_net',
] as const;
export const MAX_JOB_ROWS = 100_000;
export const MAX_ROW_ISSUES = 500;
export const MAX_ARRAY_ITEMS = 100;
export const MAX_ARRAY_CELL_CHARS = 65_536;

export type Location = { country: string | null; city: string | null };
export type JobRow = {
  publicId: string;
  source: string;
  market: string;
  roleCategories: string[];
  skills: string[];
  locations: Location[];
  workArrangement: string | null;
  employmentType: string | null;
  seniority: string | null;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  postedAt: string | null;
  expiresAt: string | null;
  lastObservedAt: string | null;
  status: 'active' | 'closed' | 'expired' | 'unknown';
  payType: string | null;
  payMin: number | null;
  payMax: number | null;
  currency: string | null;
  payPeriod: string | null;
  grossNet: 'gross' | 'net' | 'unknown';
};

export type RowIssue = {
  row: number;
  code: string;
  field?: string;
  message: string;
};

export type ParseJobsResult = { jobs: JobRow[]; issues: RowIssue[]; duplicateCount: number; error?: string };

export function countInvalidIssues(issues: RowIssue[]): number {
  return issues.filter((issue) => issue.code !== 'duplicate_id').length;
}

type CsvRecord = { values: string[]; row: number };
type CsvParse = { records: CsvRecord[]; error?: string; errorCode?: 'csv_syntax' | 'row_limit' };

function parseCsv(input: string, maxRecords: number): CsvParse {
  const records: CsvRecord[] = [];
  let values: string[] = [];
  let value = '';
  let quoted = false;
  let afterQuote = false;
  let record = 1;
  let rowLimitExceeded = false;
  const pushValue = () => { values.push(value); value = ''; afterQuote = false; };
  const pushRecord = () => {
    pushValue();
    if (values.some((part) => part.trim() !== '')) {
      if (records.length >= maxRecords) rowLimitExceeded = true;
      else records.push({ values, row: record });
    }
    values = [];
    record += 1;
  };

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { value += '"'; i += 1; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else value += char;
      continue;
    }
    if (afterQuote && char !== ',' && char !== '\r' && char !== '\n' && char.trim() !== '') {
      return { records, error: `Unexpected character after quoted field at record ${record}.` };
    }
    if (char === '"') {
      if (value !== '') return { records, error: `Unexpected quote in unquoted field at record ${record}.` };
      quoted = true;
    } else if (char === ',') pushValue();
    else if (char === '\n') {
      pushRecord();
      if (rowLimitExceeded) return { records, error: `CSV may contain at most ${MAX_JOB_ROWS.toLocaleString()} job rows.`, errorCode: 'row_limit' };
    }
    else if (char === '\r') {
      if (input[i + 1] === '\n') i += 1;
      pushRecord();
      if (rowLimitExceeded) return { records, error: `CSV may contain at most ${MAX_JOB_ROWS.toLocaleString()} job rows.`, errorCode: 'row_limit' };
    } else value += char;
  }
  if (quoted) return { records, error: `Unterminated quoted field at record ${record}.` };
  if (value !== '' || values.length > 0 || afterQuote) pushRecord();
  if (rowLimitExceeded) return { records, error: `CSV may contain at most ${MAX_JOB_ROWS.toLocaleString()} job rows.`, errorCode: 'row_limit' };
  return { records };
}

function nullableText(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function nullableNumber(value: string | undefined, field: string, row: number, issues: RowIssue[]): number | null {
  const text = value?.trim() ?? '';
  if (!text) return null;
  const number = Number(text);
  if (!Number.isFinite(number)) {
    issues.push({ row, field, code: 'number', message: `${field} must be a finite number or blank.` });
    return null;
  }
  if (number < 0) {
    issues.push({ row, field, code: field.startsWith('pay_') ? 'negative_pay' : 'negative_experience', message: `${field} cannot be negative.` });
    return null;
  }
  return number;
}

function nullableDate(value: string | undefined, field: string, row: number, issues: RowIssue[]): string | null {
  const text = value?.trim() ?? '';
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    issues.push({ row, field, code: 'date', message: `${field} must use YYYY-MM-DD or be blank.` });
    return null;
  }
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== text) {
    issues.push({ row, field, code: 'date', message: `${field} is not a real calendar date.` });
    return null;
  }
  return text;
}

function jsonStringArray(value: string | undefined, field: string, row: number, issues: RowIssue[]): string[] {
  const text = value?.trim() ?? '';
  if (!text) return [];
  if (text.length > MAX_ARRAY_CELL_CHARS) { issues.push({ row, field, code: 'array_size', message: `${field} exceeds the ${MAX_ARRAY_CELL_CHARS}-character limit.` }); return []; }
  let parsed: unknown;
  try { parsed = JSON.parse(text); }
  catch { issues.push({ row, field, code: 'array_json', message: `${field} must be a JSON array of strings.` }); return []; }
  if (!Array.isArray(parsed)) {
    issues.push({ row, field, code: 'array_type', message: `${field} must be a JSON array of strings.` });
    return [];
  }
  if (parsed.length > MAX_ARRAY_ITEMS) {
    issues.push({ row, field, code: 'array_limit', message: `${field} may contain at most ${MAX_ARRAY_ITEMS} items.` });
    return [];
  }
  if (!parsed.every((item) => typeof item === 'string')) {
    issues.push({ row, field, code: 'array_type', message: `${field} must be a JSON array of strings.` });
    return [];
  }
  return [...new Set(parsed.map((item: string) => item.trim()).filter(Boolean))];
}

function jsonLocations(value: string | undefined, row: number, issues: RowIssue[]): Location[] {
  const text = value?.trim() ?? '';
  if (!text) return [];
  if (text.length > MAX_ARRAY_CELL_CHARS) { issues.push({ row, field: 'locations', code: 'array_size', message: `locations exceeds the ${MAX_ARRAY_CELL_CHARS}-character limit.` }); return []; }
  let parsed: unknown;
  try { parsed = JSON.parse(text); }
  catch { issues.push({ row, field: 'locations', code: 'array_json', message: 'locations must be a JSON array of {country, city} objects.' }); return []; }
  if (!Array.isArray(parsed)) {
    issues.push({ row, field: 'locations', code: 'array_type', message: 'locations must be a JSON array of {country, city} objects.' });
    return [];
  }
  if (parsed.length > MAX_ARRAY_ITEMS) {
    issues.push({ row, field: 'locations', code: 'array_limit', message: `locations may contain at most ${MAX_ARRAY_ITEMS} items.` });
    return [];
  }
  const result: Location[] = [];
  for (const [index, item] of parsed.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      issues.push({ row, field: 'locations', code: 'location_type', message: `locations item ${index + 1} must be an object.` });
      continue;
    }
    const location = item as Record<string, unknown>;
    const country = typeof location.country === 'string' ? location.country.trim() : '';
    const city = typeof location.city === 'string' ? location.city.trim() : '';
    if (!country && !city) {
      issues.push({ row, field: 'locations', code: 'location_empty', message: `locations item ${index + 1} needs country or city.` });
      continue;
    }
    result.push({ country: country || null, city: city || null });
  }
  return result;
}

export function parseJobs(csv: string): ParseJobsResult {
  const issues: RowIssue[] = [];
  let omittedIssues = 0;
  const addIssues = (incoming: RowIssue[]) => {
    for (const issue of incoming) {
      if (issues.length < MAX_ROW_ISSUES - 1) issues.push(issue);
      else omittedIssues += 1;
    }
  };
  const parsed = parseCsv(csv.replace(/^\uFEFF/, ''), MAX_JOB_ROWS + 1);
  if (parsed.error) return { jobs: [], issues: [{ row: 1, code: parsed.errorCode ?? 'csv_syntax', message: parsed.error }], duplicateCount: 0, error: parsed.error };
  if (parsed.records.length === 0) return { jobs: [], issues: [{ row: 1, code: 'empty_csv', message: 'The CSV file has no header row.' }], duplicateCount: 0 };
  const headers = parsed.records[0].values.map((item) => item.trim());
  if (headers.length !== CSV_COLUMNS.length || CSV_COLUMNS.some((column, index) => headers[index] !== column)) {
    return { jobs: [], issues: [{ row: 1, code: 'header', message: `CSV header must match the documented ${CSV_COLUMNS.length}-column schema exactly.` }], duplicateCount: 0 };
  }

  const jobs: JobRow[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;
  for (const record of parsed.records.slice(1)) {
    if (record.values.length !== CSV_COLUMNS.length) {
      addIssues([{ row: record.row, code: 'column_count', message: `Expected ${CSV_COLUMNS.length} columns; found ${record.values.length}.` }]);
      continue;
    }
    const raw = Object.fromEntries(CSV_COLUMNS.map((column, index) => [column, record.values[index]])) as Record<typeof CSV_COLUMNS[number], string>;
    const rowIssues: RowIssue[] = [];
    const publicId = raw.public_id.trim();
    const source = raw.source.trim();
    const market = raw.market.trim();
    if (!publicId) rowIssues.push({ row: record.row, field: 'public_id', code: 'required', message: 'public_id is required.' });
    if (!source) rowIssues.push({ row: record.row, field: 'source', code: 'required', message: 'source is required.' });
    if (!market) rowIssues.push({ row: record.row, field: 'market', code: 'required', message: 'market is required.' });
    const experienceMinYears = nullableNumber(raw.experience_min_years, 'experience_min_years', record.row, rowIssues);
    const experienceMaxYears = nullableNumber(raw.experience_max_years, 'experience_max_years', record.row, rowIssues);
    const payMin = nullableNumber(raw.pay_min, 'pay_min', record.row, rowIssues);
    const payMax = nullableNumber(raw.pay_max, 'pay_max', record.row, rowIssues);
    if (experienceMinYears !== null && experienceMaxYears !== null && experienceMinYears > experienceMaxYears) rowIssues.push({ row: record.row, field: 'experience_max_years', code: 'range', message: 'Experience minimum cannot exceed maximum.' });
    if (payMin !== null && payMax !== null && payMin > payMax) rowIssues.push({ row: record.row, field: 'pay_max', code: 'range', message: 'Pay minimum cannot exceed maximum.' });
    const postedAt = nullableDate(raw.posted_at, 'posted_at', record.row, rowIssues);
    const expiresAt = nullableDate(raw.expires_at, 'expires_at', record.row, rowIssues);
    const lastObservedAt = nullableDate(raw.last_observed_at, 'last_observed_at', record.row, rowIssues);
    const currencyText = nullableText(raw.currency)?.toUpperCase() ?? null;
    if (currencyText && !/^[A-Z]{3}$/.test(currencyText)) rowIssues.push({ row: record.row, field: 'currency', code: 'currency', message: 'currency must be a three-letter ISO code or blank.' });
    const inputStatus = (nullableText(raw.status) ?? 'unknown').toLowerCase();
    const statusText = inputStatus === 'open' ? 'active' : inputStatus;
    if (!['active', 'closed', 'expired', 'unknown'].includes(statusText)) rowIssues.push({ row: record.row, field: 'status', code: 'status', message: 'status must be active, closed, expired, open (alias for active), or blank.' });
    const grossNetText = (nullableText(raw.gross_net) ?? 'unknown').toLowerCase();
    if (!['gross', 'net', 'unknown'].includes(grossNetText)) rowIssues.push({ row: record.row, field: 'gross_net', code: 'gross_net', message: 'gross_net must be gross, net, or unknown.' });
    const roleCategories = jsonStringArray(raw.role_categories, 'role_categories', record.row, rowIssues);
    const skills = jsonStringArray(raw.skills, 'skills', record.row, rowIssues);
    const locations = jsonLocations(raw.locations, record.row, rowIssues);
    if (rowIssues.length) { addIssues(rowIssues); continue; }
    const identity = `${source}\u0000${publicId}`;
    if (seen.has(identity)) {
      duplicateCount += 1;
      addIssues([{ row: record.row, field: 'public_id', code: 'duplicate_id', message: 'Duplicate source/public_id pair skipped.' }]);
      continue;
    }
    seen.add(identity);
    jobs.push({
      publicId, source, market, roleCategories, skills, locations,
      workArrangement: nullableText(raw.work_arrangement),
      employmentType: nullableText(raw.employment_type), seniority: nullableText(raw.seniority),
      experienceMinYears, experienceMaxYears, postedAt, expiresAt, lastObservedAt,
      status: statusText as JobRow['status'], payType: nullableText(raw.pay_type), payMin, payMax,
      currency: currencyText, payPeriod: nullableText(raw.pay_period), grossNet: grossNetText as JobRow['grossNet'],
    });
  }
  if (omittedIssues) issues.push({ row: 0, code: 'issue_limit', message: `${omittedIssues.toLocaleString()} additional row issues omitted.` });
  return { jobs, issues, duplicateCount };
}
