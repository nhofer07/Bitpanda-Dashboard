import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { mockApp, visualFixture, at } from './fixtures.js';

function entries(count) {
  return Array.from({ length: count }, (_, index) => ({ id: `booking-${index}`, attributes: { type: 'deposit', in_or_out: 'incoming', amount: '10', status: index === count - 1 ? 'unique-booking' : 'finished', time: { date_iso8601: at(10) } } }));
}
function displayedRows(table, records) {
  return table.locator(records ? '.adaptive-record' : ':scope > table > tbody > tr');
}
for (const width of [1024, 1440]) test(`desktop cashflow previews expand, collapse and retain all totals (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  const fixture = visualFixture(); fixture.dashboard.transactions = entries(33);
  const state = await mockApp(page, fixture);
  await page.goto('/#fiat');
  const column = page.locator('.column-card');
  await expect(column.locator('.transaction-card:visible')).toHaveCount(5);
  const totals = page.locator('.cashflow-stats-grid');
  const totalsBefore = await totals.innerText();
  await column.locator('.booking-more > summary').click();
  await expect(column.locator('.transaction-card:visible')).toHaveCount(33);
  await column.locator('.booking-more > summary').click();
  await expect(column.locator('.transaction-card:visible')).toHaveCount(5);
  await expect(totals).toHaveText(totalsBefore, { useInnerText: true });
  await page.getByRole('button', { name: 'Tabelle', exact: true }).click();
  const table = page.locator('.cashflow-table-card > .adaptive-table');
  await expect(table).toBeVisible();
  const records = await table.evaluate(el => el.classList.contains('is-records'));
  const rows = displayedRows(table, records);
  await expect(rows).toHaveCount(10);
  await table.getByRole('button', { name: 'Weitere 23 Buchungen anzeigen' }).click();
  await expect(rows).toHaveCount(33);
  await table.getByRole('button', { name: 'Weniger anzeigen' }).click();
  await expect(rows).toHaveCount(10);
  await expect(totals).toHaveText(totalsBefore, { useInnerText: true });
  const search = page.getByPlaceholder('Suche nach Status, Datum, Richtung...');
  await search.fill('unique-booking');
  await expect(rows).toHaveCount(1);
  await expect(table.locator('.table-preview-controls')).toHaveCount(0);
  await search.fill(''); await expect(rows).toHaveCount(10);
  expect(state.accepted).toBe(0);
  await mkdir('../artifacts/ui-review', { recursive: true });
  await table.screenshot({ path: `../artifacts/ui-review/desktop-booking-preview-${width}.png` });
});

test('long fee lists keep full totals in both collapsed and expanded states', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const fixture = visualFixture();
  fixture.dashboard.profitLoss.assets[0].trades = Array.from({ length: 27 }, (_, i) => ({ id: `fee-${i}`, type: 'sell', year: '2026', time: { date_iso8601: at(10) }, fiat: 100, fee: 1, tradingFee: 1, financingFee: 0 }));
  await mockApp(page, fixture); await page.goto('/#fees');
  const table = page.locator('#fee-trades > .tax-table-scroll > .adaptive-table');
  await expect(table).toBeVisible();
  const records = await table.evaluate(el => el.classList.contains('is-records'));
  const rows = displayedRows(table, records);
  const totals = table.locator(records ? '.adaptive-totals' : ':scope > table > tfoot');
  await expect(rows).toHaveCount(10);
  await expect(totals).toContainText('27,00 €');
  await table.getByRole('button', { name: 'Weitere 17 Einträge anzeigen' }).click();
  await expect(rows).toHaveCount(27); await expect(totals).toContainText('27,00 €');
  await table.getByRole('button', { name: 'Weniger anzeigen' }).click();
  await expect(rows).toHaveCount(10); await expect(totals).toContainText('27,00 €');
  await page.getByLabel('Asset oder Trade-ID suchen').fill('fee-26');
  await expect(rows).toHaveCount(1); await expect(totals).toContainText('1,00 €');
});
