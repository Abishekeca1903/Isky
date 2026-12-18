/**
 * SKY CRED weather interpretation ("Sky personality") — FR-05.
 *
 * Inputs: temperature (°C), weather condition (code + text) and wind speed (km/h).
 * Overlapping conditions are resolved with this priority order:
 *   1. Rainy conditions  → Rain Check
 *   2. Very cold         → Freeze Frame   (temp_c <= 10)
 *   3. Very hot          → Sun Alert      (temp_c >= 35)
 *   4. Windy conditions  → Breezy Mode    (wind_kph >= 30)
 *   5. Otherwise         → Perfect Day
 *
 * These are application-generated interpretations, not a real credit score.
 */

export const PERSONALITIES = Object.freeze({
  FREEZE_FRAME: Object.freeze({
    id: 'freeze-frame',
    title: 'Freeze Frame',
    description: 'Bone-chilling cold. Bundle up tight.',
    icon: 'snow',
    level: 2,
  }),
  PERFECT_DAY: Object.freeze({
    id: 'perfect-day',
    title: 'Perfect Day',
    description: 'Great weather to step outside.',
    icon: 'sparkles',
    level: 5,
  }),
  SUN_ALERT: Object.freeze({
    id: 'sun-alert',
    title: 'Sun Alert',
    description: 'Stay hydrated and avoid excessive sun exposure.',
    icon: 'sun',
    level: 3,
  }),
  RAIN_CHECK: Object.freeze({
    id: 'rain-check',
    title: 'Rain Check',
    description: 'Carry an umbrella before stepping out.',
    icon: 'umbrella',
    level: 2,
  }),
  BREEZY_MODE: Object.freeze({
    id: 'breezy-mode',
    title: 'Breezy Mode',
    description: 'Expect strong winds. Dress accordingly.',
    icon: 'wind',
    level: 3,
  }),
});

/** Clear, single-source thresholds and rule order. */
export const PERSONALITY_RULES = Object.freeze({
  /** temp_c <= this value counts as very cold. */
  veryColdMaxC: 10,
  /** temp_c >= this value counts as very hot. */
  veryHotMinC: 35,
  /** wind_kph >= this value counts as windy. */
  windyMinKph: 30,
  /** Applied top to bottom; first match wins. */
  priority: Object.freeze(['RAIN_CHECK', 'FREEZE_FRAME', 'SUN_ALERT', 'BREEZY_MODE', 'PERFECT_DAY']),
});

// WeatherAPI condition codes for rain, drizzle, showers and thundery rain.
const RAIN_CODES = new Set([
  1063, 1072, 1087, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192, 1195, 1198, 1201,
  1240, 1243, 1246, 1249, 1252, 1273, 1276, 1279, 1282,
]);
const RAIN_TEXT_PATTERN = /\b(rain|rains|rainy|drizzle|drizzling|shower|showers|thunder|thundery|thunderstorm|thunderstorms)\b/i;

const THUNDER_CODES = new Set([1087, 1273, 1276, 1279, 1282]);
const THUNDER_TEXT_PATTERN = /\b(thunder|thundery|thunderstorm|thunderstorms|storm|storms)\b/i;

const SNOW_CODES = new Set([
  1066, 1069, 1072, 1114, 1117, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225, 1237,
  1255, 1258, 1261, 1264,
]);
const SNOW_TEXT_PATTERN = /\b(snow|snowy|snowing|sleet|blizzard|ice pellets|freezing rain|freezing drizzle|hail)\b/i;

const HAZE_CODES = new Set([1012, 1036, 1135, 1147]);
const HAZE_TEXT_PATTERN = /\b(haze|hazy|mist|misty|fog|foggy|smoke|smoky|smog|dust|sand|ash)\b/i;

const CLOUD_TEXT_PATTERN = /\b(cloud|clouds|cloudy|overcast)\b/i;

function hasCode(code, set) {
  return typeof code === 'number' && Number.isFinite(code) && set.has(code);
}

function matches(pattern, text) {
  return typeof text === 'string' && pattern.test(text);
}

/** Rain, drizzle, showers or thundery rain — the "Rainy conditions" bucket. */
export function isRainyCondition(code, text) {
  return hasCode(code, RAIN_CODES) || matches(RAIN_TEXT_PATTERN, text);
}

export function isThunderCondition(code, text) {
  return hasCode(code, THUNDER_CODES) || matches(THUNDER_TEXT_PATTERN, text);
}

export function isSnowCondition(code, text) {
  return hasCode(code, SNOW_CODES) || matches(SNOW_TEXT_PATTERN, text);
}

export function isHazeCondition(code, text) {
  return hasCode(code, HAZE_CODES) || matches(HAZE_TEXT_PATTERN, text);
}

export function isCloudyCondition(code, text) {
  return code === 1006 || code === 1009 || matches(CLOUD_TEXT_PATTERN, text);
}

/**
 * Determine the weather personality for the given conditions.
 * @param {{tempC: number, conditionCode?: number|null, conditionText?: string, windKph: number}} conditions
 * @returns {typeof PERSONALITIES[keyof typeof PERSONALITIES]}
 */
export function determinePersonality({ tempC, conditionCode = null, conditionText = '', windKph }) {
  // 1) Rainy conditions take top priority, regardless of temperature or wind.
  if (isRainyCondition(conditionCode, conditionText)) return PERSONALITIES.RAIN_CHECK;
  // 2) Very cold
  if (tempC <= PERSONALITY_RULES.veryColdMaxC) return PERSONALITIES.FREEZE_FRAME;
  // 3) Very hot
  if (tempC >= PERSONALITY_RULES.veryHotMinC) return PERSONALITIES.SUN_ALERT;
  // 4) Windy
  if (windKph >= PERSONALITY_RULES.windyMinKph) return PERSONALITIES.BREEZY_MODE;
  // 5) Pleasant fallback
  return PERSONALITIES.PERFECT_DAY;
}
