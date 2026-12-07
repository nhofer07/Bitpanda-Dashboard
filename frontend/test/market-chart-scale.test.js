import test from 'node:test';
import assert from 'node:assert/strict';
import { marketPriceDomain, marketTimeFraction } from '../src/components/marketChartScale.js';

test('small fluctuations retain a one percent price window', () => {
  const { min, max, span } = marketPriceDomain([100, 100.01]);
  assert.ok(span >= 1);
  assert.ok(min < 100 && max > 100.01);
});

test('large movements have padding without losing extremes', () => {
  const { min, max, span } = marketPriceDomain([80, 120]);
  assert.equal(span, 48);
  assert.ok(min < 80 && max > 120);
  assert.ok(marketPriceDomain([0, 0]).span > 0);
});

test('irregular samples keep their actual time spacing', () => {
  assert.equal(marketTimeFraction('2026-11-17T10:01:00Z', '2026-11-17T10:00:00Z', '2026-11-17T10:10:00Z'), .1);
});
