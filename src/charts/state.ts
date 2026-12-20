import { ChartValidationError, validateChartSpec, type ChartPatch, type ChartSpec, type Layout, type NewChartSpec } from './types';

export class DashboardChartState {
  private charts = new Map<string, ChartSpec>();
  private sequence = 0;

  create(input: NewChartSpec): string {
    const id = input.id ?? `chart-${++this.sequence}`;
    const validated = validateChartSpec({ ...input, id });
    if (validated instanceof Error) throw validated;
    if (this.charts.has(id)) throw new ChartValidationError('Chart ID already exists.');
    this.charts.set(id, clone(validated));
    return id;
  }

  update(id: string, patch: ChartPatch): void {
    const current = this.charts.get(id);
    if (!current) throw new ChartValidationError('Unknown chart ID.');
    const validated = validateChartSpec({ ...current, ...patch, id });
    if (validated instanceof Error) throw validated;
    this.charts.set(id, clone(validated));
  }

  move(id: string, layout: Layout): void { this.update(id, { layout }); }
  resize(id: string, columns: number, rows: number): void {
    const current = this.charts.get(id);
    if (!current) throw new ChartValidationError('Unknown chart ID.');
    this.move(id, { ...current.layout, columns, rows });
  }
  remove(id: string): void { this.charts.delete(id); }
  get(id: string): ChartSpec | undefined { const chart = this.charts.get(id); return chart ? clone(chart) : undefined; }
  list(): ChartSpec[] { return [...this.charts.values()].map(clone).sort((a, b) => a.layout.order - b.layout.order); }
  clear(): void { this.charts.clear(); this.sequence = 0; }
}

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
