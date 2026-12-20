import type { Chart } from 'chart.js';
import { DashboardChartState } from '../charts/state';
import { ChartGridPlacementState, initialChartPlacements, stackedChartRows } from '../charts/grid-layout';
import { defaultCharts } from '../charts/templates';
import type { ChartSpec } from '../charts/types';
import { createAggregateTable, renderChartPanel } from '../charts/render';
import type { QueryResult } from '../query/types';
import type { QueryWorkerClient } from '../query/client';
import type { JobRow } from '../data/schema';
import type { RateResult } from '../data/currency';
import { openChartBuilder } from './builder';
import { gridAxisPitch, gridStepsFromPointer } from './grid-metrics';
import { translate, translateGroupLabel, type MessageKey } from './i18n';
import { applyPreferences, loadPreferences, savePreferences, type Language, type Theme } from './preferences';
import { registerWebMcp } from '../agent/webmcp';

type DashboardOptions = {
  root: HTMLElement;
  worker: QueryWorkerClient;
  initialRows: JobRow[];
  dataStatus: 'sampleStatus' | 'sheetStatus' | 'localStatus';
  invalidCount: number;
  duplicateCount: number;
  reload: () => Promise<void>;
  ratesForCurrency: (currency: string) => Promise<RateResult>;
};
type Card = { element: HTMLElement; chart: Chart | null; groups?: QueryResult['groups']; loading?: boolean };

export function dropInsertionIndex(from: number, to: number, after: boolean): number {
  return after ? to + (from > to ? 1 : 0) : to - (from < to ? 1 : 0);
}

export class JobDashboard {
  readonly charts = new DashboardChartState();
  private placements = new ChartGridPlacementState([]);
  private readonly cards = new Map<string, Card>();
  private rows: JobRow[];
  private language: Language;
  private theme: Theme;
  private status: 'sampleStatus' | 'sheetStatus' | 'localStatus';
  private invalidCount: number;
  private duplicateCount: number;
  private readonly grid: HTMLElement;
  private readonly live: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly aggregateDialog: HTMLDialogElement;
  private readonly aggregateHeading: HTMLHeadingElement;
  private readonly aggregateBody: HTMLElement;
  private appliedPlacementSignature: string | null = null;
  private readonly aggregateClose: HTMLButtonElement;
  private activeDetailsId: string | null = null;
  private detailsOpener: HTMLButtonElement | null = null;
  private renderRevision = 0;
  private draggingId: string | null = null;
  private pointerDrag: { id: string; pointerId: number; startX: number; startY: number; handle: HTMLElement; active: boolean } | null = null;

  constructor(private readonly options: DashboardOptions) {
    this.rows = options.initialRows;
    this.status = options.dataStatus;
    this.invalidCount = options.invalidCount;
    this.duplicateCount = options.duplicateCount;
    const prefs = loadPreferences(); this.language = prefs.language; this.theme = prefs.theme;
    this.aggregateDialog = document.createElement('dialog'); this.aggregateDialog.className = 'aggregate-details-dialog';
    this.aggregateHeading = document.createElement('h2'); this.aggregateHeading.id = 'aggregate-details-title';
    this.aggregateHeading.tabIndex = -1;
    this.aggregateBody = document.createElement('div'); this.aggregateBody.className = 'aggregate-details-body';
    this.aggregateClose = this.button('×', 'icon-button');
    this.aggregateClose.addEventListener('click', () => this.aggregateDialog.close());
    this.aggregateDialog.setAttribute('aria-labelledby', this.aggregateHeading.id);
    const dialogHeader = document.createElement('header'); dialogHeader.className = 'aggregate-details-heading';
    dialogHeader.append(this.aggregateHeading, this.aggregateClose);
    this.aggregateDialog.append(dialogHeader, this.aggregateBody);
    this.aggregateDialog.addEventListener('click', (event) => { if (event.target === this.aggregateDialog) this.aggregateDialog.close(); });
    this.aggregateDialog.addEventListener('close', () => {
      this.activeDetailsId = null;
      if (this.detailsOpener?.isConnected) this.detailsOpener.focus();
      this.detailsOpener = null;
    });
    window.addEventListener('resize', this.onViewportResize);
    document.body.append(this.aggregateDialog);
    this.grid = document.createElement('section'); this.grid.className = 'chart-grid'; this.grid.setAttribute('aria-label', this.t('charts'));
    this.live = document.createElement('p'); this.live.className = 'status-line'; this.live.setAttribute('role', 'status'); this.live.setAttribute('aria-live', 'polite');
    this.toolbar = document.createElement('header'); this.toolbar.className = 'app-toolbar';
    applyPreferences(prefs);
    this.renderShell();
    for (const spec of defaultCharts()) this.charts.create(spec);
    this.resetPlacements();
    void options.worker.setRows(this.rows);
    this.renderCharts();
    void registerWebMcp({ charts: this.charts, worker: options.worker, changed: () => this.renderCharts() });
  }

  setData(rows: JobRow[], status: 'sampleStatus' | 'sheetStatus' | 'localStatus', invalidCount: number, duplicateCount: number): void {
    this.setLoading(false);
    this.rows = rows; this.status = status; this.invalidCount = invalidCount; this.duplicateCount = duplicateCount;
    void this.options.worker.setRows(rows);
    this.announce(); this.renderCharts();
  }

  setLoading(loading: boolean): void {
    this.live.textContent = loading ? this.t('loading') : `${this.t(this.status)} ${this.t('loaded', this.rows.length)}`;
    for (const button of this.options.root.querySelectorAll<HTMLButtonElement>('.data-refresh')) button.disabled = loading;
  }

  destroy(): void {
    window.removeEventListener('resize', this.onViewportResize);
    if (this.pointerDrag) this.cancelPointerDrag();
    for (const card of this.cards.values()) card.chart?.destroy();
    this.cards.clear(); this.options.worker.destroy();
  }

  private t(key: MessageKey, ...args: unknown[]): string { return translate(this.language, key, ...args); }

  private renderShell(): void {
    const app = this.options.root; app.replaceChildren();
    this.grid.setAttribute('aria-label', this.t('charts'));
    this.aggregateClose.setAttribute('aria-label', this.t('closeDetails')); this.aggregateClose.title = this.t('closeDetails');
    const brand = document.createElement('div'); brand.className = 'brand';
    const title = document.createElement('h1'); title.textContent = this.t('title');
    const subtitle = document.createElement('p'); subtitle.textContent = this.t('subtitle'); brand.append(title, subtitle);
    const controls = document.createElement('div'); controls.className = 'toolbar-controls';
    const refresh = this.iconButton(this.t('refresh'), 'M20 7v5h-5 M4 17v-5h5 M5.6 9a7 7 0 0 1 11.7-2L20 12 M4 12l2.7 5a7 7 0 0 0 11.7-2', 'data-refresh');
    refresh.addEventListener('click', () => { void this.options.reload(); });
    const themeButton = this.button(`${this.theme === 'light' ? '◐' : '☀'} ${this.t(this.theme === 'light' ? 'dark' : 'light')}`, 'theme-toggle');
    themeButton.setAttribute('aria-label', this.t('themeToggle'));
    themeButton.addEventListener('click', () => { this.theme = this.theme === 'light' ? 'dark' : 'light'; this.savePreferences(); this.renderShell(); this.renderCharts(); });
    const language = document.createElement('select'); language.name = 'language'; language.setAttribute('aria-label', this.t('language'));
    for (const [value, label] of [['en', 'English'], ['vi', 'Tiếng Việt']]) { const option = document.createElement('option'); option.value = value; option.textContent = label; option.selected = value === this.language; language.append(option); }
    language.addEventListener('change', () => { this.language = language.value as Language; this.savePreferences(); this.renderShell(); this.renderCharts(); });
    controls.append(refresh, language, themeButton); this.toolbar.replaceChildren(brand, controls);

    const statusWrap = document.createElement('div'); statusWrap.className = 'status-wrap'; statusWrap.append(this.live);
    if (this.invalidCount || this.duplicateCount) { const issues = document.createElement('span'); issues.className = 'issue-count'; issues.textContent = this.t('invalidRows', this.invalidCount + this.duplicateCount); statusWrap.append(issues); }
    const heading = document.createElement('div'); heading.className = 'charts-heading'; const headingText = document.createElement('h2'); headingText.textContent = this.t('charts');
    const create = this.button(`＋ ${this.t('createChart')}`, 'primary-button'); create.addEventListener('click', () => this.openBuilder()); heading.append(headingText, create);
    app.append(this.toolbar, statusWrap, heading, this.grid);
    this.announce();
  }

  private announce(): void { this.live.textContent = `${this.t(this.status)} ${this.t('loaded', this.rows.length)}`; }
  private savePreferences(): void { savePreferences({ language: this.language, theme: this.theme }); applyPreferences({ language: this.language, theme: this.theme }); }
  private button(label: string, className = ''): HTMLButtonElement { const button = document.createElement('button'); button.type = 'button'; button.textContent = label; if (className) button.className = className; return button; }
  private iconButton(label: string, path: string, className = ''): HTMLButtonElement {
    const button = document.createElement('button'); button.type = 'button'; button.className = `icon-button ${className}`.trim();
    button.setAttribute('aria-label', label); button.title = label;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true'); icon.setAttribute('focusable', 'false');
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path'); shape.setAttribute('d', path);
    icon.append(shape); button.append(icon); return button;
  }

  private openBuilder(existing?: ChartSpec): void {
    openChartBuilder({ language: this.language, existing, onClose: () => undefined, onSave: (spec) => {
      if (existing) { const { id: _id, ...patch } = spec; this.charts.update(existing.id, patch); }
      else this.charts.create({ ...spec, layout: { ...spec.layout, order: this.charts.list().length } });
      this.renderCharts();
    } });
  }

  private async renderCharts(): Promise<void> {
    const revision = ++this.renderRevision;
    for (const card of this.cards.values()) { card.groups = undefined; card.loading = true; }
    if (this.activeDetailsId) this.updateAggregateDetails(this.activeDetailsId);
    const specs = this.charts.list();
    this.syncPlacements(specs);
    for (const [id, card] of this.cards) if (!specs.some((spec) => spec.id === id)) {
      card.chart?.destroy(); card.element.remove(); this.cards.delete(id);
      if (this.activeDetailsId === id) this.aggregateDialog.close();
    }
    for (const spec of specs) {
      let card = this.cards.get(spec.id);
      if (!card) { card = { element: this.makeCard(spec), chart: null, loading: true }; this.cards.set(spec.id, card); }
      this.grid.append(card.element);
      const cardTitle = card.element.querySelector('h3'); if (cardTitle) cardTitle.textContent = this.displayTitle(spec);
      this.updateCardLabels(spec, card.element);
      this.layoutCard(card.element, spec);
    }
    this.appliedPlacementSignature = this.placementSignature(this.placements.list());
    for (const spec of specs) {
      const card = this.cards.get(spec.id);
      if (!card) continue;
      const panel = card.element.querySelector<HTMLElement>('.chart-panel');
      if (!panel) continue;
      const rates = spec.query.payProfile?.convert ? await this.options.ratesForCurrency(spec.query.payProfile.currency) : undefined;
      const result = await this.options.worker.query(spec.id, spec.query, rates);
      const latest = this.charts.get(spec.id);
      if (revision !== this.renderRevision || !this.cards.has(spec.id) || !latest || JSON.stringify(latest.query) !== JSON.stringify(spec.query)) continue;
      card.groups = result.ok ? result.groups : undefined; card.loading = false;
      if (this.activeDetailsId === spec.id) this.updateAggregateDetails(spec.id);
      card.chart = renderChartPanel(panel, { ...spec, title: this.displayTitle(spec) }, result, this.theme, {
        group: this.t('group'), value: this.t('value'), jobs: this.t('jobCount'), sampleSize: this.t('sampleSize'), detail: this.t('details'), noData: this.t('noData'),
        formatGroupLabel: (group) => translateGroupLabel(this.language, spec.query.groupBy, group),
        fxUnavailable: this.t('fxUnavailable'), fxPrefix: this.t('fxPrefix'), fxInfo: (date, base) => this.t('fxInfo', date, base),
      });
    }
  }

  private makeCard(spec: ChartSpec): HTMLElement {
    const card = document.createElement('article'); card.className = 'chart-card'; card.dataset.chartId = spec.id;
    const heading = document.createElement('div'); heading.className = 'chart-card-heading'; heading.title = this.t('moveChart');
    const title = document.createElement('h3'); title.textContent = this.displayTitle(spec); title.title = this.displayTitle(spec);
    heading.addEventListener('pointerdown', (event) => this.startPointerDrag(spec.id, heading, event));
    heading.addEventListener('pointermove', (event) => this.movePointerDrag(event));
    heading.addEventListener('pointerup', (event) => this.finishPointerDrag(event, true));
    heading.addEventListener('pointercancel', (event) => this.finishPointerDrag(event, false));
    heading.addEventListener('lostpointercapture', (event) => this.finishPointerDrag(event as PointerEvent, false));
    heading.append(title);
    const actions = document.createElement('div'); actions.className = 'chart-actions';
    const edit = this.iconButton(this.t('editChart'), 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z');
    edit.dataset.chartControl = 'edit';
    edit.addEventListener('click', () => { const latest = this.charts.get(spec.id); if (latest) this.openBuilder(latest); });
    const details = this.iconButton(`${this.t('details')}: ${this.displayTitle(spec)}`, 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01', 'aggregate-details-button');
    details.dataset.chartControl = 'details';
    details.addEventListener('click', () => {
      this.activeDetailsId = spec.id; this.detailsOpener = details;
      this.updateAggregateDetails(spec.id);
      if (!this.aggregateDialog.open) { this.aggregateDialog.showModal(); this.aggregateHeading.focus(); }
    });
    const overflow = document.createElement('details'); overflow.className = 'chart-actions-overflow';
    const more = document.createElement('summary'); more.className = 'icon-button'; more.setAttribute('aria-label', this.t('moreChartActions')); more.title = this.t('moreChartActions');
    more.dataset.chartControl = 'more';
    const moreIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); moreIcon.setAttribute('viewBox', '0 0 24 24'); moreIcon.setAttribute('aria-hidden', 'true');
    const morePath = document.createElementNS('http://www.w3.org/2000/svg', 'path'); morePath.setAttribute('d', 'M12 5h.01 M12 12h.01 M12 19h.01'); moreIcon.append(morePath); more.append(moreIcon);
    const menu = document.createElement('div'); menu.className = 'chart-actions-menu'; menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', this.t('moreChartActions')); menu.dataset.chartControl = 'menu';
    const menuAction = (label: string, action: () => void): HTMLButtonElement => {
      const button = this.button(label, 'chart-menu-action'); button.title = label;
      button.dataset.chartControl = 'menu-action';
      button.addEventListener('click', () => { overflow.open = false; action(); more.focus(); });
      menu.append(button); return button;
    };
    overflow.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !overflow.open) return;
      event.preventDefault(); overflow.open = false; more.focus();
    });
    menuAction(this.t('moveEarlier'), () => this.move(spec.id, -1));
    menuAction(this.t('moveLater'), () => this.move(spec.id, 1));
    menuAction(`${this.t('resizeChart')}: ${this.t('smaller')}`, () => this.resize(spec.id, -1));
    menuAction(`${this.t('resizeChart')}: ${this.t('larger')}`, () => this.resize(spec.id, 1));
    const close = menuAction(this.t('closeChart'), () => { this.charts.remove(spec.id); this.renderCharts(); });
    close.classList.add('close-chart-button');
    close.addEventListener('click', () => queueMicrotask(() => (this.options.root.querySelector<HTMLElement>('.chart-actions-overflow > summary') ?? this.options.root.querySelector<HTMLElement>('.charts-heading .primary-button'))?.focus()));
    overflow.append(more, menu); actions.append(edit, details, overflow); heading.append(actions);
    const panel = document.createElement('div'); panel.className = 'chart-panel'; panel.setAttribute('aria-live', 'polite');
    card.append(heading, panel, this.makeResizeHandle(spec)); return card;
  }

  private makeResizeHandle(spec: ChartSpec): HTMLButtonElement {
    const handle = this.iconButton(this.t('resizeHandle'), 'M15 21l6-6 M10 21 21 10 M5 21 21 5', 'chart-resize-handle');
    handle.dataset.chartControl = 'resize';
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      const chart = this.charts.get(spec.id); if (!chart) return;
      const original = { ...chart.layout };
      const startX = event.clientX; const startY = event.clientY;
      const gridStyle = getComputedStyle(this.grid);
      const columnPitch = gridAxisPitch(gridStyle.gridTemplateColumns, gridStyle.gridAutoColumns, gridStyle.columnGap);
      const rowPitch = gridAxisPitch(gridStyle.gridTemplateRows, gridStyle.gridAutoRows, gridStyle.rowGap);
      const card = this.cards.get(spec.id)?.element; if (!card) return;
      handle.setPointerCapture(event.pointerId);
      this.grid.classList.add('grid-interacting');
      this.placements.previewResize(spec.id, original.columns, original.rows);
      const preview = (columns: number, rows: number) => this.applyPlacements(this.placements.previewResize(spec.id, columns, rows));
      let finished = false;
      const finish = (commit: boolean) => {
        if (finished) return;
        finished = true;
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', cancel);
        document.removeEventListener('keydown', keydown);
        if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
        if (commit) this.commitPlacementPreview();
        else this.placements.cancelPreview();
        this.applyPlacements(this.placements.list()); this.grid.classList.remove('grid-interacting');
      };
      const keydown = (next: KeyboardEvent) => {
        if (next.key !== 'Escape') return;
        next.preventDefault(); finish(false);
      };
      const move = (next: PointerEvent) => {
        if (next.pointerId !== event.pointerId) return;
        next.preventDefault(); next.stopPropagation();
        const placement = this.placements.list().find((item) => item.id === spec.id);
        const maxColumns = placement ? 12 - placement.column : 12;
        const columns = Math.max(3, Math.min(maxColumns, original.columns + gridStepsFromPointer(next.clientX - startX, columnPitch)));
        const rows = Math.max(2, Math.min(8, original.rows + gridStepsFromPointer(next.clientY - startY, rowPitch)));
        preview(columns, rows);
      };
      const up = (next: PointerEvent) => { if (next.pointerId === event.pointerId) { next.preventDefault(); next.stopPropagation(); finish(true); } };
      const cancel = (next: PointerEvent) => { if (next.pointerId === event.pointerId) finish(false); };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', cancel);
      document.addEventListener('keydown', keydown);
    });
    handle.addEventListener('keydown', (event) => {
      const delta = event.key === 'ArrowRight' ? { columns: 1, rows: 0 }
        : event.key === 'ArrowLeft' ? { columns: -1, rows: 0 }
          : event.key === 'ArrowDown' ? { columns: 0, rows: 1 }
            : event.key === 'ArrowUp' ? { columns: 0, rows: -1 } : null;
      if (!delta) return;
      event.preventDefault(); const current = this.charts.get(spec.id); if (!current) return;
      const placement = this.placements.list().find((item) => item.id === spec.id); if (!placement) return;
      this.resizePlacement(spec.id, Math.max(3, Math.min(12 - placement.column, current.layout.columns + delta.columns)), Math.max(2, Math.min(8, current.layout.rows + delta.rows)));
    });
    return handle;
  }

  private updateAggregateDetails(id: string): void {
    const spec = this.charts.get(id); const card = this.cards.get(id);
    if (!spec || !card) return;
    const title = this.displayTitle(spec);
    this.aggregateHeading.textContent = `${this.t('details')}: ${title}`;
    this.aggregateClose.setAttribute('aria-label', this.t('closeDetails')); this.aggregateClose.title = this.t('closeDetails');
    this.aggregateBody.replaceChildren();
    if (card.loading) { this.aggregateBody.textContent = this.t('updatingDetails'); return; }
    if (!card.groups?.length) { this.aggregateBody.textContent = this.t('noData'); return; }
    this.aggregateBody.append(createAggregateTable(card.groups, {
      group: this.t('group'), value: this.t('value'), jobs: this.t('jobCount'), sampleSize: this.t('sampleSize'), detail: this.t('details'), noData: this.t('noData'),
      fxUnavailable: this.t('fxUnavailable'), fxPrefix: this.t('fxPrefix'), fxInfo: (date, base) => this.t('fxInfo', date, base),
      formatGroupLabel: (group) => translateGroupLabel(this.language, spec.query.groupBy, group),
    }, title));
  }

  private layoutCard(element: HTMLElement, spec: ChartSpec): void {
    const placement = this.placements.list().find((item) => item.id === spec.id);
    if (!placement) return;
    const mobile = window.matchMedia?.('(max-width: 920px)').matches;
    const mobileRows = mobile ? stackedChartRows(this.placements.list()) : null;
    element.style.gridColumn = mobile ? '1 / -1' : `${placement.column + 1} / span ${placement.width}`;
    element.style.gridRow = `${(mobileRows?.get(placement.id) ?? placement.row) + 1} / span ${placement.height}`;
    element.style.setProperty('--card-rows', String(placement.height));
  }
  private displayTitle(spec: ChartSpec): string {
    const key = spec.id === 'default-full-time' ? 'defaultFullTimeTitle' : spec.id === 'default-freelance' ? 'defaultFreelanceTitle' : spec.id === 'default-arrangement' ? 'defaultArrangementTitle' : null;
    return key ? this.t(key) : spec.title;
  }
  private updateCardLabels(spec: ChartSpec, card: HTMLElement): void {
    const title = card.querySelector<HTMLElement>('.chart-card-heading h3');
    const heading = card.querySelector<HTMLElement>('.chart-card-heading');
    if (title) { title.textContent = this.displayTitle(spec); title.title = this.displayTitle(spec); }
    if (heading) heading.title = this.t('moveChart');
    const setLabel = (selector: string, label: string): void => {
      const control = card.querySelector<HTMLElement>(selector);
      if (!control) return;
      control.setAttribute('aria-label', label); control.title = label;
    };
    setLabel('[data-chart-control="edit"]', this.t('editChart'));
    setLabel('[data-chart-control="details"]', `${this.t('details')}: ${this.displayTitle(spec)}`);
    setLabel('[data-chart-control="more"]', this.t('moreChartActions'));
    setLabel('[data-chart-control="resize"]', this.t('resizeHandle'));
    const menu = card.querySelector<HTMLElement>('[data-chart-control="menu"]');
    if (menu) menu.setAttribute('aria-label', this.t('moreChartActions'));
    const labels = [this.t('moveEarlier'), this.t('moveLater'), `${this.t('resizeChart')}: ${this.t('smaller')}`, `${this.t('resizeChart')}: ${this.t('larger')}`, this.t('closeChart')];
    card.querySelectorAll<HTMLButtonElement>('[data-chart-control="menu-action"]').forEach((button, index) => {
      const label = labels[index];
      if (label) { button.textContent = label; button.title = label; button.setAttribute('aria-label', label); }
    });
  }
  private move(id: string, delta: number): void {
    const list = this.charts.list(); const index = list.findIndex((chart) => chart.id === id); const target = Math.max(0, Math.min(list.length - 1, index + delta));
    if (index < 0 || target === index) return;
    const before = this.cardPositions();
    const reordered = [...list]; const [entry] = reordered.splice(index, 1); reordered.splice(target, 0, entry!);
    reordered.forEach((chart, order) => this.charts.move(chart.id, { ...chart.layout, order }));
    this.resetPlacements();
    this.announceMove(id, target); void this.renderCharts(); this.animateCardPositions(before);
  }
  private resetPlacements(): void {
    this.placements = new ChartGridPlacementState(initialChartPlacements(this.charts.list().map((chart) => ({ id: chart.id, width: chart.layout.columns, height: chart.layout.rows }))));
  }
  private syncPlacements(specs: ChartSpec[]): void {
    const ids = new Set(specs.map((spec) => spec.id));
    for (const placement of this.placements.list()) if (!ids.has(placement.id)) this.placements.remove(placement.id);
    for (const spec of specs) {
      const placement = this.placements.list().find((item) => item.id === spec.id);
      if (!placement) this.placements.add({ id: spec.id, width: spec.layout.columns, height: spec.layout.rows });
      else if (placement.width !== spec.layout.columns || placement.height !== spec.layout.rows) {
        this.placements.move(spec.id, placement.row, Math.min(placement.column, 12 - spec.layout.columns));
        this.placements.resize(spec.id, spec.layout.columns, spec.layout.rows);
      }
    }
  }
  private gridCellAt(clientX: number, clientY: number): { row: number; column: number } {
    const bounds = this.grid.getBoundingClientRect();
    const gap = Number.parseFloat(getComputedStyle(this.grid).columnGap) || 16;
    const width = Math.max(1, (this.grid.clientWidth - gap * (this.placements.columns - 1)) / this.placements.columns);
    const column = window.matchMedia?.('(max-width: 920px)').matches ? 0 : Math.max(0, Math.min(this.placements.columns - 1, Math.floor((clientX - bounds.left) / (width + gap))));
    const rowHeight = Number.parseFloat(getComputedStyle(this.grid).gridAutoRows) || 118;
    const row = Math.max(0, Math.floor((clientY - bounds.top) / (rowHeight + gap)));
    return { row, column };
  }
  private startPointerDrag(id: string, handle: HTMLElement, event: PointerEvent): void {
    if (event.button !== 0 || this.pointerDrag) return;
    if (event.target instanceof Element && event.target.closest('button, summary, a, input, select, textarea')) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    this.pointerDrag = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, handle, active: false };
    document.addEventListener('keydown', this.onPointerDragKeydown);
  }
  private readonly onPointerDragKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.pointerDrag?.active) return;
    event.preventDefault(); this.cancelPointerDrag();
  };
  private movePointerDrag(event: PointerEvent): void {
    const drag = this.pointerDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
    event.preventDefault();
    if (!drag.active) {
      drag.active = true; this.draggingId = drag.id; this.grid.classList.add('grid-interacting');
      this.cards.get(drag.id)?.element.classList.add('is-dragging');
    }
    this.previewPointerCell(event.clientX, event.clientY);
  }
  private previewPointerCell(clientX: number, clientY: number): void {
    if (!this.draggingId) return;
    const cell = this.gridCellAt(clientX, clientY);
    const moving = this.placements.list().find((item) => item.id === this.draggingId);
    const column = moving ? Math.min(cell.column, this.placements.columns - moving.width) : cell.column;
    this.applyPlacements(this.placements.previewMove(this.draggingId, cell.row, column));
  }
  private finishPointerDrag(event: PointerEvent, commit: boolean): void {
    const drag = this.pointerDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.active && commit) {
      const bounds = this.grid.getBoundingClientRect();
      const inside = event.clientX >= bounds.left && event.clientX < bounds.right && event.clientY >= bounds.top && event.clientY < bounds.bottom;
      if (inside) { this.previewPointerCell(event.clientX, event.clientY); this.commitPlacementPreview(); }
      else this.placements.cancelPreview();
    } else this.placements.cancelPreview();
    this.endPointerDrag();
  }
  private cancelPointerDrag(): void {
    if (!this.pointerDrag) return;
    this.placements.cancelPreview(); this.endPointerDrag();
  }
  private endPointerDrag(): void {
    const drag = this.pointerDrag;
    document.removeEventListener('keydown', this.onPointerDragKeydown);
    this.pointerDrag = null;
    if (drag?.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    this.draggingId = null;
    this.grid.classList.remove('grid-interacting');
    this.applyPlacements(this.placements.list());
    for (const card of this.cards.values()) card.element.classList.remove('is-dragging');
  }
  private applyPlacements(placements: ReturnType<ChartGridPlacementState['preview']>): void {
    const mobile = window.matchMedia?.('(max-width: 920px)').matches;
    const signature = this.placementSignature(placements, mobile);
    if (signature === this.appliedPlacementSignature) return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const shouldAnimate = this.grid.classList.contains('grid-interacting') && !reducedMotion;
    const before = shouldAnimate ? this.cardPositions() : undefined;
    const mobileRows = mobile ? stackedChartRows(placements) : null;
    const rows = Math.max(8, ...placements.map((item) => item.row + item.height));
    this.grid.style.setProperty('--grid-preview-rows', String(rows));
    for (const placement of placements) {
      const card = this.cards.get(placement.id)?.element;
      if (!card) continue;
      card.style.gridColumn = mobile ? '1 / -1' : `${placement.column + 1} / span ${placement.width}`;
      card.style.gridRow = `${(mobileRows?.get(placement.id) ?? placement.row) + 1} / span ${placement.height}`;
      card.style.setProperty('--card-rows', String(placement.height));
    }
    this.appliedPlacementSignature = signature;
    if (before) this.animateCardPositions(before);
    else if (reducedMotion) for (const card of this.cards.values()) card.element.getAnimations().forEach((animation) => animation.cancel());
  }
  private readonly onViewportResize = (): void => this.applyPlacements(this.placements.list());
  private commitPlacementPreview(): void {
    const movedId = this.draggingId;
    const before = this.cardPositions();
    const placements = this.placements.commitPreview();
    const spatialOrder = [...placements].sort((a, b) => a.row - b.row || a.column - b.column);
    spatialOrder.forEach((placement, order) => {
      const chart = this.charts.get(placement.id);
      if (chart) this.charts.move(placement.id, { ...chart.layout, columns: placement.width, rows: placement.height, order });
    });
    if (movedId) this.announceMove(movedId, spatialOrder.findIndex((item) => item.id === movedId));
    void this.renderCharts(); this.animateCardPositions(before);
  }

  private placementSignature(placements: ReturnType<ChartGridPlacementState['preview']>, mobile = window.matchMedia?.('(max-width: 920px)').matches): string {
    return JSON.stringify([mobile, placements.map(({ id, row, column, width, height }) => [id, row, column, width, height])]);
  }
  private cardPositions(): Map<string, DOMRect> { return new Map([...this.cards].map(([id, card]) => [id, card.element.getBoundingClientRect()])); }
  private animateCardPositions(before: Map<string, DOMRect>): void {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    for (const [id, card] of this.cards) {
      const old = before.get(id); if (!old) continue;
      // Read the currently visible position before cancelling, so frequent pointer updates
      // retarget from where each neighbor actually is instead of snapping to its old cell.
      card.element.getAnimations().forEach((animation) => animation.cancel());
      if (reducedMotion || id === this.draggingId) continue;
      const next = card.element.getBoundingClientRect(); const dx = old.left - next.left; const dy = old.top - next.top;
      if ((!dx && !dy) || typeof card.element.animate !== 'function') continue;
      card.element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 260, easing: 'cubic-bezier(.22,.8,.25,1)' });
    }
  }
  private announceMove(id: string, index: number): void {
    const spec = this.charts.get(id); if (spec) this.live.textContent = this.t('chartMoved', this.displayTitle(spec), index + 1);
  }
  private resize(id: string, delta: number): void {
    const chart = this.charts.get(id); const placement = this.placements.list().find((item) => item.id === id);
    if (!chart || !placement) return;
    const width = Math.max(3, Math.min(12 - placement.column, chart.layout.columns + delta * 2));
    const height = Math.max(2, Math.min(8, chart.layout.rows + delta));
    this.resizePlacement(id, width, height);
  }
  private resizePlacement(id: string, width: number, height: number): void {
    this.placements.resize(id, width, height);
    this.placements.list().forEach((item) => {
      const spec = this.charts.get(item.id); if (spec) this.charts.move(item.id, { ...spec.layout, columns: item.width, rows: item.height });
    });
    void this.renderCharts();
  }
}
