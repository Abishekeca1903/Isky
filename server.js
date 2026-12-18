'use strict';

/**
 * Local development server (zero dependencies).
 *
 *   npm run dev   →  http://localhost:4173
 *
 * - Serves the static files (index.html, /css, /js, /assets).
 * - Routes /api/weather through the same handler used by the Vercel function, so the
 *   API key is read from .env on the server and never exposed to the browser.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const weatherHandler = require('./api/weather.js');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '127.0.0.1';

/** Minimal .env loader (KEY=value per line). Existing environment variables win. */
function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/** Only these static paths are served in development. Everything else is 404. */
function resolveStaticPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded === '/' || decoded === '/index.html') return path.join(ROOT, 'index.html');
  if (/^\/(css|js|assets)\/[A-Za-z0-9._\/-]+$/.test(decoded) && !decoded.includes('..')) {
    const candidate = path.join(ROOT, ...decoded.split('/').filter(Boolean));
    if (candidate.startsWith(ROOT + path.sep)) return candidate;
  }
  return null;
}

/** Adapt the plain node res to the small Vercel-style helper surface used by the handler. */
function runWeatherHandler(req, res, url) {
  req.query = { q: url.searchParams.get('q') ?? undefined };

  const headers = {};
  let statusCode = 200;
  let finished = false;

  const shim = {
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      this.send(JSON.stringify(payload));
    },
    send(body) {
      if (finished) return;
      finished = true;
      const responseBody = body === undefined || body === null ? '' : String(body);
      const hasCacheControl = Object.keys(headers).some((name) => name.toLowerCase() === 'cache-control');
      res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        ...(hasCacheControl ? {} : { 'Cache-Control': 'no-store' }),
        ...headers,
      });
      res.end(req.method === 'HEAD' ? undefined : responseBody);
    },
  };

  Promise.resolve(weatherHandler(req, shim)).catch((error) => {
    console.error('[dev-server] Weather handler crashed:', error);
    if (finished) return;
    finished = true;
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { kind: 'PROXY_ERROR', message: 'Unexpected server error.' } }));
  });
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  if (url.pathname === '/api/weather') {
    runWeatherHandler(req, res, url);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Method not allowed');
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { kind: 'NOT_FOUND', message: 'Unknown API route.' } }));
    return;
  }

  const filePath = resolveStaticPath(url.pathname);
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`SKY CRED dev server running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
  if (!process.env.WEATHER_API_KEY) {
    console.warn('Warning: WEATHER_API_KEY is not set. Add it to .env before searching.');
  }
});
