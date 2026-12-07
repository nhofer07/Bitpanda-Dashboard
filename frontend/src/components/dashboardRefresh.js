// Only the newest request may publish, including its loading and error state.
export function createLatestRequest() {
  let version = 0;
  let loadedAt = -Infinity;
  return {
    begin: () => ++version,
    current: token => token === version,
    accept(token, data) {
      if (token !== version) return false;
      const timestamp = Date.parse(data?.loadedAt);
      if (Number.isFinite(timestamp) && timestamp < loadedAt) return false;
      if (Number.isFinite(timestamp)) loadedAt = timestamp;
      return true;
    }
  };
}

export function dashboardFreshness(loadedAt, now, failed = false) {
  const time = Date.parse(loadedAt);
  if (!Number.isFinite(time)) return { stale: true, label: 'Datenstand unbekannt' };
  if (failed) return { stale: true, label: 'Aktualisierung fehlgeschlagen' };
  return now - time > 60_000
    ? { stale: true, label: 'Veralteter Datenstand' }
    : { stale: false, label: 'Daten aktuell' };
}


// Spaces can resume rendering without delivering a window focus event. A gap
// in rendered frames catches that transition without polling in every frame.
export function watchDashboardResume(resume, {
  windowObject = window, documentObject = document, now = Date.now,
  requestFrame = callback => windowObject.requestAnimationFrame(callback),
  cancelFrame = id => windowObject.cancelAnimationFrame(id)
} = {}) {
  let previousFrame = now(), lastResume = -Infinity, frame;
  const catchUp = (force = false) => {
    const time = now();
    if (force !== true && time - lastResume < 1000) return;
    lastResume = time;
    resume();
  };
  const onVisible = () => { if (documentObject.visibilityState === 'visible') catchUp(true); };
  const onFrame = () => {
    const time = now();
    if (time - previousFrame > 5000) catchUp();
    previousFrame = time;
    frame = requestFrame(onFrame);
  };
  documentObject.addEventListener('visibilitychange', onVisible);
  for (const name of ['focus', 'pageshow', 'online']) windowObject.addEventListener(name, catchUp);
  frame = requestFrame(onFrame);
  return () => {
    cancelFrame(frame);
    documentObject.removeEventListener('visibilitychange', onVisible);
    for (const name of ['focus', 'pageshow', 'online']) windowObject.removeEventListener(name, catchUp);
  };
}
