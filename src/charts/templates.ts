import type { ChartSpec } from './types';

function template(id: string, title: string, employmentType: string, groupBy: string, kind: ChartSpec['kind'], order: number): ChartSpec {
  return {
    id, title, kind,
    query: {
      version: 1,
      filters: { kind: 'group', logic: 'and', children: [
        { kind: 'condition', field: 'employmentType', op: 'equals', value: employmentType },
      ] },
      calculatedFields: [], groupBy, aggregate: { op: 'count' }, includeUnknown: true,
      sort: { by: 'value', direction: 'desc' }, limit: 12,
    },
    layout: { order, columns: 6, rows: 3 },
  };
}

export function defaultCharts(): ChartSpec[] {
  return [
    template('default-full-time', 'Full-time roles by category', 'full_time', 'roleCategories', 'bar', 0),
    template('default-freelance', 'Freelance work by skill', 'freelance', 'skills', 'bar', 1),
    template('default-arrangement', 'Work arrangement', 'full_time', 'workArrangement', 'pie', 2),
  ];
}
