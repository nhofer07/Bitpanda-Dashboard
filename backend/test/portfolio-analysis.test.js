import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portfolioAllocation, portfolioPrompt } from '../portfolio-analysis.js';
test('allocation excludes missing prices and sends weights without private amounts', () => {
  const context = portfolioAllocation([
    { assetKey: 'BTC', name: 'Bitcoin', category: 'crypto', currentValue: 300, balance: 99 },
    { assetKey: 'ETF', name: 'ETF', category: 'etf', currentValue: 100 },
    { assetKey: 'X', currentValue: null },
    { assetKey: 'OLD', currentValue: 0 }
  ], '2026-11-21');
  assert.equal(context.missingValuations, 1);
  assert.deepEqual(context.holdings.map(p => p.weight), [75, 25]);
  const prompt = portfolioPrompt({ ...context, apiKey: 'SECRET', holdings: context.holdings.map(p => ({ ...p, balance: 99 })) }, 'Mehrere Jahre', 'Mittel', 'Wie gut verteilt?');
  assert.match(prompt, /Wie gut verteilt/);
  assert.match(prompt, /ETF-Bestandteile/);
  assert.doesNotMatch(prompt, /SECRET|balance|currentValue/);
});
test('rejects empty or malformed allocations', () => {
  for (const context of [{ holdings: [] }, { holdings: [{ symbol: 'X', name: 'X', category: 'crypto', weight: -1 }] }, { holdings: [{ symbol: 'X', name: 'X', category: 'crypto', weight: 50 }] }]) {
    assert.throws(() => portfolioPrompt(context, 'Mehrere Jahre', 'Mittel'));
  }
});
