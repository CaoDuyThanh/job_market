import type { JobRow } from '../data/schema';
import type { PayProfile } from '../data/pay';

export type FilterOperator = 'equals' | 'notEquals' | 'contains' | 'oneOf' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'isUnknown' | 'isKnown';
export type FilterCondition = { kind: 'condition'; field: string; op: FilterOperator; value?: string | number | Array<string | number> };
export type FilterGroup = { kind: 'group'; logic: 'and' | 'or'; children: FilterNode[] };
export type FilterNode = FilterCondition | FilterGroup;
export type AggregateOp = 'count' | 'percentage' | 'average' | 'median' | 'min' | 'max' | 'distribution';
export type SortBy = 'label' | 'value' | 'count';

export type QuerySpec = {
  version: 1;
  filters: FilterNode;
  calculatedFields: Array<{ name: string; expression: string }>;
  groupBy: string | null;
  aggregate: { op: AggregateOp; field?: string; bins?: number };
  includeUnknown: boolean;
  sort: { by: SortBy; direction: 'asc' | 'desc' };
  limit: number;
  selectedFields?: string[];
  payProfile?: PayProfile;
};

export type QueryGroup = { key: string; label: string; labelKey?: 'allJobs' | 'unknown'; value: number | null; jobCount: number; sampleSize: number };
export type QueryResult = {
  ok: true;
  groups: QueryGroup[];
  filteredCount: number;
  issue?: string;
  groupBy: string | null;
  aggregate: AggregateOp;
  field?: string;
  fxInfo?: { source: string; date: string; base: string };
};
export type QueryFailure = { ok: false; error: string };
export type QueryResponse = QueryResult | QueryFailure;

export type NumericValues = Partial<Record<keyof JobRow | string, number | null>>;
