/**
 * Application constants and city-query helpers.
 * All weather values come from WeatherAPI at runtime — nothing here is weather data.
 */

export const DEFAULT_CITY = 'Mumbai';

/**
 * Predefined popular cities (FR-03).
 * `query` is the canonical WeatherAPI location query used for the request, while
 * `name` is what the UI shows on the chip and in the search input.
 *
 * Note: WeatherAPI resolves a plain "Delhi" to Delhi, Ontario (Canada), so the
 * canonical queries disambiguate popular cities explicitly.
 */
export const POPULAR_CITIES = Object.freeze(
  [
    { name: 'Mumbai', query: 'Mumbai, India' },
    { name: 'Delhi', query: 'Delhi, India' },
    { name: 'Bengaluru', query: 'Bengaluru, India' },
    { name: 'Hyderabad', query: 'Hyderabad, India' },
    { name: 'Chennai', query: 'Chennai, India' },
    { name: 'Kolkata', query: 'Kolkata, India' },
    { name: 'Pune', query: 'Pune, India' },
    { name: 'Ahmedabad', query: 'Ahmedabad, India' },
    { name: 'New York', query: 'New York, United States of America' },
    { name: 'London', query: 'London, United Kingdom' },
  ].map((city) => Object.freeze(city))
);

/** Same-origin serverless proxy that talks to WeatherAPI (keeps the API key server-side). */
export const API_ENDPOINT = '/api/weather';

/** Client-side request timeout in milliseconds. */
export const REQUEST_TIMEOUT_MS = 15000;

/** Maximum accepted city input length (matches the input's maxlength). */
export const MAX_CITY_LENGTH = 100;

/**
 * Resolve what the user typed into the query sent to the API.
 * A popular city name (case-insensitive) maps to its canonical query so that
 * e.g. "Delhi" always means Delhi, India. Any other input is passed through as-is.
 */
export function resolveCityQuery(input) {
  const cleaned = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const popular = POPULAR_CITIES.find((city) => city.name.toLowerCase() === cleaned.toLowerCase());
  return popular ? popular.query : cleaned;
}

/** Find the popular city entry (if any) matching a resolved query. */
export function findPopularCityByQuery(query) {
  const normalized = String(query ?? '').trim().toLowerCase();
  if (!normalized) return null;
  return POPULAR_CITIES.find((city) => city.query.toLowerCase() === normalized) ?? null;
}
