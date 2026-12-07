import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatestRequest, dashboardFreshness } from '../src/components/dashboardRefresh.js';
test('late old responses and older server snapshots cannot replace newer data', () => {
  const requests = createLatestRequest();
  const old = requests.begin(); const latest = requests.begin();
  assert.equal(requests.accept(latest, { loadedAt: '2026-10-26T12:00:00Z' }), true);
  assert.equal(requests.accept(old, { loadedAt: '2026-10-26T12:01:00Z' }), false);
  const next = requests.begin();
  assert.equal(requests.accept(next, { loadedAt: '2026-10-26T11:59:00Z' }), false);
});
test('failed refresh, stale timestamps and missing dates never claim fresh data', () => {
  const now = Date.parse('2026-10-26T12:00:00Z');
  assert.equal(dashboardFreshness('2026-10-26T11:59:00Z', now).stale, false);
  assert.equal(dashboardFreshness('2026-10-26T11:59:00Z', now, true).stale, true);
  assert.equal(dashboardFreshness('2026-10-26T11:55:00Z', now).stale, true);
  assert.equal(dashboardFreshness(null, now).stale, true);
});

test('a missed minute never remains labelled current for two minutes', () => {
  const loadedAt='2026-10-29T09:35:00Z';
  assert.equal(dashboardFreshness(loadedAt,Date.parse('2026-10-29T09:36:00Z')).stale,false);
  assert.equal(dashboardFreshness(loadedAt,Date.parse('2026-10-29T09:36:01Z')).stale,true);
  assert.equal(dashboardFreshness(loadedAt,Date.parse('2026-10-29T09:37:00Z')).label,'Veralteter Datenstand');
});

test('resuming rendered frames catches a Spaces switch without focus and cleans up', async () => {
  const { watchDashboardResume } = await import('../src/components/dashboardRefresh.js');
  const win = new EventTarget(), doc = new EventTarget();
  doc.visibilityState = 'hidden';
  let time = 0, callback, count = 0, cancelled;
  const stop = watchDashboardResume(() => count++, {
    windowObject: win, documentObject: doc, now: () => time,
    requestFrame: next => { callback = next; return 42; }, cancelFrame: id => { cancelled = id; }
  });
  time = 16; callback(); assert.equal(count, 0);
  time = 180000; callback(); assert.equal(count, 1);
  doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('focus')); assert.equal(count, 2);
  time += 2000; win.dispatchEvent(new Event('online')); assert.equal(count, 3);
  stop(); assert.equal(cancelled, 42);
  time += 2000; win.dispatchEvent(new Event('focus')); assert.equal(count, 3);
});

test('stream heartbeat recovers a missed update without focus or page timers', async () => {
  const { subscribeDashboardUpdates } = await import('../src/components/dashboardEvents.js');
  let stream, updates = 0;
  class Stream extends EventTarget { constructor() { super(); stream = this; } close() { this.closed = true; } }
  const stop = subscribeDashboardUpdates(() => updates++, { EventSourceClass: Stream });
  const emit = (event, loadedAt) => stream.dispatchEvent(new MessageEvent(event, { data: JSON.stringify({ loadedAt }) }));
  emit('dashboard', '2026-11-02T13:27:00Z'); assert.equal(updates, 1);
  emit('heartbeat', '2026-11-02T13:27:00Z'); assert.equal(updates, 1);
  emit('heartbeat', '2026-11-02T13:29:00Z'); assert.equal(updates, 2);
  emit('heartbeat', '2026-11-02T13:29:00Z'); assert.equal(updates, 2);
  stop(); assert.equal(stream.closed, true);
});
