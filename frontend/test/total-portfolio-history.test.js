import test from 'node:test';
import assert from 'node:assert/strict';
import { totalPortfolioHistory, INVESTMENT_STARTED_AT } from '../../backend/total-portfolio-history.js';
import { cashflowAdjustedPoints, portfolioPeriodResult } from '../../backend/chart-cashflows.js';

const start = Date.parse(INVESTMENT_STARTED_AT);
const day = 86400000;
const flow = (id, offset, signedAmount, classification = 'deposit') => ({ id, time: start + offset, signedAmount, classification });

test('total curve includes inception and live balance; result equals account net-deposit result', () => {
  const input = [{ time: start + 10 * day, value: 1937.07 }];
  const flows = [flow('deposit', day, 2000), flow('later', 11 * day, 1000), flow('out', 12 * day, -100, 'withdrawal'), flow('refund', 13 * day, 62.93, 'refund')];
  const history = totalPortfolioHistory(input, flows, 2485, new Date(start + 14 * day).toISOString());
  const adjusted = cashflowAdjustedPoints(history.points, history.calculation);
  assert.equal(history.points[0].time, start);
  assert.equal(history.points[0].value, 0);
  assert.equal(history.points[1].gapBefore, true);
  assert.equal(history.points.at(-1).value, 2485);
  assert.equal(portfolioPeriodResult(history.points, history.calculation).profit, -415);
  assert.equal(adjusted.at(-1).adjustedValue - adjusted[0].adjustedValue, -415);
  assert.equal(adjusted.at(-1).adjustedValue, 2485);
  assert.deepEqual(input, [{ time: start + 10 * day, value: 1937.07 }]);
});

test('official bucket flows and later live flows counted exactly once', () => {
  const points = [1, 2, 3].map(n => ({ time: start + n * day, value: 1000 }));
  const flows = [flow('initial', 1000, 1000), flow('bucket', 2.5 * day, 500), flow('live', 5 * day, 100)];
  const history = totalPortfolioHistory(points, flows, 1500, new Date(start + 6 * day).toISOString(), new Date(start + 3.5 * day).toISOString());
  assert.equal(history.calculation.find(f => f.id === 'bucket').time, start + 2 * day);
  assert.equal(history.calculation.find(f => f.id === 'live').time, start + 5 * day);
  assert.equal(portfolioPeriodResult(history.points, history.calculation).profit, -100);
});

test('does not invent a current balance when valuation is unavailable', () => {
  const history = totalPortfolioHistory([{ time: start + day, value: 900 }], [flow('in', 1000, 1000)], undefined, new Date(start + 2 * day).toISOString());
  assert.equal(history.points.at(-1).time, start + day);
  assert.equal(portfolioPeriodResult(history.points, history.calculation).profit, -100);
});
