import type { JobRow, Location } from '../data/schema';
import type { RateResult } from '../data/currency';
import { comparePayRows } from '../data/pay';
import { evaluateExpression, parseExpression, type Expression } from './expression';
import { ValidationError, validateQuery } from './validate';
import type { FilterCondition, FilterNode, QueryGroup, QueryResponse, QuerySpec } from './types';

type Bucket = { key: string; label: string; labelKey?: QueryGroup['labelKey']; jobs: Set<string>; values: number[]; samples: Array<{ id: string; value: number }> };

function jobKey(row: JobRow): string { return `${row.source}\u0000${row.publicId}`; }
function locationLabel(location: Location): string {
  return location.city && location.country ? `${location.city} · ${location.country}` : location.city ?? location.country ?? 'Unknown';
}
function isUnknown(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0 || value.every(isUnknown);
  return typeof value === 'string' && value.trim().toLowerCase() === 'unknown';
}

function fieldValues(row: JobRow, field: string, numericOverride?: Record<string, number | null>): unknown[] {
  if ((field === 'payMin' || field === 'payMax') && numericOverride && Object.hasOwn(numericOverride, field)) return [numericOverride[field]];
  if (field === 'locations') return [...new Map(row.locations.map((location) => [JSON.stringify(location), locationLabel(location)])).values()];
  if (field === 'locations.country') return [...new Set(row.locations.map((location) => location.country).filter((value): value is string => !!value))];
  if (field === 'locations.city') return [...new Set(row.locations.map((location) => location.city).filter((value): value is string => !!value))];
  const value = (row as unknown as Record<string, unknown>)[field];
  return Array.isArray(value) ? [...new Set(value)] : [value];
}

function compareValue(actual: unknown, expected: string | number): boolean {
  if (typeof actual === 'number' && typeof expected === 'number') return actual === expected;
  return typeof actual === 'string' && String(expected).toLocaleLowerCase() === actual.toLocaleLowerCase();
}

function matchesCondition(row: JobRow, condition: FilterCondition, numericOverride?: Record<string, number | null>): boolean {
  const values = fieldValues(row, condition.field, numericOverride);
  if (condition.op === 'isUnknown') return values.every(isUnknown);
  if (condition.op === 'isKnown') return values.some((value) => !isUnknown(value));
  const expected = condition.value;
  if (condition.op === 'oneOf' && Array.isArray(expected)) return values.some((value) => expected.some((candidate) => compareValue(value, candidate)));
  if (condition.op === 'contains' && typeof expected === 'string') return values.some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(expected.toLocaleLowerCase()));
  if (condition.op === 'equals') return values.some((value) => compareValue(value, expected as string | number));
  if (condition.op === 'notEquals') return values.length > 0 && values.every((value) => !compareValue(value, expected as string | number));
  const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (condition.op === 'between' && Array.isArray(expected)) return numbers.some((value) => value >= Number(expected[0]) && value <= Number(expected[1]));
  if (typeof expected !== 'number') return false;
  return numbers.some((value) => condition.op === 'gt' ? value > expected
    : condition.op === 'gte' ? value >= expected
      : condition.op === 'lt' ? value < expected
        : condition.op === 'lte' ? value <= expected : false);
}

function matches(row: JobRow, node: FilterNode, numericOverride?: Record<string, number | null>): boolean {
  if (node.kind === 'condition') return matchesCondition(row, node, numericOverride);
  if (node.logic === 'and') return node.children.every((child) => matches(row, child, numericOverride));
  return node.children.some((child) => matches(row, child, numericOverride));
}

function numericBaseValues(row: JobRow, payValues?: Record<string, number | null>): Record<string, number | null> {
  return { payMin: payValues && Object.hasOwn(payValues, 'payMin') ? payValues.payMin : row.payMin,
    payMax: payValues && Object.hasOwn(payValues, 'payMax') ? payValues.payMax : row.payMax,
    experienceMinYears: row.experienceMinYears, experienceMaxYears: row.experienceMaxYears };
}

function uniqueRows(rows: JobRow[]): JobRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = jobKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function groupValues(row: JobRow, groupBy: string | null, includeUnknown: boolean, calculations: Record<string, number | null>): Array<{ key: string; label: string; labelKey?: QueryGroup['labelKey'] }> {
  if (groupBy === null) return [{ key: '__all__', label: 'All jobs', labelKey: 'allJobs' }];
  const raw: unknown[] = Object.hasOwn(calculations, groupBy)
    || groupBy === 'payMin' || groupBy === 'payMax'
    ? [calculations[groupBy]]
    : fieldValues(row, groupBy);
  const values = new Map<string, { label: string; labelKey?: QueryGroup['labelKey'] }>();
  for (const value of raw) {
    if (isUnknown(value)) {
      if (includeUnknown) values.set('unknown', { label: 'Unknown', labelKey: 'unknown' });
    } else if (groupBy === 'locations') {
      const pair = row.locations.find((location) => locationLabel(location) === value);
      if (pair) values.set(JSON.stringify(pair), { label: locationLabel(pair) });
    } else {
      const label = typeof value === 'number' ? String(value) : String(value).trim();
      if (label) values.set(label.toLocaleLowerCase(), { label });
    }
  }
  return [...values.entries()].map(([key, value]) => ({ key, ...value }));
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function makeDistribution(buckets: Bucket[], bins: number): QueryGroup[] {
  const output: QueryGroup[] = [];
  for (const bucket of buckets) {
    const values = bucket.samples.map((sample) => sample.value);
    if (!values.length) continue;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const width = max === min ? 1 : (max - min) / bins;
    const binJobs = Array.from({ length: bins }, () => new Set<string>());
    for (const sample of bucket.samples) {
      const index = Math.min(bins - 1, Math.floor((sample.value - min) / width));
      binJobs[index].add(sample.id);
    }
    for (let index = 0; index < bins; index += 1) {
      if (!binJobs[index].size) continue;
      const lower = min + width * index;
      const upper = index === bins - 1 ? max : min + width * (index + 1);
      output.push({ key: `${bucket.key}:${index}`, label: `${bucket.label} · ${lower.toFixed(0)}–${upper.toFixed(0)}`,
        value: binJobs[index].size, jobCount: binJobs[index].size, sampleSize: binJobs[index].size });
    }
  }
  return output;
}

export function executeQuery(rows: JobRow[], input: unknown, rates: RateResult | null = null): QueryResponse {
  const validated = validateQuery(input);
  if (validated instanceof ValidationError) return { ok: false, error: validated.message };
  const spec: QuerySpec = validated;
  const expressions = new Map<string, Expression>();
  for (const calculation of spec.calculatedFields) {
    const parsed = parseExpression(calculation.expression);
    if (parsed instanceof Error) return { ok: false, error: parsed.message };
    expressions.set(calculation.name, parsed);
  }
  const unique = uniqueRows(rows);
  const payValuesByJob = new Map<string, Record<string, number | null>>();
  let payWarning: string | undefined;
  if (spec.payProfile) {
    const minimums = comparePayRows(unique, spec.payProfile, rates, Date.now(), 'payMin');
    const maximums = comparePayRows(unique, spec.payProfile, rates, Date.now(), 'payMax');
    if (!minimums.ok || !maximums.ok) return { ok: false, error: !minimums.ok ? minimums.error : !maximums.ok ? maximums.error : 'Invalid pay profile.' };
    const warnings = [minimums.warning, maximums.warning, spec.payProfile.convert && !rates?.ok ? rates?.error ?? 'Exchange rates unavailable; incompatible currencies are excluded.' : undefined].filter(Boolean);
    if (warnings.length) payWarning = [...new Set(warnings)].join(' ');
    for (const item of minimums.values) payValuesByJob.set(`${item.source}\u0000${item.publicId}`, { ...(payValuesByJob.get(`${item.source}\u0000${item.publicId}`) ?? {}), payMin: item.value });
    for (const item of maximums.values) payValuesByJob.set(`${item.source}\u0000${item.publicId}`, { ...(payValuesByJob.get(`${item.source}\u0000${item.publicId}`) ?? {}), payMax: item.value });
  }
  const eligible = spec.payProfile ? unique.filter((row) => payValuesByJob.has(jobKey(row))) : unique;
  const filtered = eligible.filter((row) => matches(row, spec.filters, payValuesByJob.get(jobKey(row))));
  const buckets = new Map<string, Bucket>();
  for (const row of filtered) {
    const numeric = numericBaseValues(row, payValuesByJob.get(jobKey(row)));
    for (const [name, expression] of expressions) numeric[name] = evaluateExpression(expression, numeric);
    for (const group of groupValues(row, spec.groupBy, spec.includeUnknown, numeric)) {
      const bucketKey = group.key;
      const bucket = buckets.get(bucketKey) ?? { ...group, jobs: new Set<string>(), values: [], samples: [] };
      const id = jobKey(row);
      if (!bucket.jobs.has(id)) {
        bucket.jobs.add(id);
        if (spec.aggregate.op !== 'count' && spec.aggregate.op !== 'percentage' && spec.aggregate.op !== 'distribution') {
          const value = numeric[spec.aggregate.field ?? ''];
          if (typeof value === 'number' && Number.isFinite(value)) bucket.values.push(value);
        }
        if (spec.aggregate.op === 'distribution') {
          const value = numeric[spec.aggregate.field ?? ''];
          if (typeof value === 'number' && Number.isFinite(value)) {
            bucket.values.push(value);
            bucket.samples.push({ id, value });
          }
        }
      }
      buckets.set(bucketKey, bucket);
    }
  }
  if (spec.groupBy === null && filtered.length === 0) buckets.set('__all__', { key: '__all__', label: 'All jobs', labelKey: 'allJobs', jobs: new Set(), values: [], samples: [] });
  let groups: QueryGroup[];
  if (spec.aggregate.op === 'distribution') {
    groups = makeDistribution([...buckets.values()], spec.aggregate.bins ?? 8);
  } else {
    const total = filtered.length;
    groups = [...buckets.values()].map((bucket) => {
      const jobCount = bucket.jobs.size;
      const sampleSize = ['average', 'median', 'min', 'max'].includes(spec.aggregate.op) ? bucket.values.length : jobCount;
      const value = spec.aggregate.op === 'count' ? jobCount
        : spec.aggregate.op === 'percentage' ? total === 0 ? 0 : (jobCount / total) * 100
          : spec.aggregate.op === 'average' ? sampleSize ? bucket.values.reduce((sum, item) => sum + item, 0) / sampleSize : null
            : spec.aggregate.op === 'median' ? median(bucket.values)
              : spec.aggregate.op === 'min' ? sampleSize ? Math.min(...bucket.values) : null
                : sampleSize ? Math.max(...bucket.values) : null;
      return { key: bucket.key, label: bucket.label, ...(bucket.labelKey ? { labelKey: bucket.labelKey } : {}), value, jobCount, sampleSize };
    });
  }
  const direction = spec.sort.direction === 'asc' ? 1 : -1;
  groups.sort((a, b) => spec.sort.by === 'label'
    ? a.label.localeCompare(b.label) * direction
    : ((a.value ?? -Infinity) - (b.value ?? -Infinity)) * direction || a.label.localeCompare(b.label));
  const issue = [
    groups.length === 0 ? 'No matching jobs. Adjust this chart’s filters or include unknown categories.' : undefined,
    groups.length > 0 && groups.every((group) => group.value === null) ? 'No numeric values are available for this aggregate.' : undefined,
    payWarning,
  ].filter((part): part is string => typeof part === 'string').join(' ') || undefined;
  return { ok: true, groups: groups.slice(0, spec.limit), filteredCount: filtered.length, ...(issue ? { issue } : {}), groupBy: spec.groupBy, aggregate: spec.aggregate.op, ...(spec.aggregate.field ? { field: spec.aggregate.field } : {}),
    ...(spec.payProfile?.convert && rates?.ok ? { fxInfo: { source: rates.source, date: rates.date ?? 'unknown', base: rates.base } } : {}) };
}
