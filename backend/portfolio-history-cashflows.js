// Official history contains closing values labelled by the beginning of each
// time bucket. Keep those labels intact, but subtract a cashflow in the bucket
// that already contains it. Tooltips retain the original booking timestamp.
export function portfolioHistoryCashflows(points, cashflows, coverageEndAt, observations = []) {
  if (points.length < 2) return { calculation: [], markers: [] };
  const intervals = points.slice(1).map((p, i) => p.time - points[i].time).filter(value => value > 0).sort((a, b) => a - b);
  if (!intervals.length) return { calculation: [], markers: [] };
  const interval = intervals[Math.floor(intervals.length / 2)];
  const requestedEnd = Date.parse(coverageEndAt);
  const end = Math.min(points.at(-1).time + interval, Number.isFinite(requestedEnd) ? requestedEnd : points.at(-1).time);
  const calculation = [], markers = [];
  for (const flow of cashflows) {
    if (flow.time < points[0].time || flow.time > end || flow.time >= points.at(-1).time + interval) continue;
    let index = points.findIndex(point => point.time > flow.time);
    index = index < 0 ? points.length - 1 : Math.max(0, index - 1);
    let chartTime = points[index].time;
    const next = points[index + 1];
    // Across a missing interval the earlier point cannot contain a later
    // booking. Apply it to the next available valuation instead.
    if (next && next.time - chartTime > interval * 1.5 && flow.time >= chartTime + interval) chartTime = next.time;
    // A booking near the bucket boundary can reach the chart feed one bucket
    // later. Confirm both balances independently before moving its adjustment.
    if (next && chartTime === points[index].time && Number.isFinite(flow.signedAmount)) {
      const window = Math.min(interval, 15 * 60_000);
      const trusted = observations.filter(p => !p.synthetic && !p.reconstructed && !p.correction && Number.isFinite(p.value));
      const before = trusted.filter(p => p.time < flow.time && p.time >= flow.time - window).sort((a,b) => a.time-b.time).at(-1);
      const after = trusted.filter(p => p.time >= flow.time && p.time <= flow.time + window).sort((a,b) => a.time-b.time)[0];
      if (before && after) {
        const tolerance = Math.max(5, Math.min(before.value, after.value) * .003);
        if (Math.abs(after.value - before.value - flow.signedAmount) <= tolerance
            && Math.abs(points[index].value - before.value) <= tolerance
            && Math.abs(next.value - after.value) <= tolerance
            && Math.abs(points[index].value - after.value) > tolerance) chartTime = next.time;
      }
    }
    calculation.push({ ...flow, time: chartTime });
    markers.push({ ...flow, chartTime });
  }
  return { calculation, markers };
}
