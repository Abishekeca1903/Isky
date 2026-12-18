/**
 * Weather API client.
 * Calls the same-origin /api/weather proxy (which holds the WeatherAPI key server-side)
 * and converts every failure mode into a WeatherAppError.
 */

import { API_ENDPOINT, REQUEST_TIMEOUT_MS } from './config.js';
import { ERROR_KINDS, WeatherAppError, createError, mapUpstreamFailure } from './errors.js';
import { normalizeWeatherPayload } from './weather-data.js';

function createAbortError() {
  const error = new Error('Request cancelled');
  error.name = 'AbortError';
  return error;
}

/**
 * Fetch and normalize current weather for a resolved city query.
 *
 * @param {string} cityQuery Canonical query sent to WeatherAPI (e.g. "Delhi, India")
 * @param {{rawQuery?: string, signal?: AbortSignal, timeoutMs?: number}} [options]
 * @returns {Promise<ReturnType<typeof normalizeWeatherPayload>>}
 */
export async function fetchWeather(cityQuery, options = {}) {
  const { rawQuery = cityQuery, signal: externalSignal, timeoutMs = REQUEST_TIMEOUT_MS } = options;

  const controller = new AbortController();
  let timedOut = false;
  let cancelled = false;

  const onExternalAbort = () => {
    cancelled = true;
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) throw createAbortError();
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const url = `${API_ENDPOINT}?q=${encodeURIComponent(cityQuery)}`;

    let response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch (error) {
      if (cancelled) throw createAbortError();
      if (timedOut) throw createError(ERROR_KINDS.TIMEOUT);
      // fetch() rejects with TypeError when the network is unavailable or the request is blocked.
      throw createError(ERROR_KINDS.NETWORK);
    }

    let rawText;
    try {
      rawText = await response.text();
    } catch (error) {
      if (cancelled) throw createAbortError();
      if (timedOut) throw createError(ERROR_KINDS.TIMEOUT);
      throw createError(ERROR_KINDS.NETWORK);
    }

    let payload = null;
    if (rawText) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      throw mapUpstreamFailure({ status: response.status, payload, query: rawQuery });
    }

    if (!payload || typeof payload !== 'object') {
      throw createError(ERROR_KINDS.UNEXPECTED, { httpStatus: response.status });
    }

    try {
      return normalizeWeatherPayload(payload, rawText, { query: cityQuery, requestedAs: rawQuery });
    } catch (error) {
      if (error instanceof WeatherAppError) throw error;
      throw createError(ERROR_KINDS.UNEXPECTED, { httpStatus: response.status });
    }
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}
