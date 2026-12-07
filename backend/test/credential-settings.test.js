import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('personal login restores all API connections across server restart and another browser', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dashboard-login-keys-'));
  const portFinder = createServer();
  await new Promise(resolve => portFinder.listen(0, '127.0.0.1', resolve));
  const port = portFinder.address().port;
  await new Promise(resolve => portFinder.close(resolve));
  const base = `http://127.0.0.1:${port}/api`;
  let child;
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    const timeout = setTimeout(() => child.kill('SIGKILL'), 1000);
    await stopped; clearTimeout(timeout);
  }
  t.after(async () => { await stop(); await fs.rm(directory, { recursive: true, force: true }); });
  async function start(mode) {
    child = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DASHBOARD_DATA_DIR: directory, CREDENTIALS_STORAGE: mode, DASHBOARD_AUTH: 'required' }, stdio: 'ignore' });
    for (let i = 0; i < 150; i++) {
      try { if ((await fetch(`${base}/auth/status`, { signal: AbortSignal.timeout(300) })).ok) return; } catch {}
      if (child.exitCode !== null) throw new Error('Testserver konnte nicht gestartet werden.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Testserver nicht erreichbar.');
  }
  const account = { username: 'personal-account', password: 'test-password-1234567' };
  async function login(endpoint = 'login') {
    const response = await fetch(`${base}/auth/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(account) });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  await start('memory'); // An older compose file must also gain persistence.
  assert.equal((await fetch(`${base}/settings`)).status, 401);
  const firstCookie = await login('setup');
  const values = { bitpanda: 'test-bp', finnhub: 'test-fh', fusion: 'test-fusion' };
  const save = await fetch(`${base}/settings`, { method: 'PUT', headers: { cookie: firstCookie, 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
  assert.equal(save.status, 200);
  assert.equal((await save.json()).credentialsStorage, 'encrypted');
  await stop(); await start('encrypted');
  assert.equal((await fetch(`${base}/settings`)).status, 401);
  const otherBrowserCookie = await login();
  const status = await (await fetch(`${base}/settings`, { headers: { cookie: otherBrowserCookie } })).json();
  assert.equal(status.bitpandaConfigured, true);
  assert.equal(status.finnhubConfigured, true);
  assert.equal(status.fusionConfigured, true);
  assert.equal(status.credentialsMigrationNeeded, false);
  for (const value of Object.values(values)) assert.ok(!JSON.stringify(status).includes(value));
  // Do not restore an explicitly removed key from an old browser copy.
  await fetch(`${base}/settings`, { method: 'PUT', headers: { cookie: otherBrowserCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ fusion: '' }) });
  await stop(); await start('encrypted');
  const after = await (await fetch(`${base}/settings`, { headers: { cookie: await login() } })).json();
  assert.equal(after.fusionConfigured, false);
  assert.equal(after.bitpandaConfigured, true);
  assert.equal(after.credentialsMigrationNeeded, false);
  assert.ok((await fs.readdir(directory)).includes('account'));
});
