import fs from 'node:fs/promises';
import { writeJsonAtomically } from './json-storage.js';

export function validateWatchlist(items) {
  if (!Array.isArray(items) || items.length > 150) throw new Error('Ungültige Watchlist.');
  return [...new Map(items.map(item => {
    if (typeof item?.symbol !== 'string' || !item.symbol.trim() || item.symbol.length > 80) throw new Error('Ungültiges Symbol.');
    const symbol = item.symbol.trim().toUpperCase();
    return [symbol, { symbol, name: String(item.name || symbol).slice(0, 200), category: String(item.category || 'other').slice(0, 40), ...(item.isin ? { isin: String(item.isin).slice(0, 30) } : {}) }];
  })).values()];
}
export function createWatchlistStore() {
  const queues = new Map();
  async function read(file) {
    try { return validateWatchlist(JSON.parse(await fs.readFile(file, 'utf8'))); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }
  return {
    async read(file) { await queues.get(file); return read(file); },
    update(file, body) {
      const operation = (queues.get(file) || Promise.resolve()).then(async () => {
        const add = validateWatchlist(body.add || []);
        if (!Array.isArray(body.remove) || body.remove.some(symbol => typeof symbol !== 'string')) throw new Error('Ungültige Watchlist.');
        const current = await read(file);
        const map = new Map(current.filter(item => !body.remove.includes(item.symbol)).map(item => [item.symbol, item]));
        for (const item of add) map.set(item.symbol, item);
        const next = validateWatchlist([...map.values()]);
        await writeJsonAtomically(file, next);
        return next;
      });
      queues.set(file, operation.catch(() => {}));
      return operation;
    }
  };
}
