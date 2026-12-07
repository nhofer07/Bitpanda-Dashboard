import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { writeJsonAtomically } from './json-storage.js';

// Each personal server instance keeps its vault and encryption key in its
// persistent data volume, outside application releases and browser storage.
export async function openCredentialStore(directory) {
  const file = path.join(directory, 'credentials.json');
  const keyFile = path.join(directory, 'credentials.key');
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  let saved;
  try { saved = JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  let key;
  try { key = await fs.readFile(keyFile); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (saved?.version) throw new Error('Schlüssel für gespeicherte API-Zugangsdaten fehlt.');
    key = randomBytes(32);
    try { await fs.writeFile(keyFile, key, { flag: 'wx', mode: 0o600 }); }
    catch (writeError) { if (writeError.code !== 'EEXIST') throw writeError; key = await fs.readFile(keyFile); }
  }
  if (key.length !== 32) throw new Error('Ungültiger Schlüssel für API-Zugangsdaten.');
  await fs.chmod(keyFile, 0o600);
  async function write(values) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('bitpanda-dashboard-credentials-v1'));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(values), 'utf8'), cipher.final()]);
    await writeJsonAtomically(file, { version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64') });
  }
  let credentials = {};
  if (saved?.version === 1) {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(saved.iv, 'base64'));
    decipher.setAAD(Buffer.from('bitpanda-dashboard-credentials-v1'));
    decipher.setAuthTag(Buffer.from(saved.tag, 'base64'));
    credentials = JSON.parse(Buffer.concat([decipher.update(Buffer.from(saved.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
  } else if (saved) {
    if (saved.version !== undefined) throw new Error('Unbekanntes Format für API-Zugangsdaten.');
    credentials = Object.fromEntries(['bitpanda', 'finnhub', 'fusion'].map(name => [name, typeof saved[name] === 'string' ? saved[name] : '']));
    await write(credentials);
  }
  return { credentials, exists: saved !== undefined, write };
}
