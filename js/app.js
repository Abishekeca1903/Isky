/**
 * SKY CRED — application controller.
 * Owns state, request sequencing (so stale responses can never overwrite newer ones),
 * and wires DOM events to the API client and the UI renderer.
 */

import {
  DEFAULT_CITY,
  MAX_CITY_LENGTH,
  POPULAR_CITIES,
  findPopularCityByQuery,
  resolveCityQuery,
} from './config.js';
import { fetchWeather } from './api.js';
import { ERROR_KINDS, WeatherAppError, createError } from './errors.js';
import { determinePersonality } from './personality.js';
import * as ui from './ui.js';

const state = {
  /** Normalized payload of the last successful request (kept when a later search fails). */
  data: null,
  /** Canonical query of the weather currently displayed. */
  activeQuery: null,
  /** Last attempted search: { raw, query } — used by Retry. */
  pending: null,
  /** Monotonic request id; only the response matching the latest id may update the UI. */
  requestSeq: 0,
  /** AbortController of the in-flight request, if any. */
  activeController: null,
};

function normalizeCityInput(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function buildSummary(weather, personality) {
  return `Weather updated for ${weather.location.name}: ${Math.round(weather.current.tempC)} degrees Celsius, ${weather.current.conditionText}. Sky personality: ${personality.title} — ${personality.description}`;
}

/**
 * Fetch weather for a city the user typed / selected and render the outcome.
 * @param {string} rawValue Raw city input
 * @param {{source?: 'init'|'search'|'chip'|'retry'}} [options]
 */
async function loadCity(rawValue, { source = 'search' } = {}) {
  const els = ui.getElements();
  const typed = normalizeCityInput(rawValue);

  // FR-02.4 / FR-08: empty input never triggers an API request.
  if (!typed) {
    ui.showFieldError('Enter a city name to check its weather.');
    els.input.focus();
    return;
  }
  if (typed.length > MAX_CITY_LENGTH) {
    ui.showFieldError(`City names can be at most ${MAX_CITY_LENGTH} characters.`);
    els.input.focus();
    return;
  }
  ui.clearFieldError();

  const query = resolveCityQuery(typed);
  const seq = state.requestSeq + 1;
  state.requestSeq = seq;

  // FR-08: cancel any in-flight request so an outdated response can never land later.
  if (state.activeController) state.activeController.abort();
  const controller = new AbortController();
  state.activeController = controller;
  state.pending = { raw: typed, query };

  // Optimistically highlight a popular chip while its request is in flight.
  const pendingPopular = findPopularCityByQuery(query);
  if (pendingPopular) ui.setActiveChip(pendingPopular.query);

  const hadData = Boolean(state.data);
  if (hadData) ui.showUpdating(typed);
  else ui.showInitialLoading(typed);
  ui.announce(`Loading weather for ${typed}.`);

  try {
    const weather = await fetchWeather(query, { rawQuery: typed, signal: controller.signal });

    // Ignore anything that is not the latest request.
    if (seq !== state.requestSeq) return;

    state.activeController = null;

    const personality = determinePersonality({
      tempC: weather.current.tempC,
      conditionCode: weather.current.conditionCode,
      conditionText: weather.current.conditionText,
      windKph: weather.current.windKph,
    });

    let formatted;
    try {
      formatted = JSON.stringify(JSON.parse(weather.rawText), null, 2);
    } catch {
      formatted = weather.rawText;
    }

    ui.renderWeather(weather, personality);
    ui.setActiveChip(query);
    ui.setJsonData({ formatted, raw: weather.rawText, weather });
    ui.setSearchBusy(false);

    // Commit the new data only once it has rendered successfully, so the error
    // path always refers to the data that is actually on screen.
    state.data = weather;
    state.activeQuery = query;

    ui.announce(buildSummary(weather, personality));

    // After recovering from a fatal error with Retry, move focus to the result heading.
    if (!hadData && source === 'retry') {
      els.heroCity.focus({ preventScroll: true });
    }
  } catch (error) {
    // Superseded requests abort silently; the newer request owns the UI.
    if (error && error.name === 'AbortError') return;
    if (controller.signal.aborted) return;
    if (seq !== state.requestSeq) return;

    state.activeController = null;
    const appError = error instanceof WeatherAppError ? error : createError(ERROR_KINDS.UNEXPECTED);

    if (state.data) {
      // Keep the valid data, clearly marked as the last successful result.
      ui.showDataError(appError, state.data);
      ui.setActiveChip(state.activeQuery);
    } else {
      ui.showInitialError(appError);
      ui.setActiveChip('');
    }
    ui.announce(`${appError.title}. ${appError.message}`);
  }
}

function handleRetry() {
  if (!state.pending) return;
  const els = ui.getElements();
  els.input.value = state.pending.raw;
  loadCity(state.pending.raw, { source: 'retry' });
}

/** Clipboard API with a fallback for browsers/contexts where it is unavailable. */
async function copyTextToClipboard(text) {
  const els = ui.getElements();

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Permission denied or insecure context — fall through to the legacy approach.
    }
  }

  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.setAttribute('aria-hidden', 'true');
  helper.style.position = 'fixed';
  helper.style.top = '0';
  helper.style.left = '-9999px';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.focus();
  helper.select();
  helper.setSelectionRange(0, text.length);

  let succeeded = false;
  try {
    succeeded = document.execCommand('copy');
  } finally {
    helper.remove();
    els.copyButton.focus();
  }
  if (!succeeded) throw new Error('Clipboard copy failed');
}

function setupJsonTabs() {
  const { tabs } = ui.getElements();
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => ui.setJsonView(tab.dataset.view));

    tab.addEventListener('keydown', (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      if (nextIndex === null) return;

      event.preventDefault();
      const nextTab = tabs[nextIndex];
      nextTab.focus();
      ui.setJsonView(nextTab.dataset.view);
    });
  });
}

function init() {
  ui.initUi();
  const els = ui.getElements();

  // FR-03: popular city shortcuts
  ui.renderChips(POPULAR_CITIES, (city) => {
    els.input.value = city.name;
    loadCity(city.name, { source: 'chip' });
  });

  // FR-02: search via button click or Enter (form submit covers both)
  els.form.addEventListener('submit', (event) => {
    event.preventDefault();
    loadCity(els.input.value, { source: 'search' });
  });

  // Clear the empty-input validation as soon as the user starts typing.
  els.input.addEventListener('input', () => {
    if (els.input.getAttribute('aria-invalid') === 'true') ui.clearFieldError();
  });

  els.errorBannerRetry.addEventListener('click', handleRetry);
  els.errorStateRetry.addEventListener('click', handleRetry);

  // FR-07.4: copy whichever JSON view is selected
  els.copyButton.addEventListener('click', async () => {
    const text = ui.getJsonText();
    if (!text) return;
    try {
      await copyTextToClipboard(text);
      ui.setCopyState('copied');
    } catch {
      ui.setCopyState('failed');
    }
  });

  setupJsonTabs();

  // FR-01: Mumbai is the default city and loads automatically on launch.
  els.input.value = DEFAULT_CITY;
  loadCity(DEFAULT_CITY, { source: 'init' });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
