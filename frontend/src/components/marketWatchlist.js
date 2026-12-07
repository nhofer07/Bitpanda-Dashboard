import { notify } from "./actionFeedback.js";

export const MARKET_WATCHLIST_KEY = "bitpanda-dashboard-market-watchlist";

export function readMarketWatchlist() {
  try {
    const value = JSON.parse(localStorage.getItem(MARKET_WATCHLIST_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

let pending = Promise.resolve();
const SYNC_EVENT = "market-watchlist-sync";
const MIGRATION_KEY = `${MARKET_WATCHLIST_KEY}-server-migrated`;

async function serverWatchlist(method = "GET", body) {
  const response = await fetch("/api/watchlist", {
    method, cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  });
  if (!response.ok) throw new Error("Watchlist konnte nicht synchronisiert werden.");
  const items = await response.json();
  if (!Array.isArray(items)) throw new Error("Ungültige Watchlist-Antwort.");
  return items;
}
function publish(items) {
  try { localStorage.setItem(MARKET_WATCHLIST_KEY, JSON.stringify(items)); } catch { /* Server remains authoritative. */ }
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: items }));
}
function enqueue(operation) {
  pending = pending.catch(() => {}).then(operation);
  return pending;
}
export function syncMarketWatchlist() {
  return enqueue(async () => {
    let migrated = false;
    try { migrated = localStorage.getItem(MIGRATION_KEY) === "yes"; } catch { /* Fetch server data. */ }
    const items = migrated ? await serverWatchlist() : await serverWatchlist("PATCH", { add: readMarketWatchlist(), remove: [] });
    try { localStorage.setItem(MIGRATION_KEY, "yes"); } catch { /* Browser storage unavailable. */ }
    publish(items);
  });
}
export function writeMarketWatchlist(items) {
  const previous = readMarketWatchlist();
  const remove = previous.filter(item => !items.some(next => next.symbol === item.symbol)).map(item => item.symbol);
  const add = items.filter(item => !previous.some(old => old.symbol === item.symbol));
  // Keep the current UI responsive; writes are serialized and merged on the server.
  try { localStorage.setItem(MARKET_WATCHLIST_KEY, JSON.stringify(items)); } catch { /* Server save still works. */ }
  enqueue(async () => {
    const saved = await serverWatchlist("PATCH", { add, remove });
    publish(saved);
    notify("Watchlist gespeichert.", "success", "watchlist");
  }).catch(() => notify("Watchlist konnte nicht auf dem Server gespeichert werden. Bitte erneut versuchen.", "warning", "watchlist"));
  return true;
}

export function addMarketWatchlistItem(items, asset) {
  const symbol = String(asset?.symbol || asset?.assetKey || "").toUpperCase();
  if (!symbol || items.some(item => item.symbol === symbol)) return items;
  return [...items, {
    symbol,
    name: asset.name || asset.displayName || symbol,
    category: asset.category || "other",
    ...(asset.isin ? { isin: asset.isin } : {})
  }];
}
