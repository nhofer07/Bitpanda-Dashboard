import { test, expect } from '@playwright/test';
import { mockApp, visualFixture, at } from './fixtures.js';
for (const width of [360, 390, 430]) test(`mobile reports expand without losing primary tasks (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const state = await mockApp(page, visualFixture());
  await page.goto('/#home');
  await expect(page.locator('.portfolio-extra-metrics')).not.toHaveAttribute('open', '');
  await page.locator('.portfolio-extra-metrics > summary').click();
  await expect(page.locator('.portfolio-extra-metrics').getByText('Netto-Einzahlungen', { exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Bereiche im Cockpit' }).getByRole('button', { name: 'Verteilung' }).click();
  await expect(page.locator('#portfolio-allocation')).toBeVisible();
  const cash = page.locator('.allocation-mobile-card').filter({ hasText: 'Cash' });
  await expect(cash).toContainText('3.540,78');
  await expect(cash.locator('small')).toHaveCount(0);
  await expect(cash).not.toContainText('Unrealisiert');
  await page.goto('/#calculator');
  const purchase = page.locator('.mobile-disclosure').filter({ has: page.locator('.average-cost-calculator') });
  await expect(purchase).not.toHaveAttribute('open', '');
  await expect(page.locator('.calculator-results')).toBeVisible();
  await purchase.locator(':scope > summary').click();
  await expect(page.getByLabel('Kaufpreis pro Anteil (€)', { exact: true })).toBeVisible();
  await page.goto('/#profits');
  await page.getByRole('navigation', { name: 'Bereiche der Gewinnauswertung' }).getByRole('button', { name: 'Gewinner & Verlierer' }).click();
  await expect(page.locator('#profit-ranking')).toBeVisible();
  await page.goto('/#fees');
  const costs = page.locator('.mobile-disclosure').filter({ has: page.getByText('Weitere Kosten aus den Kontobuchungen', { exact: true }) });
  await expect(costs).not.toHaveAttribute('open', '');
  await costs.locator(':scope > summary').click();
  await expect(costs.getByRole('heading')).toBeVisible();
  expect(state.accepted).toBe(0);
});

test('mobile cashflow loads history in manageable batches and filtering resets it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = visualFixture();
  fixture.dashboard.transactions = Array.from({ length: 53 }, (_, index) => ({ id: `tx-${index}`, attributes: { type: 'deposit', in_or_out: 'incoming', amount: `${index + 1}`, status: index === 52 ? 'special-status' : 'finished', time: { date_iso8601: at(10) } } }));
  await mockApp(page, fixture);
  await page.goto('/#fiat');
  const cards = page.locator('.mobile-transaction-card');
  await expect(cards).toHaveCount(20);
  await page.getByRole('button', { name: 'Weitere Buchungen anzeigen (33)' }).click();
  await expect(cards).toHaveCount(40);
  await page.getByRole('button', { name: 'Weitere Buchungen anzeigen (13)' }).click();
  await expect(cards).toHaveCount(53);
  await page.getByPlaceholder('Suche nach Status, Datum, Richtung...').fill('special-status');
  await expect(cards).toHaveCount(1);
  await page.getByPlaceholder('Suche nach Status, Datum, Richtung...').fill('');
  await expect(cards).toHaveCount(20);
});

test('desktop cash allocation also shows only its value', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockApp(page, visualFixture());
  await page.goto('/#home');
  const row = page.getByRole('row', { name: 'Cash 3.540,78 €', exact: true });
  await expect(row).toContainText('3.540,78');
  await expect(row.locator('td')).toHaveCount(3);
  await expect(row.locator('td').last()).toBeEmpty();
});

test('desktop summary preserves the six metric grid', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockApp(page, visualFixture()); await page.goto('/#home');
  const grid = page.locator('.portfolio-stats');
  await expect(grid.locator('.metric-card')).toHaveCount(6);
  const layout = await grid.locator('.metric-card').evaluateAll(nodes => nodes.map(node => ({ x: node.offsetLeft, y: node.offsetTop, height: node.offsetHeight })));
  expect(new Set(layout.map(item => item.x)).size).toBe(3);
  expect(new Set(layout.map(item => item.y)).size).toBe(2);
  for (const item of layout) expect(item.height).toBeLessThan(200);
  await grid.screenshot({ path: '../artifacts/ui-review/mobile-audit/desktop-metrics.png' });
});
