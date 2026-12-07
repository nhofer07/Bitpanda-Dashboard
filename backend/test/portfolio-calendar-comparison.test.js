import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePortfolioWithCalendar } from '../portfolio-calendar-comparison.js';
const base = Date.parse('2026-11-23T00:00Z'), hour = 3600000;
const points = [3000, 2700, 2500, 2500].map((value, i) => ({time: base + i * 6 * hour, value}));
const coverage = new Date(base + 24 * hour).toISOString();
const snapshot = (hours, totalValue, extra = {}) => ({createdAt: new Date(base + hours * hour).toISOString(), totalValue, ...extra});
test('matches bucket closes against saved calendar stands without changing data', () => {
  const original = structuredClone(points);
  const result = comparePortfolioWithCalendar(points, {snapshots: [snapshot(6,3001),snapshot(12,3000),snapshot(18,2500)]}, coverage);
  assert.equal(result.compared,3);
  assert.equal(result.discrepancies.length,1);
  assert.equal(result.discrepancies[0].difference,-300);
  assert.equal(result.discrepancies[0].closeTime,base+12*hour);
  assert.deepEqual(points,original);
});
test('does not use start labels, remote daily observations or reconstructed readings', () => {
  for (const snapshots of [[snapshot(0,3000)], [snapshot(12.1,3000)], [snapshot(12,3000,{reconstructed:true})], [snapshot(12,3000,{synthetic:true})]]) {
    assert.equal(comparePortfolioWithCalendar(points,{snapshots},coverage).compared,0);
  }
  assert.equal(comparePortfolioWithCalendar(points,{dailyOpenings:{'2026-11-23':{time:base,value:3000}}},coverage).compared,0);
});
test('ignores incomplete and sparse buckets and tolerates small fluctuations', () => {
  assert.equal(comparePortfolioWithCalendar(points,{snapshots:[snapshot(12,3000)]},new Date(base+10*hour).toISOString()).compared,0);
  assert.equal(comparePortfolioWithCalendar(points.filter((_,i)=>i!==2),{snapshots:[snapshot(12,3000)]},coverage).compared,0);
  assert.equal(comparePortfolioWithCalendar(points,{snapshots:[snapshot(12,2709)]},coverage).discrepancies.length,0);
});

import { reconcilePortfolioWithCalendar } from '../portfolio-calendar-comparison.js';
test('corrects multiple historical buckets only with stable saved calendar evidence', () => {
  const evidence = [6,12].flatMap(h => [snapshot(h-1/60,3100),snapshot(h+1/60,3101)]);
  const result = reconcilePortfolioWithCalendar(points,evidence,[],coverage);
  assert.equal(result.corrections.length,2);
  assert.equal(result.points[0].value,3100);
  assert.equal(result.points[1].value,3100);
  assert.equal(points[1].value,2700);
  assert.equal(result.points[2].value,2500);
});
test('missing calendar data, one-sided, unstable or synthetic data never correct', () => {
  for (const evidence of [[],[snapshot(12,3000)],[snapshot(11.99,3000),snapshot(12.01,3200)], [snapshot(11.99,3000,{synthetic:true}),snapshot(12.01,3000)]]) {
    assert.equal(reconcilePortfolioWithCalendar(points,evidence,[],coverage).corrections.length,0);
  }
  const evidence = [snapshot(11.99,3000),snapshot(12.01,3000)];
  assert.equal(reconcilePortfolioWithCalendar(points,evidence,[{time:base+12*hour,signedAmount:-500}],coverage).corrections.length,0);
  assert.equal(reconcilePortfolioWithCalendar(points,evidence,[],new Date(base+12*hour).toISOString()).corrections.length,0);
});

test('Nov 23 month chart uses compacted calendar readings instead of the false 2531 to 2095 drop', () => {
  const month = [3062.28, 3306.27, 2720.01, 2523.02, 2500].map((value, i) => ({time: base + i * 6 * hour, value}));
  const evidence = [
    ['2026-11-23T05:59:10.499Z', 3000.38], ['2026-11-23T06:14:08.100Z', 3001.54],
    ['2026-11-23T11:59:10.284Z', 3063.65], ['2026-11-23T12:14:08.360Z', 3053.49],
    ['2026-11-23T17:59:07.740Z', 3034.77], ['2026-11-23T18:14:07.563Z', 3033.41],
    ['2026-11-23T23:59:07.804Z', 2523.10], ['2026-11-24T00:14:08.383Z', 2522.48]
  ].map(([createdAt, totalValue]) => ({createdAt, totalValue}));
  const result = reconcilePortfolioWithCalendar(month, evidence, [], new Date(base+30*hour).toISOString());
  assert.deepEqual(result.points.map(p=>p.value), [3000.38,3063.65,3034.77,2523.02,2500]);
  assert.equal(result.corrections.length,3);
  assert.equal(month[2].value,2720.01);
});

test('compacted evidence cannot bridge a payment, outage or use a distant reference', () => {
  const evidence = [snapshot(11.99,3000),snapshot(12.24,3001)];
  assert.equal(reconcilePortfolioWithCalendar(points,evidence,[{time:base+12.1*hour,signedAmount:-500}],coverage).corrections.length,0);
  for (const readings of [
    [snapshot(11.99,3000),snapshot(12.26,3001)],
    [snapshot(11.8,3000),snapshot(12.2,3001)],
    [snapshot(11.99,3000),snapshot(12.24,3030)]
  ]) assert.equal(reconcilePortfolioWithCalendar(points,readings,[],coverage).corrections.length,0);
});
