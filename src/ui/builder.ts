import type { ChartSpec, NewChartSpec } from '../charts/types';
import { CHART_KINDS } from '../charts/types';
import { addCondition, addFilterGroup, emptyFilterGroup, removeFilterAt, updateFilterAt } from './filters';
import { translate, type MessageKey } from './i18n';
import type { Language } from './preferences';
import type { AggregateOp, FilterCondition, FilterGroup } from '../query/types';

const fieldNames: Record<string, [string, string]> = {
  market: ['Market', 'Thị trường'], roleCategories: ['Role category', 'Nhóm vai trò'], skills: ['Skill', 'Kỹ năng'],
  locations: ['Location pair', 'Cặp địa điểm'], 'locations.country': ['Country', 'Quốc gia'], 'locations.city': ['City', 'Thành phố'],
  workArrangement: ['Work arrangement', 'Hình thức làm việc'], employmentType: ['Employment type', 'Loại việc làm'],
  seniority: ['Seniority', 'Cấp bậc'], experienceMinYears: ['Minimum experience', 'Kinh nghiệm tối thiểu'],
  experienceMaxYears: ['Maximum experience', 'Kinh nghiệm tối đa'], postedAt: ['Posted date', 'Ngày đăng'],
  expiresAt: ['Expiry date', 'Ngày hết hạn'], lastObservedAt: ['Last observed date', 'Ngày quan sát gần nhất'], status: ['Status', 'Trạng thái'], payType: ['Pay type', 'Loại lương'],
  payMin: ['Minimum pay', 'Lương tối thiểu'], payMax: ['Maximum pay', 'Lương tối đa'], currency: ['Currency', 'Tiền tệ'],
  payPeriod: ['Pay period', 'Kỳ lương'], grossNet: ['Gross/net basis', 'Trước/sau thuế'], source: ['Source', 'Nguồn'],
};
const groupFields = ['market', 'roleCategories', 'skills', 'locations', 'locations.country', 'locations.city', 'workArrangement', 'employmentType', 'seniority', 'postedAt', 'expiresAt', 'lastObservedAt', 'status', 'currency', 'payType', 'payPeriod', 'grossNet'];
const numericFields = ['experienceMinYears', 'experienceMaxYears', 'payMin', 'payMax'];
const operators: Array<[FilterCondition['op'], MessageKey]> = [
  ['equals', 'equals'], ['notEquals', 'notEquals'], ['contains', 'contains'], ['oneOf', 'oneOf'],
  ['gt', 'greaterThan'], ['gte', 'atLeast'], ['lt', 'lessThan'], ['lte', 'atMost'], ['between', 'between'], ['isUnknown', 'isUnknown'], ['isKnown', 'isKnown'],
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}
function select(options: Array<[string, string]>, value: string, label: string, name: string): HTMLSelectElement {
  const control = el('select'); control.name = name; control.setAttribute('aria-label', label);
  for (const [optionValue, optionLabel] of options) {
    const option = el('option'); option.value = optionValue; option.textContent = optionLabel; option.selected = optionValue === value; control.append(option);
  }
  return control;
}
function labeled(label: string, control: HTMLElement): HTMLLabelElement {
  const wrapper = el('label', 'form-field'); const caption = el('span'); caption.textContent = label; wrapper.append(caption, control); return wrapper;
}
function fieldLabel(language: Language, field: string): string { return fieldNames[field]?.[language === 'vi' ? 1 : 0] ?? field; }
function defaultFilters(existing?: ChartSpec): FilterGroup {
  const filters = existing?.query.filters;
  if (filters?.kind === 'group') return clone(filters);
  return filters ? { kind: 'group', logic: 'and', children: [clone(filters)] } : emptyFilterGroup();
}

export type BuilderOptions = {
  language: Language;
  existing?: ChartSpec;
  onSave: (spec: NewChartSpec) => void;
  onClose: () => void;
};

export function openChartBuilder(options: BuilderOptions): HTMLDialogElement {
  const { language, existing, onSave, onClose } = options;
  const t = (key: MessageKey) => translate(language, key);
  const dialog = el('dialog', 'chart-builder-dialog');
  const form = el('form', 'chart-builder-form'); form.method = 'dialog';
  const closeBuilder = () => { if (dialog.open) dialog.close(); dialog.remove(); onClose(); };
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeBuilder(); });
  let filterModel = defaultFilters(existing);
  const header = el('header', 'chart-builder-heading');
  const heading = el('h2'); heading.id = 'chart-builder-title'; heading.textContent = existing ? t('editChart') : t('chartBuilder');
  dialog.setAttribute('aria-labelledby', heading.id);
  const close = el('button', 'icon-button'); close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', t('closeBuilder')); close.title = t('closeBuilder');
  close.addEventListener('click', closeBuilder);
  header.append(heading, close); form.append(header);

  const setup = el('fieldset', 'builder-core-fields');
  const setupLegend = el('legend'); setupLegend.textContent = t('chartSetup'); setup.append(setupLegend);

  const titleInput = el('input'); titleInput.type = 'text'; titleInput.name = 'title'; titleInput.required = true; titleInput.maxLength = 80; titleInput.value = existing?.title ?? '';
  setup.append(labeled(t('chartTitle'), titleInput));
  const kindControl = select(CHART_KINDS.map((kind) => [kind, t(kind)]), existing?.kind ?? 'bar', t('chartType'), 'kind');
  setup.append(labeled(t('chartType'), kindControl));
  const groupControl = select(groupFields.map((field) => [field, fieldLabel(language, field)]), existing?.query.groupBy ?? 'skills', t('groupBy'), 'groupBy');
  setup.append(labeled(t('groupBy'), groupControl));
  const aggregateControl = select((['count', 'percentage', 'average', 'median', 'min', 'max', 'distribution'] as AggregateOp[]).map((op) => [op, t(op)]), existing?.query.aggregate.op ?? 'count', t('aggregate'), 'aggregate');
  setup.append(labeled(t('aggregate'), aggregateControl));
  const numericControl = select(numericFields.map((field) => [field, fieldLabel(language, field)]), existing?.query.aggregate.field ?? 'experienceMinYears', t('numericField'), 'numericField');
  const numericFieldLabel = labeled(t('numericField'), numericControl);
  setup.append(numericFieldLabel); form.append(setup);

  const scatter = el('fieldset', 'scatter-fields');
  const scatterLegend = el('legend'); scatterLegend.textContent = t('scatter'); scatter.append(scatterLegend);
  const xControl = select(numericFields.map((field) => [field, fieldLabel(language, field)]), existing?.xField ?? 'experienceMinYears', t('xAxis'), 'xField');
  const yControl = select(numericFields.map((field) => [field, fieldLabel(language, field)]), existing?.yField ?? 'payMin', t('yAxis'), 'yField');
  scatter.append(labeled(t('xAxis'), xControl), labeled(t('yAxis'), yControl));
  form.append(scatter);

  const formulaFieldset = el('fieldset', 'formula-fields');
  const formulaLegend = el('legend'); formulaLegend.textContent = t('formula'); formulaFieldset.append(formulaLegend);
  const formulaName = el('input'); formulaName.name = 'formulaName'; formulaName.value = existing?.query.calculatedFields[0]?.name ?? '';
  const formulaInput = el('input'); formulaInput.name = 'formula'; formulaInput.value = existing?.query.calculatedFields[0]?.expression ?? ''; formulaInput.placeholder = 'payMin / experienceMinYears';
  formulaFieldset.append(labeled(t('formulaName'), formulaName), labeled(t('formula'), formulaInput));
  const formulaHelp = el('small'); formulaHelp.textContent = t('formulaHelp'); formulaFieldset.append(formulaHelp);
  const formulaDetails = el('details', 'formula-disclosure');
  const formulaSummary = el('summary'); formulaSummary.textContent = t('calculatedFieldOptional');
  formulaDetails.open = Boolean(existing?.query.calculatedFields.length);
  formulaDetails.append(formulaSummary, formulaFieldset); form.append(formulaDetails);

  const pay = el('fieldset', 'pay-profile');
  const payLegend = el('legend'); payLegend.textContent = t('payNotice'); pay.append(payLegend);
  const payType = select([['salary', 'Salary'], ['hourly', 'Hourly'], ['fixed_project', 'Fixed project'], ['unknown', t('statusUnknown')]], existing?.query.payProfile?.payType ?? 'salary', t('payType'), 'payType');
  const period = select([['hour', 'Hour'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['project', 'Project'], ['unknown', t('statusUnknown')]], existing?.query.payProfile?.period ?? 'month', t('payPeriod'), 'payPeriod');
  const grossNet = select([['gross', 'Gross'], ['net', 'Net'], ['unknown', t('statusUnknown')]], existing?.query.payProfile?.grossNet ?? 'unknown', t('grossNet'), 'grossNet');
  const currency = el('input'); currency.name = 'currency'; currency.value = existing?.query.payProfile?.currency ?? 'USD'; currency.maxLength = 3; currency.pattern = '[A-Za-z]{3}';
  pay.append(labeled(t('payType'), payType), labeled(t('payPeriod'), period), labeled(t('grossNet'), grossNet), labeled(t('currency'), currency));
  const convertLabel = el('label', 'checkbox-field'); const convert = el('input'); convert.type = 'checkbox'; convert.name = 'convertCurrency'; convert.checked = existing?.query.payProfile?.convert ?? false;
  const convertText = el('span'); convertText.textContent = t('convertCurrency'); convertLabel.append(convert, convertText); pay.append(convertLabel);
  form.append(pay);

  const filtersLegend = el('h3'); filtersLegend.textContent = t('filters'); form.append(filtersLegend);
  const filterTree = el('div', 'filter-tree');
  const renderFilters = () => {
    const root = renderGroup(filterModel, [], language, (next) => { filterModel = next; renderFilters(); });
    (root as HTMLElement & { __filterModel?: FilterGroup }).__filterModel = filterModel;
    filterTree.replaceChildren(root);
  };
  renderFilters();
  form.append(filterTree);

  const unknownLabel = el('label', 'checkbox-field'); const unknown = el('input'); unknown.type = 'checkbox'; unknown.name = 'includeUnknown'; unknown.checked = existing?.query.includeUnknown ?? true;
  const unknownText = el('span'); unknownText.textContent = t('includeUnknown'); unknownLabel.append(unknown, unknownText); form.append(unknownLabel);
  const liveError = el('p', 'form-error'); liveError.setAttribute('role', 'alert'); form.append(liveError);
  const actions = el('div', 'dialog-actions');
  const cancel = el('button', 'secondary-button'); cancel.type = 'button'; cancel.textContent = t('cancel'); cancel.addEventListener('click', closeBuilder);
  const save = el('button', 'primary-button'); save.type = 'submit'; save.textContent = t('save'); actions.append(cancel, save); form.append(actions);

  const updateVisibility = () => {
    const isScatter = kindControl.value === 'scatter';
    const needsNumeric = !['count', 'percentage'].includes(aggregateControl.value) || isScatter;
    scatter.hidden = !isScatter;
    groupControl.disabled = isScatter;
    aggregateControl.disabled = isScatter;
    numericControl.disabled = isScatter || ['count', 'percentage'].includes(aggregateControl.value);
    numericFieldLabel.hidden = !needsNumeric || isScatter;
    formulaDetails.hidden = !needsNumeric || isScatter;
    const payField = needsNumeric && (isScatter ? xControl.value.startsWith('pay') || yControl.value.startsWith('pay') : numericControl.value.startsWith('pay'));
    pay.hidden = !payField && !(needsNumeric && formulaInput.value.includes('pay'));
  };
  kindControl.addEventListener('change', updateVisibility);
  aggregateControl.addEventListener('change', updateVisibility);
  numericControl.addEventListener('change', updateVisibility);
  xControl.addEventListener('change', updateVisibility); yControl.addEventListener('change', updateVisibility);
  formulaInput.addEventListener('input', updateVisibility);
  updateVisibility();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const kind = kindControl.value as ChartSpec['kind'];
    const aggregate = aggregateControl.value as AggregateOp;
    const field = kind === 'scatter' ? yControl.value : numericControl.value;
    const calculatedFields = formulaInput.value.trim() ? [{ name: formulaName.value.trim(), expression: formulaInput.value.trim() }] : [];
    const payField = (field.startsWith('pay') || calculatedFields.some((calc) => /\bpay(?:Min|Max)\b/.test(calc.expression)))
      || (kind === 'scatter' && (xControl.value.startsWith('pay') || yControl.value.startsWith('pay')));
    const profile = payField ? { payType: payType.value, period: period.value, grossNet: grossNet.value as 'gross' | 'net' | 'unknown', currency: currency.value.toUpperCase(), convert: convert.checked } : undefined;
    const query = {
      version: 1 as const, filters: filterModel, calculatedFields,
      groupBy: kind === 'scatter' ? xControl.value : groupControl.value,
      aggregate: { op: kind === 'scatter' ? 'average' as const : aggregate, ...((kind === 'scatter' || !['count', 'percentage'].includes(aggregate)) ? { field: kind === 'scatter' || calculatedFields.length ? calculatedFields[0]?.name ?? field : field } : {}) },
      includeUnknown: unknown.checked, sort: { by: 'value' as const, direction: 'desc' as const }, limit: 20,
      ...(profile ? { payProfile: profile } : {}),
    };
    try {
      onSave({ title: titleInput.value, kind, query, layout: existing?.layout ?? { order: 0, columns: 6, rows: 3 }, ...(kind === 'scatter' ? { xField: xControl.value, yField: yControl.value } : {}) });
      closeBuilder();
    } catch { liveError.textContent = t('chartValidationSummary'); }
  });
  dialog.append(form); document.body.append(dialog); dialog.showModal();
  return dialog;
}

function renderGroup(group: FilterGroup, path: number[], language: Language, changed: (root: FilterGroup) => void): HTMLElement {
  const wrapper = el('fieldset', 'filter-group'); wrapper.dataset.path = JSON.stringify(path);
  const legend = el('legend'); legend.textContent = path.length ? `${translate(language, 'filters')} ${path.join('.')}` : translate(language, 'filters'); wrapper.append(legend);
  const logic = select([['and', translate(language, 'and')], ['or', translate(language, 'or')]], group.logic, translate(language, 'logic'), 'logic');
  logic.addEventListener('change', () => changed(updateGroupLogic(rootGroupFrom(wrapper), path, logic.value as 'and' | 'or')));
  wrapper.append(labeled(translate(language, 'logic'), logic));
  group.children.forEach((child, index) => {
    const childPath = [...path, index];
    if (child.kind === 'group') wrapper.append(renderGroup(child, childPath, language, changed));
    else wrapper.append(renderCondition(child, childPath, language, changed));
  });
  const controls = el('div', 'filter-actions');
  const addCond = el('button'); addCond.type = 'button'; addCond.textContent = translate(language, 'addCondition');
  addCond.addEventListener('click', () => changed(addCondition(rootGroupFrom(wrapper), path, { kind: 'condition', field: 'market', op: 'equals', value: 'IT' })));
  const addGroup = el('button'); addGroup.type = 'button'; addGroup.textContent = translate(language, 'addGroup');
  addGroup.addEventListener('click', () => {
    const root = rootGroupFrom(wrapper);
    const index = group.children.length;
    const withGroup = addFilterGroup(root, path, 'or');
    changed(addCondition(withGroup, [...path, index], { kind: 'condition', field: 'market', op: 'isKnown' }));
  });
  controls.append(addCond, addGroup); wrapper.append(controls);
  return wrapper;
}

function rootGroupFrom(node: HTMLElement): FilterGroup {
  const root = node.closest('dialog')?.querySelector('.filter-tree > .filter-group');
  if (!(root instanceof HTMLElement)) throw new Error('Filter group is no longer available.');
  return (root as HTMLElement & { __filterModel?: FilterGroup }).__filterModel ?? emptyFilterGroup();
}

function updateGroupLogic(root: FilterGroup, path: number[], logic: 'and' | 'or'): FilterGroup {
  const cloneAt = (group: FilterGroup, indices: number[]): FilterGroup => {
    if (!indices.length) return { ...group, logic };
    const children = [...group.children]; const index = indices[0]; const child = children[index];
    if (!child || child.kind !== 'group') return group;
    children[index] = cloneAt(child, indices.slice(1));
    return { ...group, children };
  };
  return cloneAt(root, path);
}

function renderCondition(condition: FilterCondition, path: number[], language: Language, changed: (root: FilterGroup) => void): HTMLElement {
  const wrapper = el('div', 'filter-condition'); wrapper.dataset.path = JSON.stringify(path);
  const fields = Object.keys(fieldNames).map((field) => [field, fieldLabel(language, field)] as [string, string]);
  const field = select(fields, condition.field, translate(language, 'filterField'), 'field');
  const operator = select(operators.map(([op, key]) => [op, translate(language, key)]), condition.op, translate(language, 'filterOperator'), 'operator');
  const value = el('input'); value.name = 'value'; value.value = Array.isArray(condition.value) ? condition.value.join(', ') : condition.value === undefined ? '' : String(condition.value);
  const valueLabel = labeled(translate(language, 'filterValue'), value);
  const write = () => {
    const op = operator.value as FilterCondition['op'];
    let parsedValue: string | number | Array<string | number> | undefined = value.value;
    if (op === 'isKnown' || op === 'isUnknown') parsedValue = undefined;
    else if (op === 'oneOf') parsedValue = value.value.split(',').map((item) => item.trim()).filter(Boolean);
    else if (['gt', 'gte', 'lt', 'lte', 'between'].includes(op)) {
      const parts = value.value.split(',').map((item) => item.trim());
      parsedValue = parts.every((item) => item !== '' && Number.isFinite(Number(item))) ? parts.map(Number) : [];
    }
    const root = rootGroupFrom(wrapper);
    const next = updateFilterAt(root, path, { kind: 'condition', field: field.value, op, ...(parsedValue !== undefined ? { value: parsedValue } : {}) });
    changed(next);
  };
  field.addEventListener('change', write); operator.addEventListener('change', write); value.addEventListener('change', write);
  const remove = el('button'); remove.type = 'button'; remove.textContent = translate(language, 'removeFilter');
  remove.addEventListener('click', () => changed(removeFilterAt(rootGroupFrom(wrapper), path)));
  wrapper.append(labeled(translate(language, 'condition'), field), labeled(translate(language, 'condition'), operator), valueLabel, remove);
  return wrapper;
}

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
