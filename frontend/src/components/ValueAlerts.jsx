import { useEffect, useState } from 'react';
import { request } from './notificationApi.js';
import './notificationSettings.css';

export default function ValueAlerts({ assetKey, assetName, currentValue, available = true }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [threshold, setThreshold] = useState('');
  const hasCurrentValue = typeof currentValue === 'number' && Number.isFinite(currentValue) && currentValue >= 0;
  const kind = assetKey ? 'asset' : 'portfolio';
  useEffect(() => {
    let alive = true;
    request().then(data => { if (alive) setState(data); }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [assetKey]);
  async function update(body) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      setState(await request(body));
      setMessage(body.action === 'add' ? 'Alarm gespeichert.' : body.action === 'remove' ? 'Alarm entfernt.' : 'Alarm erneut aktiviert.');
      if (body.action === 'add') setThreshold('');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const alerts = (state?.alerts || []).filter(alert => alert.kind === kind && (kind === 'portfolio' || alert.assetKey === assetKey));
  const title = assetKey ? `Kursalarme für ${assetName || assetKey}` : 'Portfolio-Alarme';
  return <section className={assetKey ? 'table-card notification-settings' : 'notification-portfolio-alerts'} aria-label={title}>
    <h3>{title}</h3>
    <p>{assetKey ? 'Gib deinen Zielkurs pro Einheit in EUR ein.' : 'Gib deinen Zielwert für das gesamte Portfolio inklusive Liquidität in EUR ein.'}</p>
    <p>Die Richtung wird beim Speichern automatisch aus dem aktuellen Wert bestimmt. Du kannst mehrere Zielwerte unabhängig voneinander anlegen.</p>
    {available && !hasCurrentValue && <p role="status">Aktueller Wert fehlt. Bitte zuerst die Dashboard-Daten aktualisieren.</p>}
    {assetKey && <p>Der Empfang auf Handy und Laptop wird unter <a href="#settings">Einstellungen → Benachrichtigungen</a> festgelegt. Jeder Alarm löst einmal aus und kann danach erneut aktiviert werden.</p>}
    {!available && <p>Kursalarme werden für aktuell im Portfolio gehaltene Assets geprüft. Bestehende Alarme kannst du hier entfernen.</p>}
    {error && <div className="error-box" role="alert">{error}</div>}
    {message && <p role="status">{message}</p>}
    {state && <>
      {available && <form className="notification-controls" onSubmit={e => { e.preventDefault(); update({ action: 'add', kind, assetKey: assetKey || '', referenceValue: currentValue, threshold: Number(threshold.replace(',', '.')) }); }}>
        <label>Betrag in EUR<input required inputMode="decimal" value={threshold} onChange={e => setThreshold(e.target.value)} placeholder={assetKey ? 'Zielkurs in EUR' : 'z. B. 50000'} /></label>
        <button className="primary-button" disabled={busy || !hasCurrentValue} type="submit">Alarm hinzufügen</button>
      </form>}
      <div className="notification-list">{!alerts.length && <p>Noch keine Wertgrenzen eingerichtet.</p>}{alerts.map(alert => <div className="notification-row" key={alert.id}><div><strong>{assetKey ? assetName || assetKey : 'Portfolio'}</strong><p>{alert.direction === 'above' ? 'Ab' : 'Bis'} {alert.threshold.toLocaleString('de-AT', { maximumFractionDigits: 8 })} € · {alert.enabled ? 'Aktiv' : 'Ausgelöst'}</p></div><div className="notification-controls">{!alert.enabled && available && <button type="button" disabled={busy || !hasCurrentValue} onClick={() => update({ action: 'rearm', id: alert.id, referenceValue: currentValue })}>Erneut aktivieren</button>}<button type="button" disabled={busy} onClick={() => update({ action: 'remove', id: alert.id })}>Entfernen</button></div></div>)}</div>
    </>}
  </section>;
}
