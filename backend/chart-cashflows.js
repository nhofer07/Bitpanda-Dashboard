import { amount, cashflowClass, getDirection } from "./cashflow-classification.js";

export function buildChartCashflows(transactions = [], overrides = {}) {
  return transactions.map(transaction => {
    const attributes = transaction.attributes || {};
    const date = attributes.time?.date_iso8601 || attributes.created_at || transaction.created_at;
    const time = date ? Date.parse(date) : Number(attributes.time?.unix) * 1000;
    const value = amount(transaction);
    const classification = cashflowClass(transaction, overrides);
    let signedAmount = 0;
    if (classification === "deposit") signedAmount = value;
    else if (["withdrawal", "expense", "transfer"].includes(classification)) signedAmount = -value;
    else if (classification === "refund") signedAmount = getDirection(transaction) === "incoming" ? value : -value;
    return { id: transaction.id, time, value, signedAmount, classification };
  }).filter(item => Number.isFinite(item.time) && Number.isFinite(item.value) && item.value > 0 && item.signedAmount !== 0)
    .sort((a, b) => a.time - b.time);
}

export function cashflowsInRange(cashflows, start, end) {
  return cashflows.filter(item => item.time >= start && item.time <= end);
}

// Transaction timestamps and wallet balances can settle in different refreshes.
// Move only the calculation timestamp when a nearby observed step independently
// matches the booking. Keep the original timestamp for the tooltip and ledger.
export function snapshotCashflows(points, cashflows) {
  const used = new Set();
  let pendingFrom = Infinity;
  const calculation = cashflows.map(flow => {
    const tolerance = Math.min(Math.max(2, Math.abs(flow.signedAmount) * .02), Math.abs(flow.signedAmount) * .1);
    const candidates = points.slice(1).flatMap((point, offset) => {
      const previous = points[offset];
      const error = Math.abs(point.value - previous.value - flow.signedAmount);
      if (used.has(point.time) || point.reconstructed || previous.reconstructed
          || point.time - previous.time > 10 * 60_000
          || Math.abs(point.time - flow.time) > 30 * 60_000
          || error > tolerance) return [];
      return [{ time: point.time, error }];
    }).sort((a, b) => a.error - b.error || Math.abs(a.time - flow.time) - Math.abs(b.time - flow.time));
    if (!candidates.length) {
      // A booked transfer whose balance update is still missing must not
      // create a live spike. Reveal those observations on a later refresh.
      const first = points[0], last = points.at(-1);
      if (first && flow.time > first.time && flow.time <= last.time
          && last.time - flow.time <= 30 * 60_000
          && Math.abs(flow.signedAmount) > Math.max(25, first.value * .01)) pendingFrom = Math.min(pendingFrom, flow.time);
      return flow;
    }
    const time = candidates[0].time;
    used.add(time);
    return { ...flow, time, bookingTime: flow.time };
  });
  return { calculation, pendingFrom, markers: calculation.map(flow => ({ ...flow, chartTime: flow.time, time: flow.bookingTime ?? flow.time })) };
}

// Remove cashflows from the curve while retaining each recorded portfolio value.
export function cashflowAdjustedPoints(points, cashflows) {
  if (!points.length) return [];
  const inPeriod = cashflows.filter(item => item.time > points[0].time && item.time <= points.at(-1).time)
    .sort((a, b) => a.time - b.time);
  let index = 0;
  let total = 0;
  const series = points.map(point => {
    while (index < inPeriod.length && inPeriod[index].time <= point.time) {
      total += inPeriod[index++].signedAmount;
    }
    return { ...point, adjustedValue: point.value - total };
  });
  return series.map(point => ({ ...point, adjustedValue: point.adjustedValue + total }));
}

export function portfolioValueScale(points) {
  const minimumPoint = points.reduce((lowest, point) => point.adjustedValue < lowest.adjustedValue ? point : lowest, points[0]);
  const maximumPoint = points.reduce((highest, point) => point.adjustedValue > highest.adjustedValue ? point : highest, points[0]);
  const min = minimumPoint.adjustedValue;
  const max = maximumPoint.adjustedValue;
  const padding = Math.max(Math.abs(max) * 0.001, 0.5);
  return { minimumPoint, maximumPoint, scaleMin: min === max ? min - padding : min, scaleMax: min === max ? max + padding : max };
}

// Sparse snapshots cannot value the portfolio immediately before each cashflow.
// Report EUR profit in those periods rather than a misleading return percentage.
export function portfolioPeriodResult(points, cashflows) {
  if (points.length < 2) return { profit: 0, percent: null, hasCashflows: false };
  const first = points[0];
  const last = points.at(-1);
  const periodFlows = cashflows.filter(item => item.time > first.time && item.time <= last.time);
  const netFlows = periodFlows.reduce((sum, item) => sum + item.signedAmount, 0);
  const profit = last.value - first.value - netFlows;
  return { profit, percent: !periodFlows.length && first.value > 0 ? profit / first.value * 100 : null, hasCashflows: periodFlows.length > 0 };
}

export function portfolioDisplayPoints(adjusted, uniformValue) {
  return adjusted.map(point => ({ ...point, adjustedValue: uniformValue ? point.adjustedValue : point.value }));
}
