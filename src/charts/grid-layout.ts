/**
 * Independent 12-column chart-cell placement model.
 *
 * Dashboard placement adapter model. ChartSpec layout maps columns to width
 * and rows to height; row and column remain UI placement coordinates.
 */

export type ChartCellPlacement = { id: string; row: number; column: number; width: number; height: number };
export type ChartCellSize = { id: string; width: number; height: number };
export const DEFAULT_GRID_COLUMNS = 12;
export const MIN_CHART_WIDTH = 3;
export const MIN_CHART_HEIGHT = 2;
export const MAX_CHART_HEIGHT = 8;

/** Stack desktop placements into a deterministic single-column mobile layout. */
export function stackedChartRows(placements: ChartCellPlacement[]): Map<string, number> {
  const rows = new Map<string, number>();
  let nextRow = 0;
  for (const placement of [...placements].sort((a, b) => a.row - b.row || a.column - b.column)) {
    rows.set(placement.id, nextRow); nextRow += placement.height;
  }
  return rows;
}

function copy(placements: ChartCellPlacement[]): ChartCellPlacement[] {
  return placements.map((placement) => ({ ...placement }));
}

function overlaps(a: ChartCellPlacement, b: ChartCellPlacement): boolean {
  return a.column < b.column + b.width && b.column < a.column + a.width
    && a.row < b.row + b.height && b.row < a.row + a.height;
}

function validatePlacement(value: ChartCellPlacement, columns: number): void {
  if (!value || typeof value.id !== 'string' || !value.id.trim()) throw new Error('Chart placement needs an ID.');
  if (!Number.isSafeInteger(value.row) || value.row < 0) throw new Error('Chart row must be a non-negative integer.');
  if (!Number.isSafeInteger(value.column) || value.column < 0 || value.column >= columns) throw new Error('Chart column is outside the grid.');
  if (!Number.isSafeInteger(value.width) || value.width < MIN_CHART_WIDTH || value.width > columns || value.column + value.width > columns) throw new Error('Chart width is outside grid bounds.');
  if (!Number.isSafeInteger(value.height) || value.height < MIN_CHART_HEIGHT || value.height > MAX_CHART_HEIGHT) throw new Error('Chart height is outside grid bounds.');
}

function firstOpen(width: number, height: number, occupied: ChartCellPlacement[], columns: number, startRow: number): { row: number; column: number } {
  const lastOccupiedRow = occupied.reduce((last, item) => Math.max(last, item.row + item.height), startRow);
  const maxRow = lastOccupiedRow + occupied.length + height;
  for (let row = startRow; row <= maxRow; row++) {
    for (let column = 0; column <= columns - width; column++) {
      const candidate = { id: '', row, column, width, height };
      if (!occupied.some((item) => overlaps(candidate, item))) return { row, column };
    }
  }
  throw new Error('No available chart grid cell was found.');
}

/** Pack initial chart sizes into first available row-major cells. */
export function initialChartPlacements(charts: ChartCellSize[], columns = DEFAULT_GRID_COLUMNS): ChartCellPlacement[] {
  if (!Number.isSafeInteger(columns) || columns < MIN_CHART_WIDTH || columns > DEFAULT_GRID_COLUMNS) throw new Error('Grid columns must be between 3 and 12.');
  const placements: ChartCellPlacement[] = [];
  for (const chart of charts) {
    if (placements.some((item) => item.id === chart.id)) throw new Error('Chart IDs must be unique.');
    const candidate: ChartCellPlacement = { id: chart.id, row: 0, column: 0, width: chart.width, height: chart.height };
    validatePlacement(candidate, columns);
    const spot = firstOpen(candidate.width, candidate.height, placements, columns, 0);
    placements.push({ ...candidate, ...spot });
  }
  return placements;
}

/** Resolves collisions deterministically while preserving every placement ID. */
function resolveCandidate(current: ChartCellPlacement[], moving: ChartCellPlacement, columns: number): ChartCellPlacement[] {
  validatePlacement(moving, columns);
  const occupied: ChartCellPlacement[] = [moving];
  for (const item of current.filter((placement) => placement.id !== moving.id)) {
    if (occupied.some((placed) => overlaps(item, placed))) {
      const spot = firstOpen(item.width, item.height, occupied, columns, item.row);
      occupied.push({ ...item, ...spot });
    } else occupied.push({ ...item });
  }
  return occupied.sort((a, b) => current.findIndex((item) => item.id === a.id) - current.findIndex((item) => item.id === b.id));
}

export class ChartGridPlacementState {
  private committed: ChartCellPlacement[];
  private candidate: ChartCellPlacement[] | null = null;

  constructor(placements: ChartCellPlacement[], readonly columns = DEFAULT_GRID_COLUMNS) {
    if (!Number.isSafeInteger(columns) || columns < MIN_CHART_WIDTH || columns > DEFAULT_GRID_COLUMNS) throw new Error('Grid columns must be between 3 and 12.');
    const ids = new Set<string>();
    for (const placement of placements) {
      validatePlacement(placement, columns);
      if (ids.has(placement.id)) throw new Error('Chart IDs must be unique.');
      ids.add(placement.id);
    }
    for (let i = 0; i < placements.length; i++) for (let j = i + 1; j < placements.length; j++) {
      if (overlaps(placements[i]!, placements[j]!)) throw new Error('Initial chart placements cannot overlap.');
    }
    this.committed = copy(placements);
  }

  list(): ChartCellPlacement[] { return copy(this.committed); }

  /** Current hover candidate, or committed placements when no preview exists. */
  preview(): ChartCellPlacement[] { return copy(this.candidate ?? this.committed); }
  hasPreview(): boolean { return this.candidate !== null; }

  add(chart: ChartCellSize): ChartCellPlacement[] {
    if (this.committed.some((item) => item.id === chart.id)) throw new Error('Chart IDs must be unique.');
    const candidate: ChartCellPlacement = { id: chart.id, row: 0, column: 0, width: chart.width, height: chart.height };
    validatePlacement(candidate, this.columns);
    const spot = firstOpen(candidate.width, candidate.height, this.committed, this.columns, 0);
    this.committed.push({ ...candidate, ...spot });
    this.candidate = null;
    return this.list();
  }

  remove(id: string): ChartCellPlacement[] {
    this.candidate = null;
    this.committed = this.committed.filter((item) => item.id !== id);
    return this.list();
  }

  /** Build a non-mutating hover candidate. Call commitPreview or cancelPreview after interaction. */
  previewMove(id: string, row: number, column: number): ChartCellPlacement[] {
    const current = this.committed.find((item) => item.id === id);
    if (!current) throw new Error('Unknown chart ID.');
    this.candidate = null;
    this.candidate = resolveCandidate(this.committed, { ...current, row, column }, this.columns);
    return copy(this.candidate);
  }

  previewResize(id: string, width: number, height: number): ChartCellPlacement[] {
    const current = this.committed.find((item) => item.id === id);
    if (!current) throw new Error('Unknown chart ID.');
    this.candidate = resolveCandidate(this.committed, { ...current, width, height }, this.columns);
    return this.preview();
  }

  commitPreview(): ChartCellPlacement[] {
    if (!this.candidate) throw new Error('There is no chart placement preview to commit.');
    this.committed = copy(this.candidate); this.candidate = null;
    return this.list();
  }

  cancelPreview(): ChartCellPlacement[] { this.candidate = null; return this.list(); }

  move(id: string, row: number, column: number): ChartCellPlacement[] {
    this.previewMove(id, row, column);
    return this.commitPreview();
  }

  resize(id: string, width: number, height: number): ChartCellPlacement[] {
    this.previewResize(id, width, height);
    return this.commitPreview();
  }
}
