import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.js';
const storageKey = 'bitpanda-dashboard-browser-credentials';
for (const migrate of [true, false]) test(`encrypted settings ${migrate ? 'migrate legacy browser keys' : 'do not restore removed keys'}`, async ({ page }) => {
  await mockApp(page);
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ bitpanda: 'old-bp', finnhub: 'old-fh', fusion: 'old-fusion' })), storageKey);
  const writes = [];
  let status = { credentialsStorage: 'encrypted', credentialsMigrationNeeded: migrate, bitpandaConfigured: true, finnhubConfigured: true, fusionConfigured: false };
  await page.route('**/api/settings', async route => {
    if (route.request().method() === 'PUT') {
      writes.push(route.request().postDataJSON());
      status = { ...status, credentialsMigrationNeeded: false, fusionConfigured: true };
    }
    await route.fulfill({ json: status });
  });
  await page.goto('/#settings');
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(null);
  expect(writes).toEqual(migrate ? [{ fusion: 'old-fusion' }] : []);
  await expect(page.getByText(/Deine Keys werden verschlüsselt/)).toBeVisible();
});
