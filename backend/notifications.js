import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import webpush from 'web-push';
import { writeJsonAtomically } from './json-storage.js';

export function inferAlertDirection(threshold, referenceValue) {
  if (typeof referenceValue !== 'number' || !Number.isFinite(referenceValue) || referenceValue < 0) throw new Error('Aktueller Wert fehlt. Bitte zuerst die Dashboard-Daten aktualisieren.');
  return threshold >= referenceValue ? 'above' : 'below';
}

export function validateAlert(body) {
  const direction = body?.referenceValue !== undefined ? inferAlertDirection(body.threshold, body.referenceValue) : body?.direction;
  if (!['portfolio', 'asset'].includes(body?.kind) || !['above', 'below'].includes(direction) || typeof body.threshold !== 'number' || !Number.isFinite(body.threshold) || body.threshold <= 0) throw new Error('Bitte eine gültige positive EUR-Grenze eingeben.');
  if (body.kind === 'asset' && (typeof body.assetKey !== 'string' || !body.assetKey || body.assetKey.length > 150)) throw new Error('Bitte ein Asset wählen.');
  return { id: randomUUID(), kind: body.kind, assetKey: body.kind === 'asset' ? body.assetKey : '', direction, threshold: body.threshold, enabled: true };
}
export function alertValue(alert, data) {
  if (data.balanceError || data.priceError || data.liquidBalanceError) return null;
  const value = alert.kind === 'portfolio' ? data.portfolio?.totalValue : data.openPositions?.find(p => p.assetKey === alert.assetKey)?.currentPrice;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}
export function isReached(alert, value) { return value !== null && (alert.direction === 'above' ? value >= alert.threshold : value <= alert.threshold); }

export function pushSubject(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  if (!value.includes(':') && value.includes('@')) value = `mailto:${value}`;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && url.hostname !== 'localhost' && !url.hostname.endsWith('.localhost') && !url.hostname.endsWith('.local') && !['127.0.0.1', '[::1]'].includes(url.hostname)) return url.origin;
    if (url.protocol === 'mailto:' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.pathname) && !url.pathname.endsWith('.local') && !url.pathname.endsWith('.localhost')) return `mailto:${url.pathname}`;
  } catch {}
  return null;
}
export function pushFailure(error) {
  const status = error.statusCode;
  let reason;
  try { reason = JSON.parse(error.body).reason; } catch {}
  const detail = typeof reason === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(reason) ? ` · ${reason}` : '';
  if (status === 401 || status === 403) return `Der Push-Dienst lehnt die Server-Anmeldung ab (HTTP ${status}${detail}). Bitte Dashboard-Adresse und Push-Absender prüfen; die Browserberechtigung ist dafür nicht die Ursache.`;
  if (status === 404 || status === 410) return 'Die Push-Anmeldung ist abgelaufen. Bitte dieses Gerät erneut freischalten.';
  if (status === 429) return 'Der Push-Dienst erhält zu viele Anfragen. Bitte später erneut testen.';
  if (status) return `Der Push-Dienst meldet HTTP ${status}${detail}. Bitte später erneut testen.`;
  if (error.code || /timed? ?out/i.test(error.message || '')) return 'Die Synology erreicht den Push-Dienst nicht. Internetverbindung, DNS und Firewall der Synology prüfen.';
  return 'Push-Versand fehlgeschlagen. Bitte Server-Konfiguration prüfen.';
}

export function createNotifications({ sendNotification = webpush.sendNotification } = {}) {
  const queues = new Map();
  async function read(file) {
    try { return JSON.parse(await fs.readFile(file, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; return { keys: webpush.generateVAPIDKeys(), devices: { laptop: false, phone: false }, subscriptions: [], alerts: [], events: [] }; }
  }
  function run(dir, action) {
    const file = path.join(dir, 'notifications.json');
    const job = (queues.get(file) || Promise.resolve()).then(async () => {
      const state = await read(file);
      const result = await action(state);
      await writeJsonAtomically(file, state);
      return result;
    });
    queues.set(file, job.catch(() => {})); return job;
  }
  function view(s) { return { publicKey: s.keys.publicKey, devices: s.devices, alerts: s.alerts, events: s.events.slice(-20).reverse(), registered: { laptop: s.subscriptions.filter(x => x.device === 'laptop').length, phone: s.subscriptions.filter(x => x.device === 'phone').length } }; }
  async function send(s, subscription, payload) {
    const subject = pushSubject(process.env.VAPID_SUBJECT) || pushSubject(subscription.subject);
    if (!subject) throw new Error('Bitte dieses Gerät erneut über die HTTPS-Adresse des Dashboards freischalten oder einen gültigen Push-Absender angeben.');
    const { endpoint, keys } = subscription;
    try { return await sendNotification({ endpoint, keys }, JSON.stringify(payload), { vapidDetails: { subject, ...s.keys }, TTL: 3600, timeout: 10000 }); }
    catch (error) { throw new Error(pushFailure(error), { cause: error }); }
  }
  return {
    get: dir => run(dir, s => view(s)),
    update: (dir, body) => run(dir, s => {
      if (body.action === 'devices') {
        if (!['laptop', 'phone'].includes(body.device) || typeof body.enabled !== 'boolean') throw new Error('Ungültiges Gerät.');
        s.devices[body.device] = body.enabled;
      } else if (body.action === 'add') {
        if (s.alerts.length >= 100) throw new Error('Maximal 100 Alarme möglich.');
        s.alerts.push(validateAlert(body));
      } else if (['remove', 'rearm'].includes(body.action)) {
        const alert = s.alerts.find(a => a.id === body.id);
        if (!alert) throw new Error('Alarm nicht gefunden.');
        if (body.action === 'remove') s.alerts = s.alerts.filter(a => a.id !== body.id);
        else {
          if (body.referenceValue !== undefined) alert.direction = inferAlertDirection(alert.threshold, body.referenceValue);
          alert.enabled = true; delete alert.triggeredAt;
        }
      } else if (body.action === 'subscribe') {
        const sub = body.subscription;
        const url = new URL(sub?.endpoint);
        const allowed = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-par02p.notify.windows.com'];
        if (url.protocol !== 'https:' || url.port || url.username || url.password || !(allowed.includes(url.hostname) || url.hostname.endsWith('.notify.windows.com')) || !['phone', 'laptop'].includes(body.device) || !/^[\w-]{80,150}$/.test(sub?.keys?.p256dh || '') || !/^[\w-]{20,30}$/.test(sub?.keys?.auth || '')) throw new Error('Ungültige Push-Anmeldung.');
        const subject = pushSubject(process.env.VAPID_SUBJECT) || pushSubject(body.subject);
        if (!subject) throw new Error('Bitte eine gültige HTTPS-Adresse oder E-Mail als Push-Absender angeben.');
        s.subscriptions = s.subscriptions.filter(x => x.subscription.endpoint !== sub.endpoint);
        if (s.subscriptions.length >= 20) throw new Error('Maximal 20 Browser möglich.');
        s.subscriptions.push({ device: body.device, subscription: { endpoint: sub.endpoint, keys: sub.keys, subject } });
        s.devices[body.device] = true;
      } else throw new Error('Ungültige Aktion.');
      return view(s);
    }),
    test: (dir, endpoint, subject) => run(dir, async s => {
      const entry = s.subscriptions.find(x => x.subscription.endpoint === endpoint);
      if (!entry || !s.devices[entry.device]) throw new Error('Dieses Gerät ist nicht aktiviert.');
      if (pushSubject(subject)) entry.subscription.subject = pushSubject(subject);
      await send(s, entry.subscription, { title: 'Testbenachrichtigung', body: 'Dein Dashboard kann dieses Gerät erreichen.', tag: 'dashboard-test' });
      return { ok: true };
    }),
    evaluate: (dir, data) => run(dir, async s => {
      if (!data.loadedAt || Date.now() - Date.parse(data.loadedAt) > 180000) return;
      for (const alert of s.alerts) {
        const value = alertValue(alert, data);
        if (!alert.enabled || !isReached(alert, value)) continue;
        const label = alert.kind === 'portfolio' ? 'Portfolio' : data.openPositions.find(p => p.assetKey === alert.assetKey)?.displayName || alert.assetKey;
        const eur = n => n.toLocaleString('de-AT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 8 });
        const event = { id: randomUUID(), title: `${label}: Wertgrenze erreicht`, body: `${eur(value)} – ${alert.direction === 'above' ? 'mindestens' : 'höchstens'} ${eur(alert.threshold)}`, at: data.loadedAt, pending: s.subscriptions.filter(x => s.devices[x.device]).map(x => x.subscription.endpoint) };
        s.events.push(event); alert.enabled = false; alert.triggeredAt = data.loadedAt;
      }
      s.events = s.events.slice(-100);
      // Persist the trigger before sending; retries use the same notification tag.
      await writeJsonAtomically(path.join(dir, 'notifications.json'), s);
      for (const event of s.events) {
        if (Date.now() - Date.parse(event.at) > 3600000) { event.pending = []; continue; }
        for (const endpoint of [...event.pending]) {
          const entry = s.subscriptions.find(x => x.subscription.endpoint === endpoint);
          if (!entry || !s.devices[entry.device]) { event.pending = event.pending.filter(x => x !== endpoint); continue; }
          try { await send(s, entry.subscription, { title: event.title, body: event.body, tag: event.id }); event.pending = event.pending.filter(x => x !== endpoint); }
          catch (e) { if ([404, 410].includes(e.cause?.statusCode)) { s.subscriptions = s.subscriptions.filter(x => x !== entry); event.pending = event.pending.filter(x => x !== endpoint); } }
        }
      }
    })
  };
}
