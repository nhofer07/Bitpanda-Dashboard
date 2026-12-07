// Isolated UI review: every API request is handled in memory; no backend proxy.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { at, mockApp, visualFixture } from '../e2e/fixtures.js';

// Move the synthetic day to today so date-sensitive charts work without changing
// the real system clock. Amounts and relationships remain the fixture's values.
const dateShift = Date.now() - Date.parse(at(12));
function demoDates(value, key = '') {
  if (typeof value === 'string') {
    if (key === 'expires_at') return new Date(Date.now() + 30_000).toISOString();
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(Date.parse(value) + dateShift).toISOString();
    if (/^\d{4}-\d{2}$/.test(value)) return new Date(Date.parse(`${value}-15T12:00:00Z`) + dateShift).toISOString().slice(0, 7);
    return value;
  }
  if (typeof value === 'number' && key === 'time' && value > 1e12) return value + dateShift;
  if (typeof value === 'number' && key === 'timestamp' && value > 1e9) return value + dateShift / 1000;
  if (Array.isArray(value)) return value.map(item => demoDates(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [
    /^\d{4}-\d{2}-\d{2}$/.test(name) ? new Date(Date.parse(`${name}T12:00:00Z`) + dateShift).toLocaleDateString('en-CA', { timeZone: 'Europe/Vienna' }) : name,
    demoDates(item, name)
  ]));
  return value;
}

let handleApi;
const state = await mockApp({
  clock: { install: async () => {} },
  route: async (pattern, handler) => { if (pattern === '**/api/**') handleApi = handler; }
}, visualFixture());
const allowedWrites = new Set(['/api/watchlist', '/api/cashflow-overrides', '/api/trading/quotes']);
const server = await createServer({
  configFile: false,
  root: fileURLToPath(new URL('../', import.meta.url)),
  plugins: [react(), {
    name: 'isolated-demo',
    transformIndexHtml(html) {
      return html.replace('<body>', '<body><div style="padding:8px 16px;background:#24392d;color:#b0efd0;text-align:center;font:13px system-ui">DEMO · Erfundenes Portfolio · Keine Verbindung zu Bitpanda · Handel gesperrt</div>');
    },
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        const url = new URL(req.url, 'http://127.0.0.1:5187');
        const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
        if (!['GET', 'HEAD'].includes(req.method) && !allowedWrites.has(url.pathname)) {
          return send(403, { error: 'Demo: Aufträge, Kontoverbindungen und Änderungen an Zugangsdaten sind gesperrt.' });
        }
        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = Buffer.concat(chunks).toString();
          await handleApi({
            request: () => ({ url: () => url.href, method: () => req.method, postDataJSON: () => JSON.parse(body || '{}') }),
            fulfill: async ({ status = 200, contentType, body }) => {
              res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
              res.end(contentType === 'application/json' ? JSON.stringify(demoDates(JSON.parse(body))) : body);
            }
          });
        } catch (error) { send(400, { error: error.message }); }
      });
    }
  }],
  server: { host: '127.0.0.1', port: 5187, strictPort: true }
});
await server.listen();
server.printUrls();
console.log('Demo uses synthetic fixtures shifted to today. Real trading is blocked.');
