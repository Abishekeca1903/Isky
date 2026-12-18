/**
 * DOM rendering layer. Every function here writes to the page; none of it fetches data.
 * All weather values rendered come from the normalized API payload passed in.
 */

import {
  formatCloudCover,
  formatHumidityValue,
  formatLastUpdated,
  formatLocalTime,
  formatPressure,
  formatTemperatureF,
  formatTemperatureValueC,
  formatUvIndex,
  formatVisibility,
  formatWindKph,
  formatWindValueKph,
  humidityMeterPercent,
  uvMeterPercent,
  windMeterPercent,
} from './formatters.js';
import { getWeatherTheme } from './theme.js';

const GAUGE_SEGMENTS = 5;

const els = {};
let jsonStore = { formatted: '', raw: '', view: 'formatted' };
let copyResetTimer = null;

function byId(id) {
  return document.getElementById(id);
}

export function initUi() {
  const ids = {
    form: 'search-form',
    field: 'search-field',
    input: 'city-input',
    searchButton: 'search-button',
    searchError: 'search-error',
    chips: 'popular-chips',
    errorBanner: 'error-banner',
    errorBannerIcon: 'error-banner-icon-use',
    errorBannerTitle: 'error-banner-title',
    errorBannerMessage: 'error-banner-message',
    errorBannerRetry: 'error-banner-retry',
    updatingBar: 'updating-bar',
    updatingText: 'updating-text',
    skeleton: 'weather-skeleton',
    skeletonStatus: 'skeleton-status-text',
    errorState: 'weather-error',
    errorStateIcon: 'weather-error-icon-use',
    errorStateTitle: 'weather-error-title',
    errorStateMessage: 'weather-error-message',
    errorStateHint: 'weather-error-hint',
    errorStateRetry: 'weather-error-retry',
    content: 'weather-content',
    heroCard: 'hero-card',
    heroCity: 'hero-city',
    heroRegion: 'hero-region',
    heroStale: 'hero-stale',
    heroStaleCity: 'hero-stale-city',
    heroLocalTime: 'hero-localtime',
    heroTimezone: 'hero-timezone',
    heroIcon: 'hero-icon',
    heroTemp: 'hero-temp',
    heroTempValue: 'hero-temp-value',
    heroCondition: 'hero-condition',
    personalityPanel: 'personality-panel',
    personalityGauge: 'personality-gauge',
    personalityTitle: 'personality-title',
    personalityDesc: 'personality-desc',
    metricHumidity: 'metric-humidity-value',
    metricHumidityFill: 'metric-humidity-fill',
    metricWind: 'metric-wind-value',
    metricWindFill: 'metric-wind-fill',
    metricUv: 'metric-uv-value',
    metricUvFill: 'metric-uv-fill',
    detailsCity: 'details-city',
    detailCloud: 'detail-cloud',
    detailVisibility: 'detail-visibility',
    detailPressure: 'detail-pressure',
    detailWind: 'detail-wind',
    detailWindDir: 'detail-wind-dir',
    detailTempF: 'detail-tempf',
    detailUpdated: 'detail-updated',
    jsonMeta: 'json-meta',
    jsonStatus: 'json-status',
    jsonPlaceholder: 'json-placeholder',
    jsonPlaceholderSpinner: 'json-placeholder-spinner',
    jsonPlaceholderText: 'json-placeholder-text',
    jsonPanel: 'json-panel',
    jsonPre: 'json-pre',
    jsonCode: 'json-code',
    copyButton: 'copy-json',
    copyLabel: 'copy-label',
    copyFeedback: 'copy-feedback',
    liveStatus: 'live-status',
  };

  for (const [key, id] of Object.entries(ids)) els[key] = byId(id);
  els.body = document.body;
  els.tabs = Array.from(document.querySelectorAll('[role="tab"]'));

  // WeatherAPI icons come from a CDN; if one fails to load, hide the broken image
  // instead of showing a broken-image glyph (the condition text is always present).
  els.heroIcon.addEventListener('error', () => els.heroIcon.classList.add('is-missing'));
  els.heroIcon.addEventListener('load', () => els.heroIcon.classList.remove('is-missing'));
}

export function getElements() {
  return els;
}

function setHidden(element, hidden) {
  if (element) element.hidden = Boolean(hidden);
}

export function announce(message) {
  if (!els.liveStatus) return;
  els.liveStatus.textContent = '';
  // A microtask gap makes repeated identical announcements get picked up by screen readers.
  Promise.resolve().then(() => {
    els.liveStatus.textContent = message;
  });
}

/* ------------------------------------------------------------------ Search */

export function renderChips(cities, onSelect) {
  els.chips.replaceChildren();
  for (const city of cities) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = city.name;
    chip.dataset.query = city.query;
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('click', () => onSelect(city));
    els.chips.appendChild(chip);
  }
}

/** Highlights the chip whose canonical query matches; pass '' to clear the selection. */
export function setActiveChip(query) {
  const normalized = String(query ?? '').trim().toLowerCase();
  for (const chip of els.chips.querySelectorAll('.chip')) {
    const isActive = normalized !== '' && chip.dataset.query.toLowerCase() === normalized;
    chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }
}

export function setSearchBusy(busy) {
  els.searchButton.classList.toggle('is-busy', Boolean(busy));
  els.form.setAttribute('aria-busy', busy ? 'true' : 'false');
}

export function showFieldError(message) {
  els.searchError.textContent = message;
  setHidden(els.searchError, false);
  els.field.classList.add('has-error');
  els.input.setAttribute('aria-invalid', 'true');
}

export function clearFieldError() {
  els.searchError.textContent = '';
  setHidden(els.searchError, true);
  els.field.classList.remove('has-error');
  els.input.removeAttribute('aria-invalid');
}

/* ----------------------------------------------------------- Weather states */

function resetTransientIndicators() {
  setHidden(els.skeleton, true);
  setHidden(els.errorState, true);
  setHidden(els.errorBanner, true);
  setHidden(els.updatingBar, true);
  els.content.classList.remove('is-updating');
  els.content.removeAttribute('aria-busy');
}

export function showInitialLoading(cityName) {
  resetTransientIndicators();
  setHidden(els.content, true);
  els.skeletonStatus.textContent = `Fetching live weather for ${cityName}…`;
  setHidden(els.skeleton, false);
  setJsonLoading(cityName);
  setSearchBusy(true);
}

export function showUpdating(cityName) {
  setHidden(els.errorBanner, true);
  setHidden(els.heroStale, true);
  els.updatingText.textContent = `Updating weather for “${cityName}”…`;
  setHidden(els.updatingBar, false);
  els.content.classList.add('is-updating');
  els.content.setAttribute('aria-busy', 'true');
  setJsonLoading(cityName);
  setSearchBusy(true);
}

function setHeroIcon(iconUrl, conditionText, isDay) {
  els.heroIcon.classList.remove('is-missing');
  els.heroIcon.src = iconUrl;
  els.heroIcon.alt = `${conditionText} weather icon`;
  els.heroIcon.dataset.daylight = isDay ? 'day' : 'night';
}

function polarPoint(cx, cy, radius, angleDeg) {
  const radians = (angleDeg * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy - radius * Math.sin(radians) };
}

function gaugeArc(cx, cy, radius, startDeg, endDeg) {
  const start = polarPoint(cx, cy, radius, startDeg);
  const end = polarPoint(cx, cy, radius, endDeg);
  const largeArc = Math.abs(startDeg - endDeg) > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** Credit-score style gauge: `level` of 5 segments light up, with the personality icon in the centre. */
function renderGauge(level, icon) {
  const litCount = Math.max(0, Math.min(GAUGE_SEGMENTS, level));
  let basePaths = '';
  let litPaths = '';

  for (let i = 0; i < GAUGE_SEGMENTS; i += 1) {
    const start = 180 - i * 36 - 2.5;
    const end = 180 - (i + 1) * 36 + 2.5;
    const d = gaugeArc(80, 82, 58, start, end);
    basePaths += `<path class="gauge-seg" d="${d}"></path>`;
    litPaths += `<path class="gauge-seg gauge-seg-on${i < litCount ? ' is-on' : ''}" style="--seg:${i}" d="${d}"></path>`;
  }

  els.personalityGauge.innerHTML = `
    <svg viewBox="0 0 160 92" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="gauge-grad" gradientUnits="userSpaceOnUse" x1="12" y1="82" x2="148" y2="82">
          <stop offset="0" class="gauge-stop-a"></stop>
          <stop offset="1" class="gauge-stop-b"></stop>
        </linearGradient>
      </defs>
      ${basePaths}
      ${litPaths}
    </svg>
    <span class="gauge-emblem">
      <svg class="icon" aria-hidden="true" focusable="false"><use href="#icon-${icon}"></use></svg>
    </span>`;
}

/**
 * Populate every weather component from the API payload (FR-04, FR-05, FR-06).
 * @param {ReturnType<import('./weather-data.js').normalizeWeatherPayload>} weather
 * @param {ReturnType<import('./personality.js').determinePersonality>} personality
 */
export function renderWeather(weather, personality) {
  const { location, current } = weather;

  resetTransientIndicators();
  setHidden(els.errorState, true);
  setHidden(els.skeleton, true);
  setHidden(els.heroStale, true);

  // Ambient theme follows the current conditions (presentation only).
  els.body.dataset.theme = getWeatherTheme(current);

  // Hero: location, local time, temperature, condition + API icon
  els.heroCity.textContent = location.name;
  els.heroRegion.textContent =
    location.region && location.region.toLowerCase() !== location.name.toLowerCase()
      ? `${location.region}, ${location.country}`
      : location.country;

  els.heroLocalTime.textContent = formatLocalTime(
    location.localtimeEpoch,
    location.tzId,
    location.localtime
  );
  // IANA timezone id of the searched city, shown under its local time.
  els.heroTimezone.textContent = location.tzId;

  setHeroIcon(current.iconUrl, current.conditionText, current.isDay);
  els.heroTempValue.textContent = formatTemperatureValueC(current.tempC);
  els.heroCondition.textContent = current.conditionText;

  // Personality (FR-05)
  els.personalityPanel.dataset.personality = personality.id;
  els.personalityTitle.textContent = personality.title;
  els.personalityDesc.textContent = personality.description;
  renderGauge(personality.level, personality.icon);

  // Primary metrics (FR-06)
  els.metricHumidity.textContent = formatHumidityValue(current.humidity);
  els.metricHumidityFill.style.setProperty('--fill', `${humidityMeterPercent(current.humidity).toFixed(1)}%`);

  els.metricWind.textContent = formatWindValueKph(current.windKph);
  els.metricWindFill.style.setProperty('--fill', `${windMeterPercent(current.windKph).toFixed(1)}%`);

  els.metricUv.textContent = formatUvIndex(current.uv);
  els.metricUvFill.style.setProperty('--fill', `${uvMeterPercent(current.uv).toFixed(1)}%`);

  // Secondary details (FR-06)
  els.detailsCity.textContent = location.shortName;
  els.detailCloud.textContent = formatCloudCover(current.cloud);
  els.detailVisibility.textContent = formatVisibility(current.visibilityKm);
  els.detailPressure.textContent = formatPressure(current.pressureMb);
  els.detailWind.textContent = formatWindKph(current.windKph);
  els.detailWindDir.textContent = current.windDir ? `· ${current.windDir}` : '';
  els.detailTempF.textContent = formatTemperatureF(current.tempF);
  els.detailUpdated.textContent = formatLastUpdated(
    current.lastUpdatedEpoch,
    location.tzId,
    current.lastUpdated
  );

  setHidden(els.content, false);
}

/* ------------------------------------------------------------ Error states */

/** Fatal error with no weather data to show (initial load failed). */
export function showInitialError(error) {
  resetTransientIndicators();
  setHidden(els.content, true);
  setHidden(els.skeleton, true);

  els.errorState.dataset.tone = error.tone;
  els.errorState.dataset.kind = error.kind;
  els.errorStateIcon.setAttribute('href', `#icon-${error.icon}`);
  els.errorStateTitle.textContent = error.title;
  els.errorStateMessage.textContent = error.message;
  els.errorStateHint.textContent = error.hint || '';
  setHidden(els.errorStateHint, !error.hint);
  setHidden(els.errorStateRetry, !error.retryable);
  setHidden(els.errorState, false);

  setJsonErrorPlaceholder('No response to display. Resolve the error and retry.');
  setSearchBusy(false);
}

/**
 * A search failed, but valid weather data is already on screen.
 * Keep the valid data, mark it clearly as the last successful result, and show the error above it.
 */
export function showDataError(error, weather) {
  setHidden(els.updatingBar, true);
  els.content.classList.remove('is-updating');
  els.content.removeAttribute('aria-busy');

  els.errorBanner.dataset.tone = error.tone;
  els.errorBanner.dataset.kind = error.kind;
  els.errorBannerIcon.setAttribute('href', `#icon-${error.icon}`);
  els.errorBannerTitle.textContent = error.title;
  els.errorBannerMessage.textContent = `${error.message} Showing the last successful result for ${weather.location.name} instead.`;
  setHidden(els.errorBannerRetry, !error.retryable);
  setHidden(els.errorBanner, false);

  els.heroStaleCity.textContent = `${weather.location.name}, ${weather.location.country}`;
  setHidden(els.heroStale, false);

  // The JSON viewer keeps showing the last successful response: restore it if the
  // loading placeholder had replaced it during the failed request.
  els.jsonStatus.dataset.state = 'ok';
  els.jsonStatus.textContent = '200 OK';
  els.jsonMeta.textContent = `Last successful response · ${weather.location.shortName}`;
  els.jsonMeta.title = els.jsonMeta.textContent;
  if (jsonStore.raw) {
    setHidden(els.jsonPlaceholder, true);
    setHidden(els.jsonPre, false);
    els.copyButton.disabled = false;
    resetCopyButton();
  }

  setSearchBusy(false);
}

/* --------------------------------------------------------------- JSON viewer */

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const JSON_TOKEN_PATTERN =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** Lightweight syntax highlighting for the formatted view (display only; copy uses plain text). */
function highlightJson(text) {
  let result = '';
  let lastIndex = 0;
  JSON_TOKEN_PATTERN.lastIndex = 0;
  let match;

  while ((match = JSON_TOKEN_PATTERN.exec(text)) !== null) {
    result += escapeHtml(text.slice(lastIndex, match.index));
    if (match[1] !== undefined) {
      const isKey = Boolean(match[2]);
      result += `<span class="${isKey ? 'tok-key' : 'tok-str'}">${escapeHtml(match[1])}</span>`;
      if (match[2]) result += escapeHtml(match[2]);
    } else if (match[3] !== undefined) {
      result += `<span class="tok-lit">${escapeHtml(match[0])}</span>`;
    } else {
      result += `<span class="tok-num">${escapeHtml(match[0])}</span>`;
    }
    lastIndex = match.index + match[0].length;
  }

  result += escapeHtml(text.slice(lastIndex));
  return result;
}

function applyJsonView() {
  const isRaw = jsonStore.view === 'raw';
  const text = isRaw ? jsonStore.raw : jsonStore.formatted;

  els.jsonPre.classList.toggle('is-raw', isRaw);
  els.jsonPre.classList.toggle('is-formatted', !isRaw);

  if (isRaw) els.jsonCode.textContent = text;
  else els.jsonCode.innerHTML = highlightJson(text);

  els.jsonPre.scrollTop = 0;
  els.jsonPre.scrollLeft = 0;

  for (const tab of els.tabs) {
    const active = tab.dataset.view === jsonStore.view;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
  }
  const activeTab = els.tabs.find((tab) => tab.dataset.view === jsonStore.view);
  if (activeTab) els.jsonPanel.setAttribute('aria-labelledby', activeTab.id);
}

export function setJsonLoading(cityName) {
  els.jsonStatus.dataset.state = 'loading';
  els.jsonStatus.textContent = 'Loading';
  els.jsonMeta.textContent = `Fetching live response for ${cityName}…`;
  els.jsonMeta.title = els.jsonMeta.textContent;
  setHidden(els.jsonPre, true);
  setHidden(els.jsonPlaceholder, false);
  setHidden(els.jsonPlaceholderSpinner, false);
  els.jsonPlaceholderText.textContent = `Fetching live response for ${cityName}…`;
  resetCopyButton();
  els.copyButton.disabled = true;
}

export function setJsonErrorPlaceholder(message) {
  els.jsonStatus.dataset.state = 'error';
  els.jsonStatus.textContent = 'Error';
  els.jsonMeta.textContent = 'No successful response yet';
  els.jsonMeta.title = els.jsonMeta.textContent;
  setHidden(els.jsonPre, true);
  setHidden(els.jsonPlaceholder, false);
  setHidden(els.jsonPlaceholderSpinner, true);
  els.jsonPlaceholderText.textContent = message;
  resetCopyButton();
  els.copyButton.disabled = true;
}

/**
 * Show a successful API response. `raw` is the exact response body text;
 * `formatted` is the same JSON pretty-printed with 2-space indentation.
 */
export function setJsonData({ formatted, raw, weather }) {
  jsonStore = { ...jsonStore, formatted, raw };

  els.jsonStatus.dataset.state = 'ok';
  els.jsonStatus.textContent = '200 OK';
  els.jsonMeta.textContent = `Last successful response · ${weather.location.shortName}`;
  els.jsonMeta.title = els.jsonMeta.textContent;

  setHidden(els.jsonPlaceholder, true);
  setHidden(els.jsonPre, false);
  els.copyButton.disabled = false;
  resetCopyButton();
  applyJsonView();
}

export function setJsonView(view) {
  if (view !== 'formatted' && view !== 'raw') return;
  jsonStore.view = view;
  applyJsonView();
}

export function getJsonView() {
  return jsonStore.view;
}

export function getJsonText(view = jsonStore.view) {
  return view === 'raw' ? jsonStore.raw : jsonStore.formatted;
}

export function hasJsonData() {
  return Boolean(jsonStore.raw);
}

export function resetCopyButton() {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
    copyResetTimer = null;
  }
  els.copyButton.classList.remove('is-copied', 'is-failed');
  els.copyLabel.textContent = 'Copy';
  els.copyFeedback.textContent = '';
}

export function setCopyState(state) {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
    copyResetTimer = null;
  }
  els.copyButton.classList.toggle('is-copied', state === 'copied');
  els.copyButton.classList.toggle('is-failed', state === 'failed');
  els.copyLabel.textContent = state === 'copied' ? 'Copied!' : state === 'failed' ? 'Copy failed' : 'Copy';
  els.copyFeedback.textContent =
    state === 'copied'
      ? 'Copied the selected JSON view to the clipboard.'
      : state === 'failed'
        ? 'Copy failed. Select the JSON text and copy it manually.'
        : '';

  if (state !== 'idle') {
    copyResetTimer = setTimeout(() => {
      copyResetTimer = null;
      resetCopyButton();
    }, 2000);
  }
}
