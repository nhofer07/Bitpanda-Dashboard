// Keep compact and detailed charts on the same price scale. A minimum 1%
// window prevents tiny price changes from looking like large swings.
export function marketPriceDomain(values) {
  const prices = values.map(Number).filter(Number.isFinite);
  if (!prices.length) return { min: 0, max: 1, span: 1 };
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const center = (low + high) / 2;
  const span = Math.max((high - low) * 1.2, Math.abs(center) * .01, 1e-12);
  return { min: center - span / 2, max: center + span / 2, span };
}

export function marketTimeFraction(date, first, last) {
  const duration = new Date(last) - new Date(first);
  return duration > 0 ? (new Date(date) - new Date(first)) / duration : .5;
}
