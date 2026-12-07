import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.js';

test('independent browsers merge legacy watchlists and share removals', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  let saved = [];
  const pages = [];
  try {
    for (const [index, context] of contexts.entries()) {
      const page = await context.newPage(); pages.push(page);
      await mockApp(page);
      await page.addInitScript(symbol => {
        if (!localStorage.getItem('bitpanda-dashboard-market-watchlist-server-migrated')) localStorage.setItem('bitpanda-dashboard-market-watchlist', JSON.stringify([{ symbol, name: symbol, category: 'crypto' }]));
      }, index === 0 ? 'ETH' : 'SOL');
      await page.route('**/api/watchlist', route => {
        if (route.request().method() === 'PATCH') {
          const { add, remove } = route.request().postDataJSON();
          const map = new Map(saved.filter(i => !remove.includes(i.symbol)).map(i => [i.symbol, i]));
          for (const item of add) map.set(item.symbol, item);
          saved = [...map.values()];
        }
        return route.fulfill({ json: saved });
      });
      await page.goto('/');
      await expect.poll(() => saved.length).toBe(index + 1);
    }
    await pages[0].reload();
    const list = pages[0].locator('.portfolio-watchlist-card');
    await expect(list.locator('.position-card')).toHaveCount(2);
    await list.locator('.position-card').filter({ hasText: 'ETH' }).getByRole('button', { name: 'Entfernen', exact: true }).click();
    await expect.poll(() => saved.map(i => i.symbol)).toEqual(['SOL']);
    await pages[1].reload();
    await expect(pages[1].locator('.portfolio-watchlist-card .position-card')).toHaveCount(1);
    await expect(pages[1].locator('.portfolio-watchlist-card')).toContainText('SOL');
    expect(saved.map(i => i.symbol)).toEqual(['SOL']);
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
