import fs from 'node:fs/promises';
import { calendarDate } from './performance-calendar.js';
import { dailyPortfolio } from './daily-portfolio.js';

// Binary search also handles Vienna's 23/25-hour daylight-saving days.
export function dayStart(now) {
  const key = calendarDate(now);
  let low = now - 27 * 3600000, high = now;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (calendarDate(middle) === key) high = middle;
    else low = middle;
  }
  return high;
}

export async function recordDailyOpening(file, data) {
  let openings;
  try { openings = JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; openings = {}; }
  const time = Date.parse(data.loadedAt);
  const key = calendarDate(time);
  const value = data.portfolio?.totalValue;
  const start = key ? dayStart(time) : NaN;
  // Upgrade only a partial intraday recording, never an established opening.
  // This also repairs the first deployment, which previously used update time.
  if (key && (!openings[key] || openings[key].partial)) {
    const midnightSample = (data.snapshots || []).filter(p => {
      const recorded = Date.parse(p.createdAt);
      return recorded >= start && recorded <= start + 120000 && recorded <= time
        && Number.isFinite(p.totalValue) && p.totalValue >= 0;
    }).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
    const historic = midnightSample ? null : dailyPortfolio({ ...data, dailyOpenings: {} }, {}, time);
    const baseline = midnightSample ? { time: start, value: midnightSample.totalValue }
      : historic?.first?.time === start && !historic.partial ? historic.first : null;
    if (baseline) {
      openings[key] = { time: start, value: baseline.value, checkedAt: data.loadedAt, partial: false,
        source: midnightSample ? 'saved-midnight' : 'api-midnight',
        ...(openings[key] ? { previousPartial: openings[key] } : {}) };
      await fs.writeFile(`${file}.tmp`, JSON.stringify(openings), { mode: 0o600 });
      await fs.rename(`${file}.tmp`, file);
    }
  }
  if (key && !openings[key] && !data.portfolioHistoryWarning && Number.isFinite(value) && value >= 0) {
    const complete = time - start <= 120000;
    openings[key] = { time: complete ? start : time, value, checkedAt: data.loadedAt, partial: !complete };
    await fs.writeFile(`${file}.tmp`, JSON.stringify(openings), { mode: 0o600 });
    await fs.rename(`${file}.tmp`, file);
  }
  return openings;
}
