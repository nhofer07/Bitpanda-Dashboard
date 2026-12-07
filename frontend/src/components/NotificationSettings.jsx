import ValueAlerts from './ValueAlerts.jsx';
import { request } from './notificationApi.js';
import { useEffect, useState } from 'react';
import './notificationSettings.css';

function decodeKey(key) {
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}
export default function NotificationSettings({ dashboardData }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [subject, setSubject] = useState(window.location.protocol === 'https:' ? window.location.origin : '');
  const [device, setDevice] = useState(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'phone' : 'laptop');
  useEffect(() => { let alive = true; request().then(data => { if (alive) setState(data); }).catch(e => { if (alive) setError(e.message); }); return () => { alive = false; }; }, []);
  async function perform(action) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const update = body => perform(async () => { setState(await request(body)); setMessage('Benachrichtigungseinstellungen gespeichert.'); });
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  async function enable() {
    // Request permission directly within the user gesture (required on iOS).
    const permission = Notification.requestPermission();
    await perform(async () => {
      if (await permission !== 'granted') throw new Error('Bitte Benachrichtigungen in den Browser- oder Systemeinstellungen erlauben.');
      await navigator.serviceWorker.register('/notifications-sw.js');
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (subscription && subscription.options.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(subscription.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== state.publicKey) { await subscription.unsubscribe(); subscription = null; }
      subscription ||= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(state.publicKey) });
      setState(await request({ action: 'subscribe', device, subscription: subscription.toJSON(), subject }));
      setMessage('Dieses Gerät ist für Push-Benachrichtigungen freigeschaltet.');
    });
  }
  return <section className="table-card notification-settings" aria-labelledby="notification-title">
    <h3 id="notification-title">Benachrichtigungen</h3>
    <p>Hier verwaltest du den Empfang auf deinen Geräten und Alarme für dein gesamtes Portfolio. Asset-Kursalarme legst du direkt unter dem jeweiligen Asset-Chart an.</p>
    {error && <div className="error-box" role="alert">{error}</div>}
    {message && <p role="status">{message}</p>}
    {state && <>
      <div className="notification-devices">{[['laptop', 'Laptop'], ['phone', 'Handy']].map(([key, label]) => <label className="notification-device" key={key}><input type="checkbox" disabled={busy} checked={state.devices[key]} onChange={e => update({ action: 'devices', device: key, enabled: e.target.checked })} /><span><strong>{label}</strong><small>{state.registered[key]} Browser freigeschaltet · {state.devices[key] ? 'Empfang an' : 'Empfang aus'}</small></span></label>)}</div>
      <p>Die Schalter gelten für alle freigeschalteten Geräte der jeweiligen Gruppe. Öffne diese Einstellungen auf jedem Gerät und erlaube dort einmal den Empfang.</p>
      <div className="notification-controls"><label>Dieses Gerät<select value={device} onChange={e => setDevice(e.target.value)}><option value="laptop">Laptop</option><option value="phone">Handy</option></select></label><button type="button" className="secondary-button" disabled={busy || !supported} onClick={enable}>Dieses Gerät freischalten</button><button type="button" className="secondary-button" disabled={busy || !supported} onClick={() => perform(async () => {
        const registration = await navigator.serviceWorker.getRegistration('/notifications-sw.js');
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription) throw new Error('Bitte dieses Gerät zuerst freischalten.');
        await request({ endpoint: subscription.endpoint, subject }, true); setMessage('Testbenachrichtigung versendet.');
      })}>Test senden</button></div>
      <details><summary>Push-Absender</summary><label className="settings-field">HTTPS-Adresse des Dashboards oder Kontakt-E-Mail<input aria-label="Push-Absender" value={subject} onChange={e => setSubject(e.target.value)} placeholder="https://dein-dashboard.ts.net oder mailto:deine@email.at" /></label><p>Die Dashboard-Adresse wird automatisch übernommen. Für lokale Adressen verwende eine erreichbare E-Mail mit „mailto:“. Der Push-Dienst benötigt diesen Absender zur Server-Anmeldung.</p></details>
      {!supported && <p className="warning-box">Push ist hier nicht verfügbar. Verwende HTTPS oder localhost und einen Browser mit Push-Unterstützung. Auf dem iPhone: Dashboard zum Home-Bildschirm hinzufügen und von dort öffnen.</p>}
      <p>Der Server prüft neue Daten etwa jede Minute und muss dafür laufen. Ein Alarm löst einmal aus, auch wenn die Grenze bei der ersten Prüfung bereits erreicht ist. Danach kannst du ihn erneut aktivieren. Ohne freigeschaltete Empfänger bleibt er im Verlauf sichtbar.</p>
      <ValueAlerts currentValue={dashboardData?.portfolio?.totalValue} />
      {state.events.length > 0 && <details><summary>Zuletzt ausgelöste Alarme</summary>{state.events.map(event => <p key={event.id}><strong>{event.title}</strong><br />{event.body}<br /><small>{new Date(event.at).toLocaleString('de-AT')}</small></p>)}</details>}
    </>}
  </section>;
}
