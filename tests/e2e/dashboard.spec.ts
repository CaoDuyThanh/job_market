import { expect, test } from '@playwright/test';

test('renders aggregates, creates a chart, and switches language and theme', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Job Market Explorer' })).toBeVisible();
  await expect(page.locator('.chart-card')).toHaveCount(3);
  await expect(page.locator('.chart-card canvas').first()).toBeVisible();
  const card = page.locator('.chart-card').first();
  for (const name of ['Edit chart', /Aggregate details:/]) {
    const action = card.getByRole('button', { name });
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute('title');
  }
  const moreActions = card.locator('.chart-actions-overflow > summary');
  await expect(moreActions).toHaveAttribute('aria-label', 'More chart actions');
  await page.keyboard.press('Escape');
  await expect(moreActions).toBeFocused();
  for (const name of ['Move earlier', 'Move later', 'Resize chart: Smaller', 'Resize chart: Larger', 'Close chart']) {
    const action = card.getByRole('button', { name });
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute('title');
  }
  await moreActions.click();
  const menu = card.locator('.chart-actions-menu');
  const originalViewport = page.viewportSize();
  for (const width of [originalViewport?.width ?? 1280, 390, 320]) {
    await page.setViewportSize({ width, height: originalViewport?.height ?? 844 });
    const bounds = await menu.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  if (originalViewport) await page.setViewportSize(originalViewport);
  await moreActions.click();
  await expect(page.getByRole('button', { name: 'Refresh data' })).toHaveAttribute('title', 'Refresh data');
  await expect(page.getByText(/Source content is treated as data/)).toHaveCount(0);
  await expect(page.getByText(/does not expose the current WebMCP/)).toHaveCount(0);
  await page.getByRole('button', { name: /Create chart/ }).click();
  const builder = page.getByRole('dialog');
  const builderForm = builder.locator('.chart-builder-form');
  const builderClose = builder.getByRole('button', { name: 'Close chart builder' });
  await expect(builderClose).toBeVisible();
  expect(await builder.evaluate((element) => getComputedStyle(element).overflowY)).toBe('hidden');
  expect(await builderForm.evaluate((element) => getComputedStyle(element).overflowY)).toBe('auto');
  const builderViewport = page.viewportSize()!;
  for (const width of [builderViewport.width, 390]) {
    await page.setViewportSize({ width, height: builderViewport.height });
    expect(await builder.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await builderForm.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.setViewportSize(builderViewport);
  const aggregateControl = builder.getByRole('combobox', { name: 'Aggregate' });
  const numericField = builder.getByRole('combobox', { name: 'Numeric field' });
  const formulaDisclosure = builder.locator('.formula-disclosure');
  const payProfile = builder.locator('.pay-profile');
  await expect(numericField).toBeHidden();
  await expect(formulaDisclosure).toBeHidden();
  await expect(payProfile).toBeHidden();
  await aggregateControl.selectOption('average');
  await expect(numericField).toBeVisible();
  await expect(formulaDisclosure).toBeVisible();
  await formulaDisclosure.locator('summary').click();
  await builder.getByLabel('Calculated field name').fill('Pay per experience');
  await builder.getByLabel('Safe formula').fill('payMin / experienceMinYears');
  await expect(payProfile).toBeVisible();
  await page.setViewportSize({ width: 390, height: builderViewport.height });
  expect(await builderForm.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.setViewportSize(builderViewport);
  await aggregateControl.selectOption('count');
  await expect(numericField).toBeHidden();
  await expect(formulaDisclosure).toBeHidden();
  await expect(payProfile).toBeHidden();
  await aggregateControl.selectOption('average');
  await expect(builder.getByLabel('Calculated field name')).toHaveValue('Pay per experience');
  await builder.getByLabel('Calculated field name').fill('');
  await builder.getByLabel('Safe formula').fill('');
  await aggregateControl.selectOption('count');
  await page.getByLabel('Chart title').fill('Remote role mix');
  await page.getByRole('button', { name: 'Add nested group' }).first().click();
  await page.setViewportSize({ width: 390, height: builderViewport.height });
  expect(await builderForm.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.setViewportSize(builderViewport);
  await page.getByRole('button', { name: 'Save chart' }).click();
  await expect(page.locator('.chart-card')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Remote role mix' })).toBeVisible();
  const createdCard = page.locator('.chart-card').filter({ hasText: 'Remote role mix' }).first();
  await createdCard.getByRole('button', { name: 'Edit chart' }).click();
  await expect(page.getByLabel('Chart title')).toHaveValue('Remote role mix');
  await expect(page.getByRole('button', { name: 'Close chart builder' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await createdCard.getByRole('button', { name: 'Edit chart' }).click();
  await page.getByRole('button', { name: 'Close chart builder' }).click();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await expect(page.getByRole('heading', { name: 'Khám phá thị trường việc làm' })).toBeVisible();
  await page.getByRole('button', { name: 'Đổi giao diện màu' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('resizes a chart with keyboard and pointer without stretching neighbors or reordering it', async ({ page, isMobile }) => {
  await page.goto('/');
  const card = page.locator('.chart-card').first();
  const neighbor = page.locator('.chart-card').nth(1);
  const neighborHeight = (await neighbor.boundingBox())!.height;
  const originalId = await card.getAttribute('data-chart-id');
  const handle = card.getByRole('button', { name: /Resize chart/ });
  if (!isMobile) {
    const originalColumns = await card.evaluate((element) => getComputedStyle(element).gridColumnEnd);
    await handle.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => card.evaluate((element) => getComputedStyle(element).gridColumnEnd)).not.toBe(originalColumns);
  }
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => card.evaluate((element) => (element as HTMLElement).style.getPropertyValue('--card-rows'))).toBe('4');
  await expect(handle).toHaveCSS('opacity', '1');

  const grid = page.locator('.chart-grid');
  const pitches = await grid.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      row: Number.parseFloat(style.gridTemplateRows.split(/\s+/)[0] ?? '') + Number.parseFloat(style.rowGap),
      column: Number.parseFloat(style.gridTemplateColumns.split(/\s+/)[0] ?? '') + Number.parseFloat(style.columnGap),
    };
  });
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + (isMobile ? 0 : pitches.column), box!.y + box!.height / 2 + pitches.row);
  await page.mouse.up();
  await expect.poll(() => card.evaluate((element) => (element as HTMLElement).style.getPropertyValue('--card-rows'))).toBe('5');
  await expect.poll(async () => Math.abs((await neighbor.boundingBox())!.height - neighborHeight)).toBeLessThanOrEqual(1);
  await expect(page.locator('.chart-card').first()).toHaveAttribute('data-chart-id', originalId!);

  const resizedBox = await handle.boundingBox();
  expect(resizedBox).not.toBeNull();
  await page.mouse.move(resizedBox!.x + resizedBox!.width / 2, resizedBox!.y + resizedBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(resizedBox!.x + resizedBox!.width / 2, resizedBox!.y + resizedBox!.height / 2 + pitches.row * 2);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(() => card.evaluate((element) => (element as HTMLElement).style.getPropertyValue('--card-rows'))).toBe('5');
});

test('opens the selected chart aggregates in an accessible modal', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('.chart-card').first();
  const details = card.getByRole('button', { name: /Aggregate details:/ });
  await expect(card.locator('details')).toHaveCount(0);
  await details.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /Aggregate details:/ })).toBeVisible();
  await expect(dialog.getByRole('table')).toHaveCount(1);
  await expect(dialog.getByRole('columnheader')).toHaveCount(4);
  const tableBounds = await dialog.getByRole('table').boundingBox();
  const dialogBounds = await dialog.boundingBox();
  expect(tableBounds).not.toBeNull();
  expect(dialogBounds).not.toBeNull();
  expect(tableBounds!.x).toBeGreaterThanOrEqual(dialogBounds!.x);
  expect(tableBounds!.x + tableBounds!.width).toBeLessThanOrEqual(dialogBounds!.x + dialogBounds!.width);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(details).toBeFocused();

  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await page.locator('.chart-card').first().getByRole('button', { name: /Chi tiết tổng hợp:/ }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Đóng chi tiết tổng hợp' })).toBeVisible();
});

test('keyboard movement reorders cards and announces the new position', async ({ page }) => {
  await page.goto('/');
  const first = page.locator('.chart-card').first();
  const firstId = await first.getAttribute('data-chart-id');
  await first.locator('.chart-actions-overflow > summary').click();
  const moveLater = first.getByRole('button', { name: 'Move later' });
  await moveLater.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.chart-card').nth(1)).toHaveAttribute('data-chart-id', firstId!);
  await expect(page.getByRole('status')).toContainText(/moved to position 2/);
});

test('dragging highlights the source and drop position before reordering', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Native HTML drag behavior is verified only on desktop.');
  await page.goto('/');
  const cards = page.locator('.chart-card');
  const source = cards.nth(0); const target = cards.nth(2);
  const sourceBox = await source.locator('.chart-card-heading').boundingBox();
  const targetBox = await target.boundingBox();
  expect(sourceBox).not.toBeNull(); expect(targetBox).not.toBeNull();
  await page.mouse.move(sourceBox!.x + sourceBox!.width / 2, sourceBox!.y + sourceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(sourceBox!.x + sourceBox!.width / 2 + 12, sourceBox!.y + sourceBox!.height / 2 + 8, { steps: 3 });
  await expect(source).toHaveClass(/is-dragging/);
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height - 6, { steps: 6 });
  await expect(target).toHaveClass(/drop-after/);
  await expect.poll(() => source.evaluate((element) => (element as HTMLElement).style.order)).toBe('2');
  const downPreview = await cards.evaluateAll((elements) => elements.map((element) => ({ id: element.getAttribute('data-chart-id')!, order: Number((element as HTMLElement).style.order) })).sort((a, b) => a.order - b.order).map((entry) => entry.id));
  await page.mouse.up();
  for (const [index, id] of downPreview.entries()) await expect(cards.nth(index)).toHaveAttribute('data-chart-id', id);

  const upwardSource = cards.nth(2); const upwardTarget = cards.nth(0);
  const upwardSourceBox = await upwardSource.locator('.chart-card-heading').boundingBox();
  const upwardTargetBox = await upwardTarget.boundingBox();
  expect(upwardSourceBox).not.toBeNull(); expect(upwardTargetBox).not.toBeNull();
  await page.mouse.move(upwardSourceBox!.x + upwardSourceBox!.width / 2, upwardSourceBox!.y + upwardSourceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(upwardSourceBox!.x + upwardSourceBox!.width / 2 + 12, upwardSourceBox!.y + upwardSourceBox!.height / 2 + 8, { steps: 3 });
  await page.mouse.move(upwardTargetBox!.x + upwardTargetBox!.width / 2, upwardTargetBox!.y + 6, { steps: 6 });
  await expect(upwardTarget).toHaveClass(/drop-before/);
  await expect.poll(() => upwardSource.evaluate((element) => (element as HTMLElement).style.order)).toBe('0');
  const upPreview = await cards.evaluateAll((elements) => elements.map((element) => ({ id: element.getAttribute('data-chart-id')!, order: Number((element as HTMLElement).style.order) })).sort((a, b) => a.order - b.order).map((entry) => entry.id));
  await page.mouse.up();
  for (const [index, id] of upPreview.entries()) await expect(cards.nth(index)).toHaveAttribute('data-chart-id', id);

  const cancelSource = cards.nth(0); const cancelTarget = cards.nth(1);
  const cancelSourceId = await cancelSource.getAttribute('data-chart-id');
  const cancelTargetId = await cancelTarget.getAttribute('data-chart-id');
  const cancelSourceBox = await cancelSource.locator('.chart-card-heading').boundingBox();
  const cancelTargetBox = await cancelTarget.boundingBox();
  expect(cancelSourceBox).not.toBeNull(); expect(cancelTargetBox).not.toBeNull();
  await page.mouse.move(cancelSourceBox!.x + cancelSourceBox!.width / 2, cancelSourceBox!.y + cancelSourceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(cancelSourceBox!.x + cancelSourceBox!.width / 2 + 12, cancelSourceBox!.y + cancelSourceBox!.height / 2 + 8, { steps: 3 });
  await page.mouse.move(cancelTargetBox!.x + cancelTargetBox!.width / 2, cancelTargetBox!.y + cancelTargetBox!.height - 6, { steps: 6 });
  await page.keyboard.press('Escape');
  await expect(cards.nth(0)).toHaveAttribute('data-chart-id', cancelSourceId!);
  await expect(cards.nth(1)).toHaveAttribute('data-chart-id', cancelTargetId!);
});

test('shows actionable source errors and stays usable without browser-agent support', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.agent-status')).toHaveCount(0);
  await expect(page.getByText(/Source content is treated as data/)).toHaveCount(0);
  await page.route('**/sample-jobs.csv', (route) => route.fulfill({ status: 503 }));
  await page.getByRole('button', { name: 'Refresh data' }).click();
  await expect(page.getByRole('alert').last()).toBeVisible();
  await page.unroute('**/sample-jobs.csv');
  await page.getByRole('button', { name: 'Refresh data' }).click();
  await expect(page.locator('.global-error')).toHaveCount(0);
  await expect(page.locator('.chart-card')).toHaveCount(3);
});

test('keeps the chart grid inside mobile viewport', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile viewport project only.');
  await page.goto('/');
  const originalViewport = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  const card = page.locator('.chart-card').first();
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await card.getByRole('button', { name: /Aggregate details:/ }).click();
  const dialog = page.getByRole('dialog');
  const table = dialog.getByRole('table');
  await expect(table).toBeVisible();
  const tableBounds = await table.boundingBox();
  const dialogBounds = await dialog.boundingBox();
  expect(tableBounds).not.toBeNull();
  expect(dialogBounds).not.toBeNull();
  expect(tableBounds!.width).toBeLessThanOrEqual(dialogBounds!.width);
  await expect(dialog.getByRole('columnheader')).toHaveCount(4);
});
