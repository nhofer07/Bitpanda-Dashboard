import { portfolioHistoryCashflows } from './portfolio-history-cashflows.js';

// Account inception supplied by the account owner: midnight Europe/Vienna.
export const INVESTMENT_STARTED_AT = '2025-11-10T00:00:00+01:00';

export function totalPortfolioHistory(points, cashflows, currentValue, loadedAt, coverageEndAt) {
  const start = Date.parse(INVESTMENT_STARTED_AT);
  const end = Date.parse(loadedAt);
  const byTime = new Map(points.filter(p => p.time >= start && (!Number.isFinite(end) || p.time <= end)).map(p => [p.time, { ...p }]));
  if (Number.isFinite(end) && end > start && Number.isFinite(currentValue) && currentValue >= 0) {
    byTime.set(end, { time: end, value: currentValue, savedObservation: true });
  }
  if (!byTime.size) return { points: [], calculation: [], markers: [] };
  const history = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (history[0].time > start) {
    history[0] = { ...history[0], gapBefore: true };
    history.unshift({ time: start, value: 0, reconstructed: true, inception: true });
  }
  // Same definition as the account's net deposits: refunds are earnings,
  // rather than new invested capital. Preserve the original observations.
  const flows = cashflows.filter(f => f.classification !== 'refund' && f.time >= start && f.time <= history.at(-1).time);
  const official = history.filter(p => !p.savedObservation && !p.inception);
  const buckets = portfolioHistoryCashflows(official, flows, coverageEndAt);
  const mapped = new Map(buckets.calculation.map(f => [f.id, f]));
  const markers = new Map(buckets.markers.map(f => [f.id, f]));
  return {
    points: history,
    calculation: flows.map(f => mapped.get(f.id) || f),
    markers: flows.map(f => markers.get(f.id) || f)
  };
}
