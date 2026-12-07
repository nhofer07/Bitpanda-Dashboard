import { useEffect, useState } from 'react';
import { readMarketWatchlist, syncMarketWatchlist } from './marketWatchlist.js';
import { notify } from './actionFeedback.js';

export default function useMarketWatchlist({ enabled = true } = {}) {
  const state = useState(readMarketWatchlist);
  const setItems = state[1];
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const update = event => setItems(event.detail);
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      syncMarketWatchlist().catch(() => {
        if (active) notify('Watchlist konnte nicht synchronisiert werden. Angezeigt wird der letzte Browserstand.', 'warning', 'watchlist');
      });
    };
    window.addEventListener('market-watchlist-sync', update);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 30000);
    refresh();
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('market-watchlist-sync', update);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [setItems, enabled]);
  return state;
}
