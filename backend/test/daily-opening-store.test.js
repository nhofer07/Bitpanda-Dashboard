import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dayStart, recordDailyOpening } from '../daily-opening-store.js';
import { dailyPortfolio } from '../daily-portfolio.js';
import { buildPortfolioDays } from '../performance-calendar.js';

test('Vienna midnight handles both DST transitions', () => {
  for (const [now, start] of [['2026-03-29T18:00:00Z', '2026-03-28T23:00:00Z'], ['2026-10-25T18:00:00Z', '2026-10-24T22:00:00Z']]) {
    assert.equal(dayStart(Date.parse(now)), Date.parse(start));
  }
});
test('opening survives refreshes and serves as previous close with cashflows', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'daily-opening-'));
  try {
    const file = path.join(dir, 'openings.json');
    const data = { loadedAt: '2026-11-01T23:00:10Z', portfolio: { totalValue: 1000 } };
    await recordDailyOpening(file, data);
    const dailyOpenings = await recordDailyOpening(file, { ...data, portfolio: { totalValue: 2000 } });
    assert.equal(dailyOpenings['2026-11-02'].value, 1000);
    const now = Date.parse('2026-11-02T12:00:00Z');
    const day = dailyPortfolio({ dailyOpenings, loadedAt: new Date(now).toISOString(), portfolio: { totalValue: 1100 } }, {}, now);
    assert.equal(day.gain, 100);
    assert.equal(day.partial, false);
    const days = buildPortfolioDays({ dailyOpenings, snapshots: [{ createdAt: '2026-11-01T12:00:00Z', totalValue: 900 }], now });
    assert.equal(days.get('2026-11-01').last.value, 1000);
    assert.equal(days.get('2026-11-01').gain, 100);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('invalid samples are skipped; late startup is marked partial', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'daily-opening-'));
  try {
    const file = path.join(dir, 'openings.json');
    const data = { loadedAt: '2026-11-02T12:00:00Z', portfolio: { totalValue: 1000 } };
    assert.deepEqual(await recordDailyOpening(file, { ...data, portfolioHistoryWarning: 'bad' }), {});
    const saved = await recordDailyOpening(file, data);
    assert.equal(saved['2026-11-02'].partial, true);
    assert.equal(saved['2026-11-02'].time, Date.parse(data.loadedAt));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});


test('deployment at 13:11 recovers midnight and repairs only the partial opening', async () => {
 const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'daily-opening-'));
 try {
   const file = path.join(dir, 'openings.json');
   const data = { loadedAt: '2026-11-02T12:11:00Z', portfolio: { totalValue: 3153 } };
   await recordDailyOpening(file, data);
   const midnight = Date.parse('2026-11-01T23:00:00Z');
   data.portfolioApiHistory = { available: true, timeframe: 'DAY', loadedAt: data.loadedAt,
     snapshots: [{ createdAt: '2026-11-01T22:50:00Z', totalValue: 3161.06 }, { createdAt: '2026-11-01T23:00:00Z', totalValue: 3162 }] };
   const saved = await recordDailyOpening(file, data);
   assert.equal(saved['2026-11-02'].time, midnight);
   assert.equal(saved['2026-11-02'].value, 3161.06);
   assert.equal(saved['2026-11-02'].partial, false);
   assert.equal(saved['2026-11-02'].previousPartial.value, 3153);
   data.portfolioApiHistory.snapshots[0].totalValue = 9999;
   const unchanged = await recordDailyOpening(file, data);
   assert.equal(unchanged['2026-11-02'].value, 3161.06);
 } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('saved midnight observation is preferred over mutable API history on first deployment', async () => {
 const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'daily-opening-'));
 try {
   const file = path.join(dir, 'openings.json');
   const data = { loadedAt: '2026-11-02T12:11:00Z', portfolio: { totalValue: 3153 },
     snapshots: [{ createdAt: '2026-11-01T23:00:30Z', totalValue: 3161.06 }] };
   const saved = await recordDailyOpening(file, data);
   assert.equal(saved['2026-11-02'].value, 3161.06);
   assert.equal(saved['2026-11-02'].source, 'saved-midnight');
 } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
