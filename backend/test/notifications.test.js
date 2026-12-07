import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createNotifications, validateAlert, alertValue, isReached } from '../notifications.js';

test('validates thresholds and uses actual EUR unit prices', () => {
  for (const threshold of [0, -1, null, '123', Infinity]) assert.throws(() => validateAlert({ kind: 'portfolio', direction: 'above', threshold }));
  const alert = validateAlert({ kind: 'asset', assetKey: 'BTC', direction: 'below', threshold: 100 });
  assert.equal(alertValue(alert, { openPositions: [{ assetKey: 'BTC', currentPrice: 99, currentValue: 5000 }] }), 99);
  assert.equal(isReached(alert, 100), true);
  assert.equal(isReached(alert, 101), false);
  assert.equal(isReached(alert, null), false);
  assert.equal(alertValue(alert, { priceError: 'unavailable', openPositions: [{ assetKey: 'BTC', currentPrice: 99 }] }), null);
});
test('persists separate device preferences, triggers once, rearms and isolates accounts', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dashboard-notifications-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const service = createNotifications();
  await Promise.all([
    service.update(dir, { action: 'devices', device: 'phone', enabled: true }),
    service.update(dir, { action: 'add', kind: 'portfolio', direction: 'above', threshold: 100 })
  ]);
  let state = await service.get(dir);
  assert.deepEqual(state.devices, { laptop: false, phone: true });
  const data = { loadedAt: new Date().toISOString(), portfolio: { totalValue: 100 } };
  await service.evaluate(dir, { ...data, loadedAt: new Date(Date.now() - 600000).toISOString() });
  assert.equal((await service.get(dir)).events.length, 0);
  await service.evaluate(dir, data);
  await service.evaluate(dir, data);
  state = await createNotifications().get(dir);
  assert.equal(state.events.length, 1);
  assert.equal(state.alerts[0].enabled, false);
  await service.update(dir, { action: 'rearm', id: state.alerts[0].id });
  await service.evaluate(dir, data);
  assert.equal((await service.get(dir)).events.length, 2);
  assert.equal((await service.get(path.join(dir, 'other-account'))).alerts.length, 0);
  await assert.rejects(service.update(dir, { action: 'subscribe', device: 'phone', subscription: { endpoint: 'https://127.0.0.1/private' } }));
  await service.update(dir, { action: 'remove', id: state.alerts[0].id });
  assert.equal((await service.get(dir)).alerts.length, 0);
});

test('uses a real VAPID subject, repairs existing registrations on test and exposes useful safe errors', async t => {
  const { pushSubject, pushFailure } = await import('../notifications.js');
  const { default: webpush } = await import('web-push');
  assert.equal(pushSubject('mailto:notifications@dashboard.local'), null);
  assert.equal(pushSubject('https://localhost'), null);
  assert.equal(pushSubject('https://dashboard.tail123.ts.net/path'), 'https://dashboard.tail123.ts.net');
  assert.equal(pushSubject('person@example.org'), 'mailto:person@example.org');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dashboard-push-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const { createECDH, randomBytes } = await import('node:crypto');
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  const subscription = { endpoint: 'https://web.push.apple.com/test-token', keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
  let calls = 0;
  const service = createNotifications({ sendNotification: async (sub, payload, options) => {
    calls++;
    assert.equal(options.vapidDetails.subject, 'https://dashboard.tail123.ts.net');
    const details = webpush.generateRequestDetails(sub, payload, options);
    assert.ok(details.headers.Authorization);
  } });
  await service.update(dir, { action: 'subscribe', device: 'laptop', subscription, subject: 'https://dashboard.tail123.ts.net' });
  // Reproduce registrations made before the sender address was persisted.
  const file = path.join(dir, 'notifications.json');
  const saved = JSON.parse(await fs.readFile(file));
  delete saved.subscriptions[0].subscription.subject;
  await fs.writeFile(file, JSON.stringify(saved));
  await service.test(dir, subscription.endpoint, 'https://dashboard.tail123.ts.net');
  assert.equal(calls, 1);
  assert.equal(JSON.parse(await fs.readFile(file)).subscriptions[0].subscription.subject, 'https://dashboard.tail123.ts.net');
  const failing = createNotifications({ sendNotification: async () => { throw { statusCode: 403, body: '{"reason":"BadJwtToken","secret":"must-not-leak"}' }; } });
  await assert.rejects(failing.test(dir, subscription.endpoint), error => /403 · BadJwtToken/.test(error.message) && !error.message.includes('must-not-leak'));
  assert.match(pushFailure({ code: 'ETIMEDOUT' }), /Synology erreicht/);
  assert.match(pushFailure({ statusCode: 410 }), /abgelaufen/);
});

test('automatically infers independent target directions and keeps them fixed until rearmed', async t => {
  for (const kind of ['asset', 'portfolio']) {
    const base = { kind, assetKey: 'BTC', referenceValue: 500 };
    assert.equal(validateAlert({ ...base, threshold: 400 }).direction, 'below');
    assert.equal(validateAlert({ ...base, threshold: 600 }).direction, 'above');
    assert.equal(validateAlert({ ...base, threshold: 500 }).direction, 'above');
    assert.throws(() => validateAlert({ ...base, threshold: 400, referenceValue: null }));
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dashboard-targets-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const service = createNotifications();
  for (const threshold of [400, 600]) await service.update(dir, { action: 'add', kind: 'portfolio', threshold, referenceValue: 500 });
  const data = value => ({ loadedAt: new Date().toISOString(), portfolio: { totalValue: value } });
  await service.evaluate(dir, data(500));
  assert.equal((await service.get(dir)).events.length, 0);
  await service.evaluate(dir, data(400));
  let state = await service.get(dir);
  assert.equal(state.events.length, 1);
  assert.deepEqual(state.alerts.map(a => a.enabled), [false, true]);
  await service.evaluate(dir, data(600));
  state = await service.get(dir);
  assert.equal(state.events.length, 2);
  await service.update(dir, { action: 'rearm', id: state.alerts[0].id, referenceValue: 300 });
  assert.equal((await service.get(dir)).alerts[0].direction, 'above');
});
