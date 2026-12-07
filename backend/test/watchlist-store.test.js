import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createWatchlistStore } from '../watchlist-store.js';

test('shared watchlists merge concurrent additions and persist removals across restarts', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'watchlist-'));
  try {
    const file = path.join(dir, 'account', 'watchlist.json');
    const store = createWatchlistStore();
    assert.deepEqual(await store.read(file), []);
    await Promise.all(['BTC', 'ETH'].map(symbol => store.update(file, { add: [{ symbol }], remove: [] })));
    assert.deepEqual((await store.read(file)).map(i => i.symbol), ['BTC', 'ETH']);
    await store.update(file, { add: [], remove: ['BTC'] });
    assert.deepEqual((await createWatchlistStore().read(file)).map(i => i.symbol), ['ETH']);
    await assert.rejects(store.update(file, { add: [{ symbol: '' }], remove: [] }));
    assert.deepEqual((await store.read(file)).map(i => i.symbol), ['ETH']);
    assert.deepEqual(await store.read(path.join(dir, 'other-account.json')), []);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
