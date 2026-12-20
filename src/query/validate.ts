import { parseExpression } from './expression';
import type { FilterNode, FilterOperator, QuerySpec } from './types';

export class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}

export const QUERY_FIELDS = new Set([
  'publicId', 'source', 'market', 'roleCategories', 'skills', 'locations',
  'locations.country', 'locations.city', 'workArrangement', 'employmentType', 'seniority',
  'experienceMinYears', 'experienceMaxYears', 'postedAt', 'expiresAt', 'lastObservedAt',
  'status', 'payType', 'payMin', 'payMax', 'currency', 'payPeriod', 'grossNet',
]);
export const NUMERIC_FIELDS = new Set(['experienceMinYears', 'experienceMaxYears', 'payMin', 'payMax']);
const OPS = new Set(['equals', 'notEquals', 'contains', 'oneOf', 'gt', 'gte', 'lt', 'lte', 'between', 'isUnknown', 'isKnown']);
const CALC_NAME = /^[a-z][a-z0-9_]{0,31}$/;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function validateFilter(input: unknown, depth: number, state: { nodes: number; usesPay: boolean }): FilterNode {
  if (!record(input) || depth > 5 || ++state.nodes > 24) throw new ValidationError('Filter groups are limited to 5 levels and 24 conditions/groups.');
  if (input.kind === 'group') {
    if (input.logic !== 'and' && input.logic !== 'or') throw new ValidationError('Filter logic must be AND or OR.');
    if (!Array.isArray(input.children) || input.children.length > 12) throw new ValidationError('A filter group may contain at most 12 entries.');
    return { kind: 'group', logic: input.logic, children: input.children.map((child) => validateFilter(child, depth + 1, state)) };
  }
  if (input.kind !== 'condition' || typeof input.field !== 'string' || !QUERY_FIELDS.has(input.field)) throw new ValidationError('Filter uses an unsupported field.');
  if (input.field === 'payMin' || input.field === 'payMax') state.usesPay = true;
  if (typeof input.op !== 'string' || !OPS.has(input.op)) throw new ValidationError('Filter uses an unsupported operator.');
  const numeric = NUMERIC_FIELDS.has(input.field);
  if (['gt', 'gte', 'lt', 'lte', 'between'].includes(input.op) && !numeric) throw new ValidationError('Comparison operators require a numeric field.');
  if (input.op === 'isUnknown' || input.op === 'isKnown') return { kind: 'condition', field: input.field, op: input.op as FilterOperator };
  if (input.op === 'between') {
    if (!Array.isArray(input.value) || input.value.length !== 2 || !input.value.every((item) => typeof item === 'number' && Number.isFinite(item)) || input.value[0] > input.value[1]) throw new ValidationError('Between requires an ordered pair of finite numbers.');
    return { kind: 'condition', field: input.field, op: 'between', value: input.value as number[] };
  }
  if (input.op === 'oneOf') {
    if (!Array.isArray(input.value) || input.value.length > 50 || !input.value.every((item) => typeof item === 'string' || (numeric && typeof item === 'number' && Number.isFinite(item)))) throw new ValidationError('One-of filters need up to 50 safe scalar values.');
    return { kind: 'condition', field: input.field, op: 'oneOf', value: input.value as Array<string | number> };
  }
  if (input.op === 'gt' || input.op === 'gte' || input.op === 'lt' || input.op === 'lte') {
    if (typeof input.value !== 'number' || !Number.isFinite(input.value)) throw new ValidationError('Numeric comparison needs a finite number.');
    return { kind: 'condition', field: input.field, op: input.op, value: input.value };
  }
  if (input.op === 'contains' && typeof input.value !== 'string') throw new ValidationError('Contains filters need text.');
  if (input.op === 'equals' || input.op === 'notEquals' || input.op === 'contains') {
    if (typeof input.value !== 'string' && !(numeric && typeof input.value === 'number' && Number.isFinite(input.value))) throw new ValidationError('Filter value must be text or a finite number.');
    return { kind: 'condition', field: input.field, op: input.op, value: input.value };
  }
  throw new ValidationError('Filter is invalid.');
}

export function validateQuery(input: unknown): QuerySpec | ValidationError {
  try {
    if (!record(input) || input.version !== 1) throw new ValidationError('Query version must be 1.');
    const state = { nodes: 0, usesPay: false };
    const filters = validateFilter(input.filters, 0, state);
    if (!Array.isArray(input.calculatedFields) || input.calculatedFields.length > 8) throw new ValidationError('At most 8 calculated fields are allowed.');
    const seenNames = new Set<string>();
    const calculatedFields = input.calculatedFields.map((item) => {
      if (!record(item) || typeof item.name !== 'string' || !CALC_NAME.test(item.name) || QUERY_FIELDS.has(item.name) || seenNames.has(item.name)) throw new ValidationError('Calculated field names must be unique lowercase identifiers.');
      if (typeof item.expression !== 'string') throw new ValidationError(`Formula for ${item.name} must be text.`);
      const expression = parseExpression(item.expression);
      if (expression instanceof Error) throw new ValidationError(`${item.name}: ${expression.message}`);
      seenNames.add(item.name);
      return { name: item.name, expression: item.expression };
    });
    if (input.groupBy !== null && (typeof input.groupBy !== 'string' || (!QUERY_FIELDS.has(input.groupBy) && !seenNames.has(input.groupBy)))) throw new ValidationError('Grouping uses an unsupported field.');
    if (!record(input.aggregate) || !['count', 'percentage', 'average', 'median', 'min', 'max', 'distribution'].includes(String(input.aggregate.op))) throw new ValidationError('Aggregation is not supported.');
    const op = input.aggregate.op as QuerySpec['aggregate']['op'];
    const field = input.aggregate.field;
    if (['average', 'median', 'min', 'max', 'distribution'].includes(op)) {
      const numericFields = new Set([...NUMERIC_FIELDS, ...seenNames]);
      if (typeof field !== 'string' || !numericFields.has(field)) throw new ValidationError(`${op} requires a numeric field.`);
    }
    const payFormula = calculatedFields.some((calculation) => /\bpay(?:Min|Max)\b/.test(calculation.expression));
    const needsPayProfile = field === 'payMin' || field === 'payMax'
      || input.groupBy === 'payMin' || input.groupBy === 'payMax' || payFormula || state.usesPay;
    let payProfile: QuerySpec['payProfile'];
    if (needsPayProfile || input.payProfile !== undefined) {
      if (!record(input.payProfile)
          || typeof input.payProfile.payType !== 'string' || !input.payProfile.payType.trim()
          || typeof input.payProfile.period !== 'string' || !input.payProfile.period.trim()
          || !['gross', 'net', 'unknown'].includes(String(input.payProfile.grossNet))
          || typeof input.payProfile.currency !== 'string' || !/^[A-Za-z]{3}$/.test(input.payProfile.currency)
          || typeof input.payProfile.convert !== 'boolean') {
        throw new ValidationError('Pay aggregates require an explicit pay type, period, gross/net basis, target currency, and conversion choice.');
      }
      payProfile = { payType: input.payProfile.payType.trim(), period: input.payProfile.period.trim(),
        grossNet: input.payProfile.grossNet as 'gross' | 'net' | 'unknown',
        currency: input.payProfile.currency.toUpperCase(), convert: input.payProfile.convert };
    }
    const bins = input.aggregate.bins === undefined ? 8 : input.aggregate.bins;
    if (typeof bins !== 'number' || !Number.isSafeInteger(bins) || bins < 2 || bins > 20) throw new ValidationError('Distribution bins must be between 2 and 20.');
    if (typeof input.includeUnknown !== 'boolean') throw new ValidationError('includeUnknown must be boolean.');
    if (!record(input.sort) || !['label', 'value', 'count'].includes(String(input.sort.by)) || !['asc', 'desc'].includes(String(input.sort.direction))) throw new ValidationError('Sort must use a supported field and direction.');
    if (!Number.isSafeInteger(input.limit) || (input.limit as number) < 1 || (input.limit as number) > 1000) throw new ValidationError('Query limit must be between 1 and 1000.');
    if (input.selectedFields !== undefined && (!Array.isArray(input.selectedFields) || input.selectedFields.length > 12 || !input.selectedFields.every((fieldName) => typeof fieldName === 'string' && QUERY_FIELDS.has(fieldName)))) throw new ValidationError('Selected fields contain an unsupported field.');
    return {
      version: 1, filters, calculatedFields, groupBy: input.groupBy as string | null,
      aggregate: { op, ...(typeof field === 'string' ? { field } : {}), bins: bins as number },
      includeUnknown: input.includeUnknown, sort: { by: input.sort.by as QuerySpec['sort']['by'], direction: input.sort.direction as QuerySpec['sort']['direction'] },
      limit: input.limit as number,
      ...(input.selectedFields ? { selectedFields: [...input.selectedFields] as string[] } : {}),
      ...(payProfile ? { payProfile } : {}),
    };
  } catch (error) {
    return error instanceof ValidationError ? error : new ValidationError('Query is malformed.');
  }
}
