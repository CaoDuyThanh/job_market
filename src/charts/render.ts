import {
  ArcElement, BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, LineController, LineElement, PieController, PointElement, ScatterController, Tooltip,
  type ChartConfiguration, type ChartType,
} from 'chart.js';
import type { ChartSpec } from './types';
import type { QueryGroup, QueryResponse, QueryResult } from '../query/types';

Chart.register(ArcElement, BarController, BarElement, CategoryScale, Legend, LinearScale, LineController, LineElement, PieController, PointElement, ScatterController, Tooltip);

export type ChartCopy = { group: string; value: string; jobs: string; sampleSize: string; detail: string; noData: string; fxUnavailable: string; fxPrefix: string; fxInfo: (date: string, base: string) => string; formatGroupLabel?: (group: QueryGroup) => string };
export type ChartViewData = { labels: string[]; values: number[]; points: Array<{ x: number; y: number }>; error?: string };

export function categoryTickLabel(label: string, chartWidth: number): string {
  return chartWidth <= 420 && label.length > 12 ? `${label.slice(0, 11)}…` : label;
}

export function chartViewData(spec: ChartSpec, result: QueryResponse, formatGroupLabel: (group: QueryGroup) => string = (group) => group.label): ChartViewData {
  if (!result.ok) return { labels: [], values: [], points: [], error: result.error };
  const usable = result.groups.filter((group) => group.value !== null);
  if (!usable.length) return { labels: [], values: [], points: [], error: result.issue ?? 'No aggregate values are available.' };
  const labels = usable.map(formatGroupLabel);
  const values = usable.map((group) => group.value as number);
  const points = spec.kind === 'scatter' ? usable.flatMap((group, index) => {
    const x = Number(group.key);
    const y = values[index];
    return Number.isFinite(x) && Number.isFinite(y) ? [{ x, y }] : [];
  }) : [];
  if (spec.kind === 'scatter' && !points.length) return { labels, values, points, error: 'This scatter query returned no numeric X/Y pairs.' };
  return { labels, values, points };
}

export function createAggregateTable(rows: QueryResult['groups'], copy: ChartCopy, label: string): HTMLTableElement {
  const table = document.createElement('table');
  table.className = 'aggregate-table';
  table.setAttribute('aria-label', label);
  const head = table.createTHead().insertRow();
  for (const title of [copy.group, copy.value, copy.jobs, copy.sampleSize]) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const cells = [copy.formatGroupLabel?.(row) ?? row.label, row.value === null ? '—' : new Intl.NumberFormat().format(row.value), String(row.jobCount), String(row.sampleSize)];
    const tr = body.insertRow();
    for (const value of cells) { const td = tr.insertCell(); td.textContent = value; }
  }
  return table;
}

export function renderChartPanel(target: HTMLElement, spec: ChartSpec, response: QueryResponse, theme: 'light' | 'dark', copy: ChartCopy): Chart | null {
  const priorCanvas = target.querySelector('canvas');
  if (priorCanvas) Chart.getChart(priorCanvas)?.destroy();
  target.replaceChildren();
  if (!response.ok) {
    const error = document.createElement('p');
    error.className = 'chart-message chart-error';
    error.setAttribute('role', 'alert');
    error.textContent = response.error;
    target.append(error);
    return null;
  }
  if (!response.groups.length || response.groups.every((group) => group.value === null)) {
    const empty = document.createElement('p');
    empty.className = 'chart-message';
    empty.textContent = response.issue ?? copy.noData;
    target.append(empty);
    return null;
  }
  if (spec.kind === 'table') {
    target.append(createAggregateTable(response.groups, copy, spec.title));
    appendFxInfo(target, response, copy);
    if (response.issue) {
      const note = document.createElement('p'); note.className = 'chart-message'; note.textContent = response.issue; target.append(note);
    }
    return null;
  }
  const view = chartViewData(spec, response, copy.formatGroupLabel);
  if (view.error) {
    const empty = document.createElement('p'); empty.className = 'chart-message'; empty.textContent = view.error; target.append(empty); return null;
  }
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', spec.title);
  target.append(canvas);
  const text = theme === 'dark' ? '#f4f1e8' : '#27334a';
  const grid = theme === 'dark' ? 'rgba(244,241,232,.16)' : 'rgba(39,51,74,.12)';
  const colors = ['#3558a8', '#008977', '#d26737', '#8a5ec6', '#c4476f', '#4c8dd0', '#a47b1f', '#4b8b54'];
  const chartType: ChartType = spec.kind === 'pie' ? 'pie' : spec.kind === 'line' ? 'line' : spec.kind === 'scatter' ? 'scatter' : 'bar';
  const data = spec.kind === 'scatter'
    ? { datasets: [{ label: spec.title, data: view.points, backgroundColor: colors[0] }] }
    : { labels: view.labels, datasets: [{ label: spec.title, data: view.values, backgroundColor: spec.kind === 'pie' ? view.values.map((_value, index) => colors[index % colors.length]) : colors[0], borderColor: colors[0], borderWidth: 2, tension: 0.28 }] };
  const config: ChartConfiguration = {
    type: chartType,
    data,
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: spec.kind === 'pie', labels: { color: text } }, tooltip: { enabled: true } },
      scales: spec.kind === 'pie' ? undefined : {
        x: { ticks: {
          color: text, maxRotation: 45, minRotation: 0, autoSkip: true,
          ...(spec.kind === 'scatter' ? {} : { callback(value, index) {
            const label = view.labels[index] ?? String(value);
            return categoryTickLabel(label, this.chart.width);
          } }),
        }, grid: { color: grid }, ...(spec.kind === 'scatter' ? { type: 'linear' as const } : {}) },
        y: { ticks: { color: text }, grid: { color: grid }, beginAtZero: true },
      },
    },
  };
  const chart = new Chart(canvas, config);
  if (response.issue) {
    const note = document.createElement('p'); note.className = 'chart-message'; note.textContent = response.issue; target.append(note);
  }
  appendFxInfo(target, response, copy);
  return chart;
}

function appendFxInfo(target: HTMLElement, response: Extract<QueryResponse, { ok: true }>, copy: ChartCopy): void {
  if (response.fxInfo) {
    const note = document.createElement('p'); note.className = 'chart-message fx-info';
    const source = document.createElement('a'); source.href = 'https://frankfurter.dev/'; source.target = '_blank'; source.rel = 'noopener noreferrer'; source.textContent = response.fxInfo.source;
    note.append(document.createTextNode(copy.fxPrefix), source, document.createTextNode(` · ${copy.fxInfo(response.fxInfo.date, response.fxInfo.base)}`)); target.append(note);
  } else if (/exchange[- ]rates?/i.test(response.issue ?? '')) {
    const note = document.createElement('p'); note.className = 'chart-message fx-warning'; note.textContent = `${copy.fxUnavailable} ${response.issue}`; target.append(note);
  }
}
