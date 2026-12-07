import { portfolioChartPoints } from './portfolio-chart-points.js';
import { buildChartCashflows, cashflowAdjustedPoints, snapshotCashflows } from './chart-cashflows.js';
import { reconcilePortfolioHistory } from './reconcile-portfolio-history.js';
import { suspiciousPortfolioPoints } from './historical-portfolio-audit.js';
import { portfolioHistoryCashflows } from './portfolio-history-cashflows.js';
import { calendarDate, calendarCashflows } from './performance-calendar.js';

// One definition for today's cockpit, calendar and native widgets. API values
// are bucket closes labelled by their start; use their close times at midnight.
export function dailyPortfolio(data = {}, overrides = {}, now = Date.now()) {
  const key = calendarDate(now);
  const empty = { key, points: [], calculation: [], markers: [], corrections: [], gain: null, profit: null, percent: null, cashflow: 0, partial: true, hasCashflows: false };
  const fixed = data.dailyOpenings?.[key];
  if (fixed) {
    const local = portfolioChartPoints({ snapshots: data.snapshots, currentValue: data.portfolioHistoryWarning ? undefined : data.portfolio?.totalValue, loadedAt: data.loadedAt, historyStartedAt: data.portfolioHistoryStartedAt });
    const observed = [{ ...fixed }, ...local.filter(p => p.time > fixed.time && p.time <= now && calendarDate(p.time) === key)];
    const { calculation, markers, pendingFrom } = snapshotCashflows(observed, buildChartCashflows(data.transactions, overrides));
    const points = observed.filter(p => p.time < pendingFrom);
    const periodFlows = calculation.filter(f => f.time > fixed.time && f.time <= points.at(-1).time);
    const cashflow = periodFlows.reduce((sum, f) => sum + f.signedAmount, 0);
    const last = points.at(-1);
    const gain = points.length > 1 ? last.value - fixed.value - cashflow : null;
    return { ...empty, points: cashflowAdjustedPoints(points, calculation), calculation, markers: markers.filter(f => f.chartTime > fixed.time && f.chartTime <= last.time),
      first: fixed, last, count: points.length, gain, profit: gain,
      percent: gain != null && fixed.value > 0 ? gain / fixed.value * 100 : null,
      cashflow, partial: fixed.partial, hasCashflows: periodFlows.length > 0 };
  }
  const history = data.portfolioApiHistory;
  if (!history?.available || history.timeframe && history.timeframe !== 'DAY') return empty;
  const original = (history.snapshots || []).map(p => ({ time: Date.parse(p.createdAt), value: p.totalValue }))
    .filter(p => Number.isFinite(p.time) && Number.isFinite(p.value) && p.time <= now).sort((a, b) => a.time - b.time);
  const intervals = original.slice(1).map((p, i) => p.time - original[i].time).filter(n => n > 0).sort((a, b) => a - b);
  if (!intervals.length) return empty;
  const interval = intervals[Math.floor(intervals.length / 2)];
  const coverage = Math.min(Date.parse(history.loadedAt) || now, now);
  const closeTime = time => Math.min(time + interval, coverage);
  const local = portfolioChartPoints({ snapshots: data.snapshots, currentValue: data.portfolioHistoryWarning ? undefined : data.portfolio?.totalValue, loadedAt: data.loadedAt, historyStartedAt: data.portfolioHistoryStartedAt });
  const flows = buildChartCashflows(data.transactions, overrides);
  const reconciled = reconcilePortfolioHistory(original, local, flows, history.loadedAt);
  const excluded = new Set(suspiciousPortfolioPoints(reconciled.points, flows).filter(p => !reconciled.points.find(r => r.time === p.time)?.correction).map(p => p.time));
  const retained = reconciled.points.filter(p => !excluded.has(p.time));
  const buckets = portfolioHistoryCashflows(retained, flows, history.loadedAt);
  const points = retained.map(p => ({ ...p, bucketTime: p.time, time: closeTime(p.time) })).filter(p => calendarDate(p.time) === key);
  if (!points.length) return empty;
  const latestTime = Date.parse(data.loadedAt);
  const latestValue = data.portfolio?.totalValue;
  const useCurrent = !data.portfolioHistoryWarning && Number.isFinite(latestValue) && latestValue >= 0
    && Number.isFinite(latestTime) && latestTime <= now && calendarDate(latestTime) === key
    && latestTime >= points.at(-1).time && latestTime > points[0].time;
  if (useCurrent) {
    // The chart API can lag behind the account valuation. Never show an old
    // chart close as today's result beside a newer account balance.
    if (points.at(-1).time === latestTime) points.pop();
    points.push({ time: latestTime, value: latestValue });
  }
  const calculation = useCurrent
    ? calendarCashflows(data.transactions, overrides).map(f => ({ ...f, signedAmount: f.signed }))
    : buckets.calculation.map(f => ({ ...f, time: closeTime(f.time) }));
  const periodFlows = calculation.filter(f => f.time > points[0].time && f.time <= points.at(-1).time);
  const cashflow = periodFlows.reduce((sum, f) => sum + f.signedAmount, 0);
  const gain = points.length > 1 ? points.at(-1).value - points[0].value - cashflow : null;
  // Cashflow-adjusted result as a percentage of starting capital, consistently
  // across all three views. This is not Bitpanda's rolling or time-weighted return.
  const percent = gain != null && points[0].value > 0 ? gain / points[0].value * 100 : null;
  const partial = calendarDate(points[0].time - 1) === key;
  return { key, points: cashflowAdjustedPoints(points, calculation), calculation,
    markers: buckets.markers.map(f => ({ ...f, chartTime: closeTime(f.chartTime) })).filter(f => calendarDate(f.chartTime) === key),
    corrections: reconciled.corrections.filter(p => calendarDate(closeTime(p.time)) === key),
    first: points[0], last: points.at(-1), count: points.length, gain, profit: gain, percent, cashflow, partial, hasCashflows: periodFlows.length > 0, stale: Boolean(history.stale) };
}
