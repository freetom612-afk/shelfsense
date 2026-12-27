// Static server for the ShelfSense frontend. No dependencies.
// Env: PORT, API_URL (public URL of the backend), NEON_AUTH_URL.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 5517;
const API_URL = (process.env.API_URL || '').replace(/\/$/, '');
const AUTH_URL = (process.env.NEON_AUTH_URL || '').replace(/\/$/, '');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.wav': 'audio/wav'
};

let catalog = { at: 0, body: 'window.ShelfSenseCatalog = null;' };

async function catalogScript() {
  if (!API_URL) return null;
  if (Date.now() - catalog.at < 60000) return catalog.body;
  try {
    const res = await fetch(API_URL + '/api/catalog', { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const json = JSON.stringify(await res.json()).replace(/</g, '\\u003c');
      catalog = { at: Date.now(), body: 'window.ShelfSenseCatalog = ' + json + ';' };
    }
  } catch (e) {
    console.warn('catalog fetch failed:', e.message); // the page falls back to the built-in catalog
  }
  return catalog.body;
}

function send(res, status, type, body, head) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(head ? undefined : body);
}

http.createServer(async (req, res) => {
  const head = req.method === 'HEAD';
  if (req.method !== 'GET' && !head) return send(res, 405, 'text/plain', 'Method not allowed');

  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch (e) { return send(res, 400, 'text/plain', 'Bad request'); }
  if (pathname === '/') pathname = '/index.html';

  if (pathname === '/assets/config.js' && API_URL && AUTH_URL) {
    const body = 'window.SHELFSENSE_CONFIG = ' + JSON.stringify({ apiUrl: API_URL, authUrl: AUTH_URL }) + ';';
    return send(res, 200, TYPES['.js'], body, head);
  }
  if (pathname === '/assets/catalog.js') {
    const body = await catalogScript();
    if (body) return send(res, 200, TYPES['.js'], body, head);
  }

  const file = path.join(ROOT, path.normalize(pathname));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 404, 'text/plain', 'Not found');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'text/plain', 'Not found');
    send(res, 200, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', data, head);
  });
}).listen(PORT, () => console.log('ShelfSense frontend on port ' + PORT));
