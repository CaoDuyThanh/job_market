import { executeQuery } from './engine';
import type { JobRow } from '../data/schema';
import type { RateResult } from '../data/currency';
import type { QuerySpec } from './types';

type SetRows = { type: 'set-rows'; requestId: number; rows: JobRow[] };
type SetRates = { type: 'set-rates'; requestId: number; rates: RateResult | null };
type RunQuery = { type: 'query'; requestId: number; queryId: string; spec: QuerySpec; rates?: RateResult | null };
type Request = SetRows | SetRates | RunQuery;

let rows: JobRow[] = [];
let rates: RateResult | null = null;
self.addEventListener('message', (event: MessageEvent<Request>) => {
  const request = event.data;
  if (request?.type === 'set-rows') {
    rows = request.rows;
    self.postMessage({ type: 'rows-ready', requestId: request.requestId, count: rows.length });
  } else if (request?.type === 'set-rates') {
    rates = request.rates;
    self.postMessage({ type: 'rates-ready', requestId: request.requestId });
  } else if (request?.type === 'query') {
    const result = executeQuery(rows, request.spec, request.rates === undefined ? rates : request.rates);
    self.postMessage({ type: 'query-result', requestId: request.requestId, queryId: request.queryId, result });
  }
});
