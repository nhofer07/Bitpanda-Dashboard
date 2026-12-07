import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openCredentialStore } from '../credential-store.js';

const secrets = { bitpanda: 'test-bitpanda-secret', finnhub: 'test-finnhub-secret', fusion: 'test-fusion-secret' };
async function directory(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dashboard-vault-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
test('all three keys survive reopening encrypted, including replacement and removal', async t => {
  const dir = await directory(t);
  const store = await openCredentialStore(dir);
  assert.equal(store.exists, false);
  await store.write(secrets);
  const disk = await fs.readFile(path.join(dir, 'credentials.json'), 'utf8');
  for (const value of Object.values(secrets)) assert.ok(!disk.includes(value));
  assert.deepEqual((await openCredentialStore(dir)).credentials, secrets);
  assert.equal((await fs.stat(path.join(dir, 'credentials.key'))).mode & 0o777, 0o600);
  assert.equal((await fs.stat(path.join(dir, 'credentials.json'))).mode & 0o777, 0o600);
  await store.write({ ...secrets, fusion: '', finnhub: 'replacement' });
  assert.deepEqual((await openCredentialStore(dir)).credentials, { ...secrets, fusion: '', finnhub: 'replacement' });
});
test('existing plaintext keys migrate to encryption without losing any service', async t => {
  const dir = await directory(t);
  await fs.writeFile(path.join(dir, 'credentials.json'), JSON.stringify(secrets));
  assert.deepEqual((await openCredentialStore(dir)).credentials, secrets);
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'credentials.json'))).version, 1);
  assert.deepEqual((await openCredentialStore(dir)).credentials, secrets);
});
test('tampering or missing encryption key fails without overwriting stored credentials', async t => {
  const dir = await directory(t);
  await (await openCredentialStore(dir)).write(secrets);
  const file = path.join(dir, 'credentials.json');
  const original = await fs.readFile(file, 'utf8');
  const tampered = JSON.parse(original);
  tampered.tag = Buffer.alloc(16).toString('base64');
  await fs.writeFile(file, JSON.stringify(tampered));
  await assert.rejects(openCredentialStore(dir));
  assert.equal(await fs.readFile(file, 'utf8'), JSON.stringify(tampered));
  await fs.writeFile(file, original);
  await fs.unlink(path.join(dir, 'credentials.key'));
  await assert.rejects(openCredentialStore(dir), /fehlt/);
  assert.equal(await fs.readFile(file, 'utf8'), original);
});
