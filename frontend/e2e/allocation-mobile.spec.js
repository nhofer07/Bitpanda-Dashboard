import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { mockApp, visualFixture } from './fixtures.js';
for (const width of [320, 390, 430]) test(`allocation starts visible with individually expandable categories (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await mockApp(page, visualFixture()); await page.goto('/#home');
  const allocation = page.locator('#portfolio-allocation');
  await expect(allocation).toBeVisible();
  const rows = allocation.locator('details.allocation-mobile-card');
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    await expect(row).not.toHaveAttribute('open', '');
    const summary = row.locator(':scope > summary');
    await expect(summary.locator('.allocation-label')).toBeVisible();
    await expect(summary.locator('.allocation-mobile-percent')).toBeVisible();
    await expect(summary.locator('.allocation-mobile-value')).toBeVisible();
    await expect(row.getByText('Restliche Kostenbasis', { exact: true })).toBeHidden();
  }
  const crypto = rows.filter({ hasText: 'Krypto' });
  await crypto.locator(':scope > summary').click();
  await expect(crypto.getByText('Restliche Kostenbasis', { exact: true })).toBeVisible();
  await expect(rows.filter({ hasText: 'ETF' })).not.toHaveAttribute('open', '');
  await crypto.getByRole('button', { name: 'Positionen anzeigen' }).click();
  await expect(page.locator('#open-positions')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Krypto 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const cash = allocation.locator('.allocation-mobile-cash');
  await expect(cash).toContainText('3.540,78 €');
  await expect(cash.locator('summary, .allocation-mobile-percent, .allocation-mobile-details')).toHaveCount(0);
  await crypto.locator(':scope > summary').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await mkdir('../artifacts/ui-review', { recursive: true });
  await allocation.screenshot({ path: `../artifacts/ui-review/allocation-compact-${width}.png` });
});

test('desktop allocation keeps all category details directly visible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockApp(page, visualFixture()); await page.goto('/#home');
  const allocation = page.locator('#portfolio-allocation');
  const table = allocation.locator('.allocation-table-wrap > .adaptive-table > table');
  await expect(table.getByRole('columnheader', { name: 'Restliche Kostenbasis' })).toBeVisible();
  await expect(table.getByRole('cell', { name: '2.500,00 €', exact: true })).toBeVisible();
});
