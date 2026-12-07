// Network notifications work independently of the page's polling timer. Normal
// minute polling stays available for older servers and interrupted connections.
export function subscribeDashboardUpdates(update, { onRefreshing = () => {}, onFailed = () => {}, EventSourceClass = globalThis.EventSource } = {}) {
  if (!EventSourceClass) return () => {};
  const source = new EventSourceClass('/api/dashboard-events');
  source.addEventListener('ready', update);
  let loadedAt;
  const onDashboard = event => {
    try { loadedAt = JSON.parse(event.data).loadedAt; } catch { /* Older servers. */ }
    update(event);
  };
  source.addEventListener('dashboard', onDashboard);
  source.addEventListener('heartbeat', event => {
    try {
      const latest = JSON.parse(event.data).loadedAt;
      if (latest && latest !== loadedAt) { loadedAt = latest; update(event); }
    } catch { /* A malformed heartbeat must not interrupt normal polling. */ }
  });
  source.addEventListener('refreshing', onRefreshing);
  source.addEventListener('refresh-failed', onFailed);
  return () => source.close();
}
