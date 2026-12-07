import { averageCostAfterPurchase } from './averageCost.js';
import { formatPrice, formatNumber, formatCurrency } from './formatters.js';

export const EMPTY_PURCHASE_SCENARIO = { mode: 'eur', input: '', price: null, fee: '0' };

export default function AverageCostCalculator({ quantity, basisPrice, currentPrice, scenario, onChange }) {
  const price = scenario.price ?? currentPrice;
  const result = averageCostAfterPurchase({ quantity, basisPrice, ...scenario, price });
  const update = patch => onChange(current => ({ ...current, ...patch }));
  const setMode = mode => update({ mode, input: result ? String(mode === 'eur' ? result.addedCost : result.addedQuantity) : '' });
  return <section className="table-card calculator-card average-cost-calculator" aria-label="Nachkauf simulieren">
    <div className="section-heading"><div><span className="eyebrow">Nachkauf simulieren</span><h3>Dein neuer durchschnittlicher Kaufpreis</h3></div></div>
    <p className="average-cost-description">Aus deinen oben eingegebenen Anteilen und dem bisherigen Einstieg. Eurobetrag oder zusätzliche Anteile wählen.</p>
    <div className="segmented-control average-cost-mode" aria-label="Nachkauf eingeben als">
      <button type="button" aria-pressed={scenario.mode === 'eur'} className={scenario.mode === 'eur' ? 'active' : ''} onClick={() => setMode('eur')}>Eurobetrag</button>
      <button type="button" aria-pressed={scenario.mode === 'quantity'} className={scenario.mode === 'quantity' ? 'active' : ''} onClick={() => setMode('quantity')}>Anteile</button>
    </div>
    <div className="calculator-form-grid">
      <label className="field-stack"><span>{scenario.mode === 'eur' ? 'Nachkaufbetrag inkl. Gebühr (€)' : 'Zusätzliche Anteile'}</span><input type="number" inputMode="decimal" min="0" step="any" value={scenario.input} onChange={event => update({ input: event.target.value })} placeholder={scenario.mode === 'eur' ? 'z. B. 500' : 'z. B. 2,5'} /></label>
      <label className="field-stack"><span>Kaufpreis pro Anteil (€)</span><input aria-label="Kaufpreis pro Anteil (€)" type="number" inputMode="decimal" min="0" step="any" value={price} onChange={event => update({ price: event.target.value })} /><small>Vorbelegt mit dem aktuellen Kurs; für deinen Nachkauf frei änderbar.</small></label>
      <label className="field-stack"><span>Kaufgebühr (€)</span><input aria-label="Kaufgebühr (€)" type="number" inputMode="decimal" min="0" step="any" value={scenario.fee} onChange={event => update({ fee: event.target.value })} /><small>Optional. Beim Eurobetrag bereits enthalten.</small></label>
    </div>
    {result ? <>
      <div className="stats-grid average-cost-results" aria-live="polite">
        <div className="metric-card metric-card-featured"><span>Neuer Ø Kaufpreis</span><strong>{formatPrice(result.averagePrice)}</strong><small>{Number(quantity) > 0 ? `Bisher: ${formatPrice(Number(basisPrice))}` : 'Neue Position'}</small></div>
        <div className="metric-card"><span>Anteile nach Nachkauf</span><strong>{formatNumber(result.totalQuantity)}</strong><small>Davon neu: {formatNumber(result.addedQuantity)}</small></div>
        <div className="metric-card"><span>Zusätzlicher Einsatz</span><strong>{formatCurrency(result.addedCost)}</strong><small>Neue Kostenbasis: {formatCurrency(result.totalCost)}</small></div>
      </div>
    </> : <p className="average-cost-empty">{scenario.input !== '' ? 'Bitte prüfe deine Eingaben: Bestand und Gebühren dürfen nicht negativ sein, der Kaufpreis muss größer als null sein. Der Eurobetrag muss die Gebühr übersteigen.' : 'Gib deinen geplanten Nachkauf ein, um den neuen Durchschnitt zu sehen.'}</p>}
  </section>;
}
