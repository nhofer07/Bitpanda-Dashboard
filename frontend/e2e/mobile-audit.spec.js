import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { mockApp, visualFixture } from './fixtures.js';
import { NAVIGATION_GROUPS } from '../src/components/navigationItems.js';
test.use({ hasTouch: true, isMobile: true });
const views = [...NAVIGATION_GROUPS.flatMap(group => group.items.map(item => item.id)), 'settings'];
for (const width of [320, 360, 390, 430]) test(`complete mobile audit ${width}`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: 844 });
  const state = await mockApp(page, visualFixture());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const report = [];
  await mkdir('../artifacts/ui-review/mobile-audit', { recursive: true });
  for (const view of views) {
    await page.goto(`/#${view}`);
    await expect(page.locator('.mobile-page-title')).toBeVisible();
    await expect.poll(() => page.locator('.app-content .loading-state').count()).toBe(0);
    await page.evaluate(() => document.fonts.ready);
    report.push(await page.evaluate(view => {
      const content = document.querySelector('.app-content');
      const visible = element => { const r = element.getBoundingClientRect(); return r.width && r.height && getComputedStyle(element).visibility !== 'hidden'; };
      return { view, height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth,
        smallTargets: [...content.querySelectorAll('button, select, input, summary, a')].filter(visible).map(el => ({ text: (el.innerText || el.getAttribute('aria-label') || el.placeholder || el.tagName).slice(0,80), height: Math.round((el.type === 'checkbox' ? el.closest('label') || el : el).getBoundingClientRect().height), width: Math.round((el.type === 'checkbox' ? el.closest('label') || el : el).getBoundingClientRect().width) })).filter(r => r.height < 44 || r.width < 24),
        headings: [...content.querySelectorAll('h2,h3')].filter(visible).map(el => ({ text: el.innerText, y: Math.round(el.getBoundingClientRect().top + scrollY) })) };
    }, view));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), view).toBe(true);
    expect(report.at(-1).smallTargets, `${view}: small touch targets`).toEqual([]);
    await page.screenshot({ path: `../artifacts/ui-review/mobile-audit/${width}-${view}.png`, fullPage: true });
  }
  await writeFile(`../artifacts/ui-review/mobile-audit/report-${width}.json`, JSON.stringify(report, null, 2));
  expect(errors).toEqual([]);
  expect(state.accepted).toBe(0);
});
