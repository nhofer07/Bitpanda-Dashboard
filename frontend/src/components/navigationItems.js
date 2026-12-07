export const NAVIGATION_GROUPS = [
  { id: 'cockpit', label: 'Cockpit', short: 'Cockpit', icon: 'home', items: [
    { id: 'home', label: 'Cockpit' }
  ] },
  { id: 'portfolio', label: 'Portfolio', short: 'Portfolio', icon: 'portfolio', items: [
    { id: 'assets', label: 'Assets' }, { id: 'fiat', label: 'Cashflow' }, { id: 'account', label: 'Kontodaten' }, { id: 'calculator', label: 'Zielrechner' }
  ] },
  { id: 'analysis', label: 'Auswertungen', short: 'Auswertung', icon: 'chart', items: [
    { id: 'profits', label: 'Gewinne & Verluste' }, { id: 'overview', label: 'Zeiträume' }, { id: 'calendar', label: 'Kalender' },
    { id: 'fees', label: 'Gebühren' }, { id: 'tax', label: 'Steuern' }
  ] },
  { id: 'trade', label: 'Markt & Handel', short: 'Markt', icon: 'trade', items: [
    { id: 'market', label: 'Marktanalyse' }, { id: 'ai', label: 'KI-Analyse' }, { id: 'bitpanda', label: 'Bitpanda' }, { id: 'fusion', label: 'Fusion' }
  ] }
];
export function navigationGroup(view) { return NAVIGATION_GROUPS.find(group => group.items.some(item => item.id === view)); }
export function viewTitle(view) { return NAVIGATION_GROUPS.flatMap(group => group.items).find(item => item.id === view)?.label || 'Einstellungen'; }
export const VIEW_IDS = new Set([...NAVIGATION_GROUPS.flatMap(group => group.items.map(item => item.id)), 'settings']);

export const VIEW_DESCRIPTIONS = {
  home: 'Portfoliowert, Entwicklung und offene Positionen',
  assets: 'Aktien, ETFs und Krypto: Positionen, Asset-Suche und Kurscharts',
  fiat: 'Einzahlungen, Auszahlungen und Zuordnung',
  account: 'Erträge, Buchungen und Bestandsabgleich',
  calculator: 'Kursziele und Nachkäufe durchrechnen',
  profits: 'Realisierte und unrealisierte Ergebnisse vergleichen',
  overview: 'Einzahlungen und Anlageergebnisse nach Monat oder Jahr',
  calendar: 'Tägliche Portfolioentwicklung und Verkaufsergebnisse',
  fees: 'Handelsgebühren und Finanzierungskosten',
  tax: 'Gebuchte KESt, Erstattungen und Quellensteuer',
  market: 'Watchlist, Marktdaten und Nachrichten',
  ai: 'Portfolio und einzelne Assets mit KI analysieren',
  bitpanda: 'Kaufen, verkaufen und Earn bei Bitpanda',
  fusion: 'Orderbuch, Charts und Fusion-Aufträge',
  settings: 'Verbindungen und Zugangsdaten verwalten'
};
