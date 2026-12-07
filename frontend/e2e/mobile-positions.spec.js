import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { mockApp, dashboard, asset } from './fixtures.js';

for (const width of [360, 390, 760, 1440]) {
  test(`positions stay compact and accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const positions = Array.from({ length: 8 }, (_, i) => ({ ...asset, assetKey: `ASSET${i}`, name: i === 0 ? 'Sehr langer Name einer internationalen Aktienposition' : `Position ${i}`, displayName: i === 0 ? 'Sehr langer Name einer internationalen Aktienposition' : `Position ${i}`, currentValue: 8000 - i * 500 }));
    await mockApp(page, { dashboard: { ...dashboard, openPositions: positions } });
    await page.goto('/#home');
    const section = page.locator('#open-positions');
    await expect(section.locator('.position-card').first()).toBeVisible();
    if (width <= 760) {
      await expect(section.locator('.position-card:visible')).toHaveCount(5);
      const heights = await section.locator('.position-card:visible').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().height));
      for (const height of heights) expect(height).toBeLessThan(140);
      await section.getByRole('button', { name: 'Alle 8 Positionen anzeigen' }).click();
      await expect(section.locator('.position-card:visible')).toHaveCount(8);
      await section.locator('.position-card-details > summary').first().click();
      await expect(section.locator('.position-card-details').first()).toHaveAttribute('open', '');
      await expect(section.locator('.position-card-details').first().getByText('Restmenge', { exact: true })).toBeVisible();
      await section.locator('.position-card-details > summary').first().click();
      await section.getByRole('button', { name: 'Weniger anzeigen' }).click();
      await expect(section.locator('.position-card:visible')).toHaveCount(5);
    } else {
      await expect(section.locator('.position-card:visible')).toHaveCount(8);
      await expect(section.locator('.mobile-positions-toggle')).toBeHidden();
      await expect(section.locator('.position-card-chart').first()).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await mkdir('../artifacts/ui-review', { recursive: true });
    await section.screenshot({ path: `../artifacts/ui-review/compact-positions-${width}.png` });
  });
}

for (const width of [360, 390]) test(`expanding positions and watchlist reveals their chart (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await mockApp(page, { watchlist: [{ symbol: 'ETH', name: 'Ethereum', category: 'crypto' }] });
  await page.goto('/#home');
  for (const selector of ['#open-positions', '.portfolio-watchlist-card']) {
    const card = page.locator(selector).locator('.position-card').first();
    await expect(card).toBeVisible();
    const chart = card.locator('.position-mobile-chart .position-card-chart');
    await expect(chart).toBeHidden();
    await card.locator('.position-card-details > summary').click();
    await expect(chart).toBeVisible();
    await expect(chart.locator('svg')).toBeVisible();
    await card.screenshot({ path: `../artifacts/ui-review/mobile-audit/expanded-${selector === "#open-positions" ? "position" : "watchlist"}-${width}.png` });
    await card.locator('.position-card-details > summary').click();
    await expect(chart).toBeHidden();
  }
});
