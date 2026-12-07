import { useEffect, useMemo, useState } from 'react';
import { AIAnalysis } from './ChatGPT.jsx';
import { portfolioAllocation } from '../../../backend/portfolio-analysis.js';

export default function AIAnalysisView({ data, loading, error }) {
  const [scope, setScope] = useState('portfolio');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [asset, setAsset] = useState(null);
  const [searchError, setSearchError] = useState('');
  const allocation = useMemo(() => portfolioAllocation(data?.openPositions || [], data?.loadedAt), [data]);
  useEffect(() => {
    setResults([]); setSearchError('');
    if (!query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/market/search?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Asset-Suche derzeit nicht verfügbar.');
        const found = await response.json();
        const own = (data?.openPositions || []).map(p => ({ symbol: p.assetKey || p.underlyingSymbol, name: p.displayName || p.name, category: p.category || 'other' })).filter(p => p.symbol && `${p.symbol} ${p.name}`.toLowerCase().includes(query.trim().toLowerCase()));
        setResults([...new Map([...own, ...(found.items || [])].map(p => [`${p.symbol}:${p.category}`, p])).values()]);
      } catch (e) { if (e.name !== 'AbortError') setSearchError(e.message); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, data]);
  const categories = allocation.holdings.reduce((groups, p) => { groups[p.category] = (groups[p.category] || 0) + p.weight; return groups; }, {});
  const labels = { stock: 'Aktien', etf: 'ETFs', crypto: 'Krypto', metal: 'Edelmetalle', other: 'Sonstige' };
  return <div className="ai-analysis-view">
    <section className="table-card">
      <div className="section-heading"><div><span className="eyebrow">Dein Analysebereich</span><h2>Portfolio verstehen. Assets hinterfragen.</h2></div></div>
      <p>Analysiere die Verteilung deines Portfolios oder suche ein Asset und stelle deine eigene Frage.</p>
      <div className="settings-actions" role="group" aria-label="Analysebereich">
        <button className={scope === 'portfolio' ? 'primary-button' : 'secondary-button'} aria-pressed={scope === 'portfolio'} onClick={() => setScope('portfolio')}>Mein Portfolio</button>
        <button className={scope === 'asset' ? 'primary-button' : 'secondary-button'} aria-pressed={scope === 'asset'} onClick={() => setScope('asset')}>Asset analysieren</button>
      </div>
    </section>
    {scope === 'portfolio' ? <>
      <section className="table-card">
        <h3>Aktuelle Verteilung</h3>
        {loading && !data ? <p role="status">Portfolio wird geladen …</p> : !allocation.holdings.length ? <p>{error || 'Noch keine bewerteten offenen Positionen vorhanden. Verbinde dein Konto oder analysiere ein Asset.'}</p> : <>
          <div className="ai-allocation-grid">{Object.entries(categories).map(([key, weight]) => <div key={key}><span>{labels[key]}</span><h3>{weight.toFixed(1)} %</h3></div>)}</div>
          <p>{allocation.holdings.length} Positionen · Größte Position: {allocation.holdings[0].name} ({allocation.holdings[0].weight.toFixed(1)} %)</p>
          <details><summary>Positionen und übertragene Gewichte ansehen</summary>{allocation.holdings.map((p, i) => <p key={`${p.symbol}:${i}`}>{p.name} ({p.symbol}) · {p.weight.toFixed(2)} %</p>)}</details>
        </>}
        <p className="source-note">Basis: bewertete offene Positionen, ohne Cash und externe Depots.{allocation.missingValuations > 0 ? ` ${allocation.missingValuations} Position(en) ohne Bewertung fehlen in der Verteilung.` : ''} Datenstand: {data?.loadedAt ? new Date(data.loadedAt).toLocaleString('de-AT') : '–'}</p>
      </section>
      {allocation.holdings.length > 0 && <AIAnalysis key={`portfolio:${JSON.stringify(allocation)}`} portfolio={allocation} />}
    </> : <>
      <section className="table-card">
        <label className="settings-field"><span>Welches Asset möchtest du analysieren?</span><input value={query} maxLength={160} onChange={e => setQuery(e.target.value)} placeholder="Name oder Symbol, z. B. Bitcoin, BTC oder Apple" /></label>
        {searchError && <p role="alert">{searchError}</p>}
        {query.trim() && <div className="settings-actions">{results.map(p => <button className="secondary-button" key={`${p.symbol}:${p.category}`} onClick={() => { setAsset(p); setQuery(''); }}>{p.name} · {p.symbol}</button>)}</div>}
        <p className="source-note">Suche in deinen Positionen und im hinterlegten Marktkatalog.</p>
      </section>
      {asset ? <AIAnalysis key={`${asset.symbol}:${asset.category}`} asset={asset} /> : <section className="table-card"><p>Wähle ein Suchergebnis aus und stelle anschließend deine Frage.</p></section>}
    </>}
  </div>;
}
