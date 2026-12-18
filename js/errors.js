/**
 * Error model and mapping from API / network failures to user-facing messages (FR-08).
 */

export const ERROR_KINDS = Object.freeze({
  CITY_NOT_FOUND: 'CITY_NOT_FOUND',
  INVALID_API_KEY: 'INVALID_API_KEY',
  RATE_LIMIT: 'RATE_LIMIT',
  NETWORK: 'NETWORK',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  TIMEOUT: 'TIMEOUT',
  UNEXPECTED: 'UNEXPECTED',
});

/** Error raised for every expected failure mode so the UI can render a consistent state. */
export class WeatherAppError extends Error {
  /**
   * @param {string} kind One of ERROR_KINDS
   * @param {{title: string, message: string, hint?: string, tone?: 'danger'|'warning', icon?: string, retryable?: boolean, upstreamCode?: number|null, httpStatus?: number|null}} details
   */
  constructor(kind, details) {
    super(details.message);
    this.name = 'WeatherAppError';
    this.kind = kind;
    this.title = details.title;
    this.message = details.message;
    this.hint = details.hint || '';
    this.tone = details.tone || 'danger';
    this.icon = details.icon || 'alert';
    this.retryable = details.retryable !== false;
    this.upstreamCode = details.upstreamCode ?? null;
    this.httpStatus = details.httpStatus ?? null;
  }
}

const ERROR_DEFINITIONS = {
  [ERROR_KINDS.CITY_NOT_FOUND]: {
    title: 'City not found',
    message: (query) =>
      query
        ? `We couldn't find “${query}” in the weather service. Check the spelling or try a nearby city.`
        : "We couldn't find that city in the weather service. Check the spelling or try a nearby city.",
    hint: 'Tip: choose a popular city, or search as "City, Country" (for example, "Paris, France").',
    tone: 'warning',
    icon: 'pin',
    retryable: false, // retrying the exact same unknown city cannot succeed
  },
  [ERROR_KINDS.INVALID_API_KEY]: {
    title: 'API configuration error',
    message:
      'The weather service key is missing, invalid, or disabled, so live weather cannot be fetched right now.',
    hint: "Site owner: check that WEATHER_API_KEY is set correctly in the server's environment variables.",
    tone: 'danger',
    icon: 'key',
    retryable: false,
  },
  [ERROR_KINDS.RATE_LIMIT]: {
    title: 'Weather service is busy',
    message:
      'The weather service has temporarily limited requests. Please wait a moment and try again.',
    hint: 'This is temporary — retrying shortly usually works.',
    tone: 'warning',
    icon: 'clock',
    retryable: true,
  },
  [ERROR_KINDS.NETWORK]: {
    title: 'No internet connection',
    message:
      "We couldn't reach the weather service. Check your internet connection and try again.",
    hint: 'If you are online, the weather service may be temporarily unreachable.',
    tone: 'danger',
    icon: 'wifi-off',
    retryable: true,
  },
  [ERROR_KINDS.SERVICE_UNAVAILABLE]: {
    title: 'Weather service unavailable',
    message: 'The weather service is not responding right now. Please try again in a moment.',
    hint: 'This is usually temporary.',
    tone: 'danger',
    icon: 'server',
    retryable: true,
  },
  [ERROR_KINDS.TIMEOUT]: {
    title: 'Request timed out',
    message:
      'The weather service took too long to respond. Check your connection and try again.',
    hint: 'Slow responses are often temporary.',
    tone: 'danger',
    icon: 'clock',
    retryable: true,
  },
  [ERROR_KINDS.UNEXPECTED]: {
    title: 'Something went wrong',
    message:
      'We received an unexpected response from the weather service. Please try again.',
    hint: '',
    tone: 'danger',
    icon: 'alert',
    retryable: true,
  },
};

/**
 * Build a WeatherAppError for a known kind.
 * @param {string} kind
 * @param {{query?: string, upstreamCode?: number|null, httpStatus?: number|null}} [context]
 */
export function createError(kind, context = {}) {
  const definition = ERROR_DEFINITIONS[kind] || ERROR_DEFINITIONS[ERROR_KINDS.UNEXPECTED];
  const message =
    typeof definition.message === 'function' ? definition.message(context.query) : definition.message;
  return new WeatherAppError(kind, {
    title: definition.title,
    message,
    hint: definition.hint,
    tone: definition.tone,
    icon: definition.icon,
    retryable: definition.retryable,
    upstreamCode: context.upstreamCode ?? null,
    httpStatus: context.httpStatus ?? null,
  });
}

// WeatherAPI error codes → failure kinds.
const API_KEY_CODES = new Set([1002, 1004, 2006, 2008, 2009, 1010]);
const RATE_LIMIT_CODES = new Set([2007, 1008, 1009, 9001]);
const CITY_NOT_FOUND_CODES = new Set([1006]);

/**
 * Translate a non-2xx response (from our proxy or passed through from WeatherAPI) into an error.
 * @param {{status: number, payload: any, query: string}} input
 * @returns {WeatherAppError}
 */
export function mapUpstreamFailure({ status, payload, query }) {
  const errorObject = payload && typeof payload === 'object' && payload.error ? payload.error : null;
  const proxyKind = errorObject && typeof errorObject.kind === 'string' ? errorObject.kind : null;
  const upstreamCode =
    errorObject && errorObject.code !== undefined && Number.isFinite(Number(errorObject.code))
      ? Number(errorObject.code)
      : null;

  const context = { query, upstreamCode, httpStatus: status };

  // Errors produced by our own serverless proxy (api/weather.js).
  if (proxyKind) {
    switch (proxyKind) {
      case 'CONFIG':
        return createError(ERROR_KINDS.INVALID_API_KEY, context);
      case 'UPSTREAM_TIMEOUT':
        return createError(ERROR_KINDS.TIMEOUT, context);
      case 'UPSTREAM_UNREACHABLE':
        return createError(ERROR_KINDS.SERVICE_UNAVAILABLE, context);
      default:
        return createError(ERROR_KINDS.UNEXPECTED, context);
    }
  }

  // Errors returned by WeatherAPI ({ error: { code, message } }).
  if (upstreamCode !== null) {
    if (CITY_NOT_FOUND_CODES.has(upstreamCode)) return createError(ERROR_KINDS.CITY_NOT_FOUND, context);
    if (API_KEY_CODES.has(upstreamCode)) return createError(ERROR_KINDS.INVALID_API_KEY, context);
    if (RATE_LIMIT_CODES.has(upstreamCode)) return createError(ERROR_KINDS.RATE_LIMIT, context);
  }

  if (status === 429) return createError(ERROR_KINDS.RATE_LIMIT, context);
  if (status === 401 || status === 403) return createError(ERROR_KINDS.INVALID_API_KEY, context);
  if (status >= 500) return createError(ERROR_KINDS.SERVICE_UNAVAILABLE, context);

  return createError(ERROR_KINDS.UNEXPECTED, context);
}
