/**
 * Validates and normalizes a WeatherAPI /v1/current.json payload before it reaches the UI.
 * If any required field is missing or has the wrong type, the payload is rejected as
 * "unexpected" so incomplete data can never overwrite valid data already on screen.
 */

import { ERROR_KINDS, createError } from './errors.js';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function invalidPayload(field) {
  if (typeof console !== 'undefined' && console.warn) {
    console.warn(`[SKY CRED] Unexpected weather payload — invalid field: ${field}`);
  }
  return createError(ERROR_KINDS.UNEXPECTED);
}

function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw invalidPayload(field);
  return value.trim();
}

function allowString(value, field) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw invalidPayload(field);
  return value.trim();
}

function requireNumber(value, field) {
  const numeric = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) throw invalidPayload(field);
  return numeric;
}

function optionalNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const numeric = typeof value === 'string' ? Number(value) : value;
  return typeof numeric === 'number' && Number.isFinite(numeric) ? numeric : null;
}

function normalizeIconUrl(rawIcon) {
  let url = rawIcon.trim();
  if (url.startsWith('//')) url = `https:${url}`;
  if (!/^https?:\/\//i.test(url)) throw invalidPayload('current.condition.icon');
  // Request the crisp 128px variant of the API-provided icon.
  return url.replace('/64x64/', '/128x128/');
}

/**
 * @param {any} payload Parsed WeatherAPI response
 * @param {string} rawText Exact response body text (kept for the Raw JSON view)
 * @param {{query: string, requestedAs: string}} context
 */
export function normalizeWeatherPayload(payload, rawText, { query, requestedAs }) {
  if (!isRecord(payload)) throw invalidPayload('root');
  const location = payload.location;
  const current = payload.current;
  if (!isRecord(location)) throw invalidPayload('location');
  if (!isRecord(current)) throw invalidPayload('current');
  if (!isRecord(current.condition)) throw invalidPayload('current.condition');

  const name = requireString(location.name, 'location.name');
  const region = allowString(location.region, 'location.region');
  const country = requireString(location.country, 'location.country');
  const tzId = requireString(location.tz_id, 'location.tz_id');
  const localtime = requireString(location.localtime, 'location.localtime');
  const localtimeEpoch = optionalNumber(location.localtime_epoch);

  const tempC = requireNumber(current.temp_c, 'current.temp_c');
  const tempF = requireNumber(current.temp_f, 'current.temp_f');

  let isDay;
  if (current.is_day === 0 || current.is_day === 1) isDay = current.is_day === 1;
  else if (typeof current.is_day === 'boolean') isDay = current.is_day;
  else throw invalidPayload('current.is_day');

  const conditionText = requireString(current.condition.text, 'current.condition.text');
  const iconUrl = normalizeIconUrl(requireString(current.condition.icon, 'current.condition.icon'));
  const conditionCode = optionalNumber(current.condition.code);

  const windKph = requireNumber(current.wind_kph, 'current.wind_kph');
  const windDir = allowString(current.wind_dir, 'current.wind_dir');
  const humidity = requireNumber(current.humidity, 'current.humidity');
  const cloud = requireNumber(current.cloud, 'current.cloud');
  const visibilityKm = requireNumber(current.vis_km, 'current.vis_km');
  const pressureMb = requireNumber(current.pressure_mb, 'current.pressure_mb');
  const uv = requireNumber(current.uv, 'current.uv');
  const lastUpdated = requireString(current.last_updated, 'current.last_updated');
  const lastUpdatedEpoch = optionalNumber(current.last_updated_epoch);

  return Object.freeze({
    rawText,
    query,
    requestedAs,
    location: Object.freeze({
      name,
      region,
      country,
      tzId,
      localtime,
      localtimeEpoch,
      /** e.g. "Mumbai, Maharashtra, India" (duplicate region names are collapsed). */
      fullName:
        region && region.toLowerCase() !== name.toLowerCase()
          ? `${name}, ${region}, ${country}`
          : `${name}, ${country}`,
      shortName: `${name}, ${country}`,
    }),
    current: Object.freeze({
      tempC,
      tempF,
      isDay,
      conditionText,
      iconUrl,
      conditionCode,
      windKph,
      windDir,
      humidity,
      cloud,
      visibilityKm,
      pressureMb,
      uv,
      lastUpdated,
      lastUpdatedEpoch,
    }),
  });
}
