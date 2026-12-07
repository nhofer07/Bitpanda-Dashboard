import { test, expect } from '@playwright/test';
import { mockApp, visualFixture } from './fixtures.js';
for (const width of [390, 1440]) test(`AI page spacing (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1100 });
  await mockApp(page, visualFixture());
  await page.goto('/#ai');
  await expect(page.locator('.ai-analysis')).toBeVisible();
  await page.screenshot({ path: `../artifacts/ui-review/ai-spacing-${width}.png`, fullPage: true });
  const inset = width <= 600 ? 18 : 24;
  for (const card of await page.locator('.ai-analysis-view > .table-card').all()) {
    expect(await card.evaluate(el => parseFloat(getComputedStyle(el).paddingLeft))).toBe(inset);
  }
  expect(await page.locator('.ai-analysis .section-heading').evaluate(el => getComputedStyle(el).padding)).toBe('0px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Asset analysieren', exact: true }).click();
  await page.getByPlaceholder('Name oder Symbol').fill('Bitcoin');
  await page.clock.runFor(300);
  await page.getByRole('button', { name: 'Bitcoin · BTC', exact: true }).click();
  await expect(page.locator('.ai-analysis')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `../artifacts/ui-review/ai-asset-spacing-${width}.png`, fullPage: true });
});
