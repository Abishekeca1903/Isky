'use strict';

/**
 * Same-origin serverless proxy for WeatherAPI (FR-10).
 *
 *   GET /api/weather?q=<city>
 *
 * - Reads WEATHER_API_KEY from server environment variables (never shipped to the browser).
 * - Calls WeatherAPI /v1/current.json and passes the upstream status code and raw body
 *   through unchanged, so the JSON viewer shows the actual API response text.
 * - Converts network / timeout / configuration failures into JSON errors the client maps
 *   to user-facing messages.
 *
 * Runs as a Vercel Node.js function in production and is reused by server.js locally.
 */

const DEFAULT_UPSTREAM_URL = 'https://api.weatherapi.com/v1/current.json';
const UPSTREAM_TIMEOUT_MS = 10000;
const MAX_QUERY_LENGTH = 100;
// Control characters are stripped from the city query before it is sent upstream.
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g; // eslint-disable-line no-control-regex

function sendJson(res, status, payload) {
  res.status(status).json(payload);
}

module.exports = async function weatherHandler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: { kind: 'METHOD_NOT_ALLOWED', message: 'Only GET requests are supported.' } });
    return;
  }

  // --- Validate the city query -------------------------------------------------------
  const rawQuery = Array.isArray(req.query && req.query.q) ? req.query.q[0] : req.query && req.query.q;
  const query = typeof rawQuery === 'string' ? rawQuery.replace(CONTROL_CHARS, ' ').trim() : '';

  if (!query) {
    sendJson(res, 400, { error: { kind: 'EMPTY_QUERY', message: 'A city name is required.' } });
    return;
  }
  if (query.length > MAX_QUERY_LENGTH) {
    sendJson(res, 400, { error: { kind: 'INVALID_QUERY', message: 'City name is too long.' } });
    return;
  }

  // --- API key (server-side only) ----------------------------------------------------
  const apiKey = typeof process.env.WEATHER_API_KEY === 'string' ? process.env.WEATHER_API_KEY.trim() : '';
  if (!apiKey) {
    sendJson(res, 503, {
      error: { kind: 'CONFIG', message: 'WEATHER_API_KEY is not configured on the server.' },
    });
    return;
  }

  // --- Call WeatherAPI ---------------------------------------------------------------
  let upstreamUrl;
  try {
    upstreamUrl = new URL(process.env.WEATHER_API_BASE || DEFAULT_UPSTREAM_URL);
  } catch {
    sendJson(res, 503, { error: { kind: 'CONFIG', message: 'Weather API base URL is invalid.' } });
    return;
  }
  upstreamUrl.searchParams.set('key', apiKey);
  upstreamUrl.searchParams.set('q', query);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = controller.signal.aborted;
    sendJson(res, timedOut ? 504 : 502, {
      error: {
        kind: timedOut ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
        message: timedOut
          ? 'The weather service took too long to respond.'
          : 'Unable to reach the weather service.',
      },
    });
    return;
  } finally {
    clearTimeout(timer);
  }

  let body;
  try {
    body = await upstream.text();
  } catch {
    sendJson(res, 502, {
      error: { kind: 'UPSTREAM_UNREACHABLE', message: 'The weather service response could not be read.' },
    });
    return;
  }

  // Pass through the upstream status and the exact response body.
  res.status(upstream.status);
  res.send(body);
};
