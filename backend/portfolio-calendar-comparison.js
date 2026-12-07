import { buildPortfolioDays, calendarDate } from './performance-calendar.js';

// Compare completed bucket closes with actual saved calendar observations.
// Never infer an intraday valuation from a daily result or interpolate values.
export function comparePortfolioWithCalendar(points = [], calendar = {}, coverageEndAt) {
  const coverage = Date.parse(coverageEndAt);
  const gaps = points.slice(1).map((p, i) => p.time - points[i].time).filter(n => n > 0).sort((a, b) => a - b);
  const interval = gaps[Math.floor(gaps.length / 2)];
  if (!interval || !Number.isFinite(coverage)) return { compared: 0, discrepancies: [] };
  const trusted = p => !p.reconstructed && !p.synthetic && !p.correction;
  const days = buildPortfolioDays({ ...calendar, snapshots: (calendar.snapshots || []).filter(trusted), dailyOpenings: Object.fromEntries(Object.entries(calendar.dailyOpenings || {}).filter(([, p]) => trusted(p))) });
  const observations = [...(calendar.snapshots || []).map(p => ({ time: Date.parse(p.createdAt), value: p.totalValue, ...((p.reconstructed || p.synthetic || p.correction) ? { untrusted: true } : {}) })),
    ...[...days.values()].flatMap(day => [day.first, day.last])]
    .filter(p => !p.untrusted && !p.reconstructed && !p.synthetic && !p.correction && Number.isFinite(p.time) && Number.isFinite(p.value) && p.value >= 0)
    .sort((a, b) => a.time - b.time);
  let compared = 0;
  const discrepancies = [];
  let cursor = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const point = points[i], closeTime = point.time + interval;
    if (points[i + 1].time - point.time !== interval || closeTime > coverage || !Number.isFinite(point.value)) continue;
    while (cursor < observations.length && observations[cursor].time < closeTime) cursor++;
    const reference = [observations[cursor - 1], observations[cursor]].filter(Boolean)
      .sort((a, b) => Math.abs(a.time - closeTime) - Math.abs(b.time - closeTime))[0];
    if (!reference || Math.abs(reference.time - closeTime) > 120000 || reference.time > coverage) continue;
    compared++;
    const difference = point.value - reference.value;
    if (Math.abs(difference) > Math.max(10, reference.value * .005)) discrepancies.push({
      time: point.time, closeTime, calendarDay: calendarDate(closeTime), value: point.value,
      calendarValue: reference.value, referenceTime: reference.time, difference
    });
  }
  return { compared, discrepancies };
}

// A daily total cannot correct an intraday bucket. Require independent saved
// readings on both sides of its close, with no intervening payment.
export function reconcilePortfolioWithCalendar(points = [], snapshots = [], cashflows = [], coverageEndAt) {
  const coverage = Date.parse(coverageEndAt);
  const gaps = points.slice(1).map((p, i) => p.time - points[i].time).filter(n => n > 0).sort((a,b) => a-b);
  const interval = gaps[Math.floor(gaps.length / 2)];
  if (!interval || !Number.isFinite(coverage)) return { points, corrections: [] };
  // Saved readings are compacted to quarter-hour buckets after 48 hours.
  // Allow that actual cadence on both sides, while keeping the reference close
  // to the bucket end. Never interpolate a daily result or bridge a payment.
  const window = Math.min(interval / 4, 15 * 60_000);
  const observations = [...new Map(snapshots.filter(p => !p.reconstructed && !p.synthetic && !p.correction)
    .map(p => [Date.parse(p.createdAt), {time: Date.parse(p.createdAt), value: p.totalValue}])) .values()]
    .filter(p => Number.isFinite(p.time) && Number.isFinite(p.value) && p.value >= 0).sort((a,b) => a.time-b.time);
  const corrections = [];
  const corrected = points.map((point, index) => {
    const closeTime = point.time + interval;
    if (!points[index+1] || points[index+1].time-point.time !== interval || closeTime+window > coverage) return point;
    const before = observations.filter(p => p.time <= closeTime && p.time >= closeTime-window).at(-1);
    const after = observations.find(p => p.time >= closeTime && p.time <= closeTime+window);
    if (!before || !after || after.time-before.time < 30000
        || Math.abs(before.value-after.value) > Math.max(5, Math.min(before.value,after.value)*.005)
        || cashflows.some(f => f.time >= before.time && f.time <= after.time)) return point;
    const reference = closeTime-before.time <= after.time-closeTime ? before : after;
    if (Math.abs(reference.time-closeTime) > 120000) return point;
    if (Math.abs(point.value-reference.value) <= Math.max(10,reference.value*.005)) return point;
    const correction = {originalValue:point.value, referenceValue:reference.value, referenceTime:reference.time,
      comparedAt:closeTime, beforeTime:before.time, afterTime:after.time, source:'calendar-snapshots'};
    corrections.push({time:point.time,...correction});
    return {...point,value:reference.value,correction};
  });
  return {points:corrected,corrections};
}
