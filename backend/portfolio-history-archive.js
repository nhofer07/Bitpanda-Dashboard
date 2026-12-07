import { readDashboardCache, writeDashboardCache } from './json-storage.js';

const pending = new Map();
function validate(history) {
  if (history?.timeframe !== 'YEAR' || history.currency !== 'EUR' || !history.available || history.snapshots?.length < 2 || !Array.isArray(history.snapshots)
    || !Number.isFinite(Date.parse(history.loadedAt)) || history.snapshots.some(p => !Number.isFinite(Date.parse(p.createdAt)) || typeof p.totalValue !== 'number' || !Number.isFinite(p.totalValue) || p.totalValue < 0)) throw new Error('Ungültiger Jahresverlauf; Archivierung abgebrochen.');
}
export async function readPortfolioHistoryArchive(file) {
  const saved = await readDashboardCache(file);
  if (saved) validate(saved);
  return saved;
}
// Never prune expired YEAR points. Serialize merges so concurrent reads cannot
// replace a longer archive with a shorter response. Keep original API labels.
export function archivePortfolioHistory(file, history) {
  const previous = pending.get(file) || Promise.resolve();
  const writing = previous.catch(() => {}).then(async () => {
    validate(history);
    const old = await readPortfolioHistoryArchive(file);
    const byTime = new Map((old?.snapshots || []).map(p => [Date.parse(p.createdAt), p]));
    const incoming = !old || Date.parse(history.loadedAt) >= Date.parse(old.loadedAt);
    for (const point of history.snapshots) {
      const time = Date.parse(point.createdAt);
      if (incoming || !byTime.has(time)) byTime.set(time, point);
    }
    const snapshots = [...byTime.values()].sort((a,b) => Date.parse(a.createdAt)-Date.parse(b.createdAt));
    const saved = { ...(incoming ? history : old), snapshots, reportedReturnPercent: null, source: 'Bitpanda · dauerhaft archivierter Portfolioverlauf', portfolioHistoryStartedAt: snapshots[0].createdAt, firstPointAt: snapshots[0].createdAt, lastPointAt: snapshots.at(-1).createdAt, archived: true };
    await writeDashboardCache(file, saved, old?.loadedAt);
    return saved;
  });
  pending.set(file, writing);
  void writing.finally(() => { if (pending.get(file) === writing) pending.delete(file); }).catch(() => {});
  return writing;
}
