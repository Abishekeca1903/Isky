/**
 * Display formatting helpers. Values always come from the normalized API payload.
 */

const formatterCache = new Map();

function formatNumber(value, maxDecimals) {
  const key = maxDecimals;
  if (!formatterCache.has(key)) {
    formatterCache.set(
      key,
      new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: maxDecimals })
    );
  }
  return formatterCache.get(key).format(value);
}

export function formatTemperatureC(tempC) {
  return `${formatNumber(tempC, 0)}°C`;
}

export function formatTemperatureValueC(tempC) {
  return formatNumber(tempC, 0);
}

export function formatTemperatureF(tempF) {
  return `${formatNumber(tempF, 1)}°F`;
}

export function formatWindKph(windKph) {
  return `${formatNumber(windKph, 1)} km/h`;
}

export function formatWindValueKph(windKph) {
  return formatNumber(windKph, 1);
}

export function formatHumidityValue(humidity) {
  return formatNumber(humidity, 0);
}

export function formatUvIndex(uv) {
  return formatNumber(uv, 1);
}

export function formatCloudCover(cloud) {
  return `${formatNumber(cloud, 0)}%`;
}

export function formatVisibility(visibilityKm) {
  return `${formatNumber(visibilityKm, 1)} km`;
}

const pressureFormatter = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatPressure(pressureMb) {
  return `${pressureFormatter.format(pressureMb)} mb`;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** Meter fills are decorative: humidity 0–100%, wind scaled to 60 km/h, UV scaled to 11+. */
export function humidityMeterPercent(humidity) {
  return clamp(humidity, 0, 100);
}

export function windMeterPercent(windKph) {
  return clamp((windKph / 60) * 100, 0, 100);
}

export function uvMeterPercent(uv) {
  return clamp((uv / 11) * 100, 0, 100);
}

function zonedParts(epochSeconds, tzId, options) {
  const date = new Date(epochSeconds * 1000);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid epoch');
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: tzId, ...options });
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  return parts;
}

/** e.g. "Fri, 18 Dec · 8:48 AM" in the city's own timezone. */
export function formatLocalTime(epochSeconds, tzId, fallback = '') {
  if (epochSeconds === null || epochSeconds === undefined) return fallback;
  try {
    const parts = zonedParts(epochSeconds, tzId, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return `${parts.weekday}, ${parts.day} ${parts.month} · ${parts.hour}:${parts.minute} ${String(parts.dayPeriod || '').toUpperCase()}`.trim();
  } catch {
    return fallback;
  }
}

/** e.g. "18 Dec 2026, 8:30 AM" in the city's own timezone. */
export function formatLastUpdated(epochSeconds, tzId, fallback = '') {
  if (epochSeconds === null || epochSeconds === undefined) return fallback;
  try {
    const parts = zonedParts(epochSeconds, tzId, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod || '').toUpperCase()}`;
  } catch {
    return fallback;
  }
}

/** Human-readable size for the JSON viewer meta, e.g. "1.6 KB". */
export function formatByteSize(text) {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes < 1024) return `${bytes} B`;
  return `${formatNumber(bytes / 1024, 1)} KB`;
}
