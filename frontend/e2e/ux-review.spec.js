import { test, expect } from '@playwright/test';
import { mockApp, visualFixture } from './fixtures.js';
import { NAVIGATION_GROUPS } from '../src/components/navigationItems.js';

for (const width of [360, 768, 1440]) {
  test(`ETF results distinguish sales from open gains and keep all totals visible (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const state = await mockApp(page, visualFixture());
    await page.goto('/#profits');
    await page.getByRole('button', { name: 'ETF 1', exact: true }).click();
    const summary = page.locator('#profit-summary');
    const realized = summary.getByRole('button', { name: 'Realisiert', exact: true });
    const unrealized = summary.getByRole('button', { name: 'Unrealisiert', exact: true });
    const combined = summary.getByRole('button', { name: 'Gesamt', exact: true });
    await expect(realized).toContainText('0,00 €');
    await expect(unrealized).toContainText('823,00 €');
    await expect(combined).toContainText('823,00 €');
    await expect(realized).toHaveAttribute('aria-pressed', 'true');
    await unrealized.click();
    await expect(unrealized).toHaveAttribute('aria-pressed', 'true');
    await expect(summary.getByRole('status')).toContainText('auch ohne Verkauf');
    await expect(page.locator('.category-profit-amount')).toHaveText('823,00 €');
    await combined.click();
    await expect(summary.getByRole('status')).toContainText('Ohne Dividenden');
    await realized.click();
    await expect(page.locator('.category-profit-amount')).toHaveText('0,00 €');
    await expect(page.locator('.profit-cost-details')).not.toHaveAttribute('open', '');
    await page.locator('.profit-cost-details > summary').click();
    await expect(page.locator('.profit-cost-details .stats-grid')).toBeVisible();
    expect(state.accepted).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('all desktop pages stay directly reachable with a visible active destination', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await mockApp(page, visualFixture());
  await page.goto('/#home');
  const navigation = page.getByRole('navigation', { name: 'Hauptbereiche' });
  for (const group of NAVIGATION_GROUPS) for (const item of group.items) {
    const button = navigation.getByRole('button', { name: item.label, exact: true });
    await button.click();
    await expect(page).toHaveURL(new RegExp(`#${item.id}$`));
    await expect(page.locator('.desktop-page-title h1')).toHaveText(item.label);
    await expect(button).toHaveAttribute('aria-current', group.items.length > 1 ? 'page' : 'true');
  }
  expect(state.accepted).toBe(0);
});

test('missing open valuation stays unavailable in totals and the ETF category', async ({ page }) => {
  const fixture = visualFixture();
  fixture.dashboard.openPositions.find(asset => asset.category === 'etf').unrealizedProfit = null;
  await mockApp(page, fixture);
  await page.goto('/#profits');
  await page.getByRole('button', { name: 'ETF 1', exact: true }).click();
  const summary = page.locator('#profit-summary');
  await expect(summary.getByRole('button', { name: 'Realisiert', exact: true })).toContainText('0,00 €');
  await expect(summary.getByRole('button', { name: 'Unrealisiert', exact: true })).toContainText('Bewertung unvollständig');
  await summary.getByRole('button', { name: 'Unrealisiert', exact: true }).click();
  await expect(page.locator('.category-profit-amount')).toHaveText('–');
  await expect(page.locator('.category-summary-card')).toContainText('Bewertung unvollständig');
});
