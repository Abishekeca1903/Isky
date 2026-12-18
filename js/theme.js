/**
 * Picks the ambient visual theme for the current conditions.
 * Purely presentational — affects background/accent colors only, never data.
 */

import {
  isCloudyCondition,
  isHazeCondition,
  isRainyCondition,
  isSnowCondition,
  isThunderCondition,
} from './personality.js';

export const DEFAULT_THEME = 'haze';

/**
 * @param {{conditionCode?: number|null, conditionText?: string, isDay?: boolean}} current
 * @returns {'storm'|'snow'|'rain'|'haze'|'cloud'|'clear'|'night'}
 */
export function getWeatherTheme({ conditionCode = null, conditionText = '', isDay = true }) {
  if (isThunderCondition(conditionCode, conditionText)) return 'storm';
  if (isSnowCondition(conditionCode, conditionText)) return 'snow';
  if (isRainyCondition(conditionCode, conditionText)) return 'rain';
  if (isHazeCondition(conditionCode, conditionText)) return 'haze';
  if (isCloudyCondition(conditionCode, conditionText)) return 'cloud';
  return isDay ? 'clear' : 'night';
}
