# SKY CRED

**Check the sky's credit score before you step out.**

SKY CRED is a lightweight weather app built with vanilla HTML, CSS and JavaScript. Pick a city (Mumbai is the default) and it shows live conditions from [WeatherAPI.com](https://www.weatherapi.com/) together with a simple, rule-based "sky personality" recommendation — Freeze Frame, Perfect Day, Sun Alert, Rain Check or Breezy Mode. These personalities are application-generated interpretations, **not a real credit score**.

The UI also includes a developer-style **API Response** panel that shows the live JSON response in **Formatted** and **Raw** views, with a copy button for whichever view is selected.

---

## Highlights

- **Live data only** — every weather value is rendered from the WeatherAPI response. Nothing is mocked, hardcoded or bundled.
- **Zero frontend dependencies** — plain HTML, CSS and ES modules; the only runtime dependency is Node's built-in `fetch` for the serverless proxy.
- **API key stays server-side** — the browser calls the same-origin `/api/weather` proxy (`api/weather.js`), which reads `WEATHER_API_KEY` from the server environment and passes WeatherAPI's status code and raw body through unchanged. No key is ever shipped to the browser.
- **Honest error handling** — empty input, unknown city, invalid API key, rate limits, network loss, timeouts, server errors and malformed responses each produce a specific message. Valid data on screen is never replaced by partial data or blanked out.
- **Race protection** — every request gets a sequence number and the previous request is aborted, so a slow earlier response can never overwrite a newer search.
- **Accessible & responsive** — semantic landmarks, labelled controls, visible keyboard focus, ARIA live announcements, keyboard-operable tabs, reduced-motion support, and no horizontal overflow from 320 px phones up to wide desktops.

---

## Project structure

```
.
├── index.html              # Markup, inline SVG icon sprite
├── css/
│   └── styles.css          # Design system, components, themes, responsive rules
├── js/
│   ├── config.js           # Default city, popular cities, endpoint, query resolution
│   ├── errors.js           # Error kinds, user-facing copy, API error mapping
│   ├── api.js              # fetch wrapper: timeout, abort, status/body handling
│   ├── weather-data.js     # Strict validation + normalization of WeatherAPI payloads
│   ├── personality.js      # Sky personality rules and condition classifiers
│   ├── theme.js            # Ambient theme selection (presentation only)
│   ├── formatters.js       # Number, temperature, time and timezone formatting
│   ├── ui.js               # DOM rendering for every state (no fetching)
│   └── app.js              # State, request sequencing, events, retry, clipboard
├── api/
│   └── weather.js          # Serverless proxy for /api/weather (Vercel Node function)
├── server.js               # Dependency-free local dev server (static + /api/weather)
├── vercel.json             # Security headers, no-store for /api/*
├── package.json            # Scripts: dev / start
├── .env.example            # Template for local environment variables
└── .gitignore
```

---

## Run locally

Requirements: **Node.js 18+** (uses the built-in `fetch`, `AbortController` and `node:http`). No `npm install` is needed.

1. Create a `.env` file in the project root (copy `.env.example`) and add your WeatherAPI key:

   ```dotenv
   WEATHER_API_KEY=your_weatherapi_key_here
   ```

   You can get a free key at <https://www.weatherapi.com/signup.aspx>.

2. Start the dev server:

   ```bash
   npm run dev
   ```

3. Open <http://localhost:4173>.

`server.js` serves the static files and routes `/api/weather` through the exact same handler that runs as the Vercel function in production, so local behaviour matches deployment. `.env` is git-ignored — never commit it.

Environment variables used by the server side:

| Variable | Required | Purpose |
| --- | --- | --- |
| `WEATHER_API_KEY` | Yes | WeatherAPI key, read only on the server. |
| `WEATHER_API_BASE` | No | Overrides the upstream URL (defaults to `https://api.weatherapi.com/v1/current.json`). Useful for testing. |
| `PORT` / `HOST` | No | Local dev server port (default `4173`) and host (default `127.0.0.1`). |

---

## Deploy on Vercel

The repository is ready to deploy as-is — `index.html`/`css`/`js` are served statically and `api/weather.js` becomes a serverless function.

**Dashboard**

1. Import this repository in Vercel (framework preset: *Other*, no build command).
2. In **Settings → Environment Variables**, add `WEATHER_API_KEY` for Production, Preview and Development.
3. Deploy.

**CLI**

```bash
npm i -g vercel
vercel link
vercel env add WEATHER_API_KEY production   # repeat for preview / development
vercel --prod
```

### Security note about the API key

The key is read from `process.env.WEATHER_API_KEY` inside the serverless function; it never appears in the HTML, CSS, JS bundle or network requests made by the browser. `.env` is ignored by git.

That said, a server-side proxy is **not** a substitute for access control: anyone who can open the deployed site can call `/api/weather?q=...` and consume your WeatherAPI quota. For a public production app, use a dedicated restricted key, monitor usage, and add caching or rate limiting in front of the proxy. Also rotate any key that has been shared in chat or logs.

---

## How it works

### Request flow

1. `app.js` validates the input and resolves a canonical query (`config.js`).
2. Previous in-flight requests are aborted and a new sequence number is issued.
3. `api.js` calls `/api/weather?q=<query>` with a 15 s client timeout.
4. `api/weather.js` validates `q` (GET only, max 100 chars), adds the server-side key, calls WeatherAPI with a 10 s timeout, and returns **WeatherAPI's status code and raw body unchanged**. Its own failures (missing key, upstream timeout, upstream unreachable) are returned as `{ "error": { "kind", "message" } }`.
5. `api.js` parses the text, maps non-2xx responses through `errors.js`, and validates the payload with `weather-data.js`.
6. Only the response matching the latest sequence number is rendered (`ui.js`).

### City input & popular cities

Popular city chips: **Mumbai, Delhi, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Ahmedabad, New York, London**. Clicking a chip fills the search input, highlights that chip, and fetches the city. A typed search retains whatever the user typed in the input.

Typed names are sent to WeatherAPI as-is, **except** the ten popular city names (matched case-insensitively), which map to canonical queries so they resolve to the well-known city:

| Chip / typed name | Query sent to WeatherAPI |
| --- | --- |
| Mumbai | `Mumbai, India` |
| Delhi | `Delhi, India` |
| Bengaluru | `Bengaluru, India` |
| Hyderabad | `Hyderabad, India` |
| Chennai | `Chennai, India` |
| Kolkata | `Kolkata, India` |
| Pune | `Pune, India` |
| Ahmedabad | `Ahmedabad, India` |
| New York | `New York, United States of America` |
| London | `London, United Kingdom` |

This matters in practice: WeatherAPI resolves a plain `Delhi` to Delhi, Ontario (Canada). Any other input (e.g. `Paris`, `Tokyo`, `Springfield, Illinois`) is sent unchanged, so `"City, Country"` searches work as expected.

### Sky personality rules (FR-05)

Evaluated top to bottom; **the first matching rule wins**.

| Priority | Personality | Rule | Gauge | Message |
| --- | --- | --- | --- | --- |
| 1 | **Rain Check** | Rainy condition: WeatherAPI codes for rain, drizzle, showers, freezing rain/drizzle and thundery rain, or condition text mentioning rain/drizzle/shower/thunder | 2 / 5 | Carry an umbrella before stepping out. |
| 2 | **Freeze Frame** | `temp_c <= 10` | 2 / 5 | Bone-chilling cold. Bundle up tight. |
| 3 | **Sun Alert** | `temp_c >= 35` | 3 / 5 | Stay hydrated and avoid excessive sun exposure. |
| 4 | **Breezy Mode** | `wind_kph >= 30` | 3 / 5 | Expect strong winds. Dress accordingly. |
| 5 | **Perfect Day** | Anything else | 5 / 5 | Great weather to step outside. |

Notes:

- Rain is checked first, so rain at 2 °C or 40 °C is still **Rain Check**. Freezing rain and freezing drizzle count as rain; sleet, snow and ice pellets do not, so cold sleet/snow falls through to **Freeze Frame**.
- When rules overlap otherwise, cold beats wind and heat beats wind.
- The thresholds live in one place: `PERSONALITY_RULES` in `js/personality.js` (`veryColdMaxC: 10`, `veryHotMinC: 35`, `windyMinKph: 30`).
- The gauge level only drives the 5-segment arc; it is a presentational device, not a score.

### Data mapping (FR-04, FR-06)

All values come from the WeatherAPI `/v1/current.json` response.

| UI element | API field | Display format |
| --- | --- | --- |
| City / region | `location.name`, `location.region`, `location.country` | e.g. `Mumbai` · `Maharashtra, India` |
| Local time | `location.localtime_epoch` with `location.tz_id` | `Fri, 18 Dec · 9:06 AM` in the city's timezone; falls back to `location.localtime` |
| Timezone | `location.tz_id` | `Asia/Kolkata` |
| Condition icon | `current.condition.icon` | `//cdn.weatherapi.com/...` → `https://…/128x128/…` |
| Temperature | `current.temp_c` | rounded integer `°C` (hero); `current.temp_f` → `75.1°F` in details |
| Condition text | `current.condition.text` | as provided |
| Humidity | `current.humidity` | integer `%` |
| Wind | `current.wind_kph` (+ `current.wind_dir` in details) | 1 decimal `km/h`, e.g. `6.8 km/h · NE` |
| UV index | `current.uv` | 1 decimal |
| Cloud coverage | `current.cloud` | integer `%` |
| Visibility | `current.vis_km` | 1 decimal `km` |
| Pressure | `current.pressure_mb` | integer `mb` |
| Last updated | `current.last_updated_epoch` with `location.tz_id` | `18 Dec 2026, 9:00 AM` in the city's timezone; falls back to `current.last_updated` |

Status icons and background theme follow the condition code/text and `current.is_day` (themes: haze, clear, night, cloud, rain, storm, snow).

### JSON viewer (FR-07)

- **Formatted** — the same response pretty-printed with 2-space indentation and syntax colouring.
- **Raw** — the exact response body text returned by the proxy, unmodified (verified byte-for-byte in tests, including non-standard upstream whitespace). It wraps long lines so it never causes horizontal page overflow.
- **Copy** copies the currently selected representation (formatted text or raw text) via the Clipboard API, with a `textarea` + `execCommand` fallback. In the Raw view on Windows, the OS clipboard may normalize line endings.
- The panel has a bounded height and scrolls internally; it updates after every successful request and keeps the last successful response when a later search fails.

### Error handling (FR-08)

When a search fails **and valid data is already displayed**, the valid data stays on screen, the previous chip highlight is restored, a banner explains what went wrong, and the hero card is marked *"Showing the last successful result for <city> — not the latest search."* The JSON viewer keeps the last successful response. When the **first** load fails (no data yet), a full error card is shown instead — never a blank area.

| Situation | Detected from | Title shown | Retry? | Data kept? |
| --- | --- | --- | --- | --- |
| Empty / whitespace input | Client validation, no request sent | Inline: “Enter a city name to check its weather.” | n/a | n/a |
| City not found | WeatherAPI code `1006` (HTTP 400) | **City not found** | No | Yes, if any |
| Invalid / missing API key | Codes `1002, 1004, 2006, 2008, 2009, 1010`, HTTP 401/403, or proxy `CONFIG` | **API configuration error** | No | Yes, if any |
| Rate limit / quota | Codes `2007, 1008, 1009, 9001` or HTTP 429 | **Weather service is busy** | Yes | Yes, if any |
| Network unreachable | `fetch` rejection (offline, blocked) | **No internet connection** | Yes | Yes, if any |
| Upstream timeout | Proxy `UPSTREAM_TIMEOUT` (10 s) or client timeout (15 s) | **Request timed out** | Yes | Yes, if any |
| Server / upstream unavailable | Proxy `UPSTREAM_UNREACHABLE`, HTTP 5xx | **Weather service unavailable** | Yes | Yes, if any |
| Unexpected / incomplete response | Non-JSON body, missing or wrongly typed required field, non-HTTP icon URL | **Something went wrong** | Yes | Yes, if any |

Retry re-issues the last attempted search. After a retry succeeds from the fatal error state, focus moves to the city heading.

### Request sequencing

Each search increments a sequence counter and aborts the previous `AbortController`. Responses and errors from superseded requests are ignored, and aborted requests never surface a message. This is covered by tests for a slow-then-fast search and for rapid chip clicks.

---

## Accessibility

- Landmarks (`header`, `main`, `footer`), one `h1`, logical heading order, skip link to `#main`.
- Search input has a `<label>`, `aria-describedby` pointing at the validation message, `aria-invalid` on error, and a visible focus ring on its field wrapper.
- Native `<button>`s for chips, tabs, copy and retry; all have accessible names.
- Tabs implement the ARIA tabs pattern with roving `tabindex` and Arrow/Home/End keys; the panel's `aria-labelledby` follows the active tab.
- Status changes are announced through a polite live region (`#live-status`); errors use `role="alert"`.
- The JSON `<pre>` is a labelled, focusable, keyboard-scrollable region.
- Decorative SVGs are `aria-hidden`; the condition image has descriptive `alt` and is hidden if the CDN image fails.
- `prefers-reduced-motion` collapses animations and transitions.
- Text colour contrast was measured against actual rendered backgrounds; muted labels were brightened and a soft top scrim was added so the header wordmark stays legible over the ambient glow.

---

## Requirement checklist

Status legend: ✅ implemented and verified by the automated tests listed · ⚠️ implemented/verified with the caveat noted.

| ID | Requirement | Implementation | Verification |
| --- | --- | --- | --- |
| FR-01 | Mumbai default, auto-fetch on load, loading indicator | `app.js` `init()` → `loadCity(DEFAULT_CITY)`; skeleton + JSON placeholder + busy button | CORE-01, CORE-02 (live + delayed mock); UI-03 |
| FR-02.1 | Search via button and Enter | Single `submit` handler on `#search-form` | CORE-03 (Enter), CORE-04 (button) |
| FR-02.2 | Empty input must not request; validation message | `loadCity` rejects empty/whitespace before any fetch; inline role=alert message | CORE-07 (asserts no `/api/weather` request) |
| FR-02.3 | Input retains searched city | Input value is never overwritten on search | CORE-03, CORE-04, CORE-05, CORE-08 |
| FR-02.4 | Invalid city → “City not found” | WeatherAPI `1006` → `CITY_NOT_FOUND` | CORE-08 (live API), ERR-01 |
| FR-02.5 | Multiple searches without refresh | No page reload; state updated in place | CORE-05 (DOM marker survives) |
| FR-03 | 10 popular city chips; click syncs input, highlights active, updates weather | `renderChips`, `setActiveChip`, `POPULAR_CITIES` | CORE-01 (exact list/order), CORE-06 (Bengaluru, New York), UI-06 (keyboard), ERR-13 (rapid clicks) |
| FR-04.1 | Temperature in °C | `hero-temp-value` with `°C` unit | CORE-01, PER-02 (mocked values incl. negative), ERR-10 |
| FR-04.2 | Wind speed in km/h | `metric-wind-value`, `detail-wind` | PER-02, CORE-01 |
| FR-04.3 | API condition icon | `current.condition.icon` upgraded to 128×128; error handler hides broken image | CORE-01 (loaded image), PER-02 (URL per scenario) |
| FR-04.4 | City-local time from timezone | `Intl.DateTimeFormat` with `location.tz_id` | CORE-01 (`Asia/Kolkata`), CORE-06 (`America/New_York`), CORE-03 (`Europe/London`), PER-02 |
| FR-05.1 | Freeze Frame copy | `PERSONALITIES.FREEZE_FRAME` | PER-01 (exact copy), PER-02 (rendered) |
| FR-05.2 | Perfect Day copy | `PERSONALITIES.PERFECT_DAY` | PER-01, PER-02 |
| FR-05.3 | Sun Alert copy | `PERSONALITIES.SUN_ALERT` | PER-01, PER-02 |
| FR-05.4 | Rain Check copy | `PERSONALITIES.RAIN_CHECK` | PER-01, PER-02 |
| FR-05.5 | Breezy Mode copy | `PERSONALITIES.BREEZY_MODE` | PER-01, PER-02 |
| FR-05.6 | Dynamic from temperature, condition, wind with documented thresholds and priority | `determinePersonality`, `PERSONALITY_RULES`, README table | PER-01 (boundaries, overlaps, text-only, snow/sleet), PER-02, PER-04 |
| FR-05.7 | Note that it is not a real credit score | Static note in the personality panel + footer | CORE-01, PER-02, UI-05 |
| FR-06.1 | Humidity (`current.humidity`) | Metric card + meter | PER-02 (values 78/88/20/51/46 from mock payloads) |
| FR-06.2 | Wind (`current.wind_kph`) | Metric card + meter | PER-02 |
| FR-06.3 | UV index (`current.uv`) | Metric card + meter | PER-02 |
| FR-06.4 | Cloud coverage, visibility, pressure, wind speed, °F, last updated | “More conditions” grid | PER-02 (all six fields), CORE-01 |
| FR-07.1 | Formatted + Raw tabs | `setupJsonTabs`, `setJsonView`; arrow/Home/End keys | CORE-09, CORE-12, PER-03 |
| FR-07.2 | Copy the currently selected representation | `getJsonText()` → clipboard + fallback | CORE-11 (formatted and raw compared to clipboard), UI-06 (keyboard) |
| FR-07.3 | Updates after each successful request | `setJsonData` on every success | CORE-10, PER-03 (mock raw) |
| FR-07.4 | Raw preserves original response text | Proxy passes upstream body through untouched; raw view uses `textContent` | CORE-09 (byte-for-byte vs network response), PER-03 (4-space + newline), ERR-15 |
| FR-07.5 | Scrollable viewer | Bounded panel with internal vertical scroll; raw text wraps | CORE-09, UI-01 (at 320 px) |
| FR-08.1 | Invalid city “City not found” (with and without existing data) | `CITY_NOT_FOUND`; warning tone; no Retry | CORE-08, ERR-01 |
| FR-08.2 | Invalid API key configuration error | `INVALID_API_KEY`; hint mentions `WEATHER_API_KEY` | ERR-02 (401/403/`CONFIG`), ERR-14 |
| FR-08.3 | Rate limit temporary service message | `RATE_LIMIT`; warning tone; Retry shown | ERR-04, ERR-14 |
| FR-08.4 | Network error message | `NETWORK` on fetch rejection | ERR-05, ERR-14 |
| FR-08.5 | Server unavailable message | `SERVICE_UNAVAILABLE` for 5xx/`UPSTREAM_UNREACHABLE` | ERR-03, ERR-14 |
| FR-08.6 | Slow response keeps loading indicator | Skeleton stays until data arrives; existing data shows updating bar | CORE-02 (2.6 s mock), ERR-11 |
| FR-08.7 | Unexpected response → generic error | Strict validation in `weather-data.js`; 14 malformed-payload variants | ERR-08, ERR-09 |
| FR-08.8 | Never a blank card; never replace valid data with incomplete data | Fatal error card vs. data-retaining banner; state committed only after successful render | ERR-01, ERR-08 (all fields unchanged), ERR-09 |
| FR-08.9 | Retry where appropriate | Banner and fatal-card Retry buttons; hidden for non-retryable errors | ERR-01, ERR-02, ERR-04, ERR-05, ERR-10 |
| FR-08.10 | Ignore outdated responses | Sequence counter + abort of previous request | ERR-12 (slow then fast), ERR-13 (rapid chip clicks), ERR-06/07 (timeout/abort) |
| FR-10 | WeatherAPI integration | `api/weather.js` proxy + `api.js` client; `/v1/current.json` | CORE-01, CORE-03 (live requests), ERR-15 (proxy contract) |
| NFR | Separate modular HTML/CSS/JS; accessible; modern browsers; no mock data; key in `.env` not committed; no out-of-scope features | See structure; 9 small ES modules; README security note | UI-01 … UI-07, axe scans (0 violations in 6 states), contrast audit, `.gitignore` |

### Responsive & visual verification

Automated layout checks at **1440, 1280, 1024, 820, 768, 430, 390, 360 and 320 px** confirm `scrollWidth <= innerWidth` (no horizontal overflow), every control/chip/card stays inside the viewport, the three metric cards sit in one row on wide screens and stack vertically at mobile widths, and the Raw JSON wraps inside its card at 320 px. Full-page screenshots were reviewed at desktop, tablet and mobile sizes.

> **Design note:** no reference screenshot was attached to the brief, so the visual design was built from the components described in the PRD (search, popular chips, hero card with personality gauge, three metric cards, secondary conditions, JSON developer panel) rather than matched to a specific image.

---

## Testing performed

An end-to-end suite of **40 checks** was run in real headless Chrome via `playwright-core` against the local dev server, combining live WeatherAPI calls (Mumbai, London, Paris, Tokyo, Cape Town, Sydney, Bengaluru, New York, Chennai, Pune, invalid city) with request interception for deterministic failure scenarios:

- **Core (12):** default load, loading indicator, Enter/button search, multiple searches without reload, popular chips, empty-input validation, invalid city with stale marker and recovery, JSON tabs/raw text/scroll, JSON updates and retention on error, copy per selected view, keyboard tab navigation.
- **Personality (4):** exact copy for all five personalities, threshold boundaries (10 / 10.1 / 34.9 / 35 °C, 29.9 / 30 km/h), overlap priority, text-only and code-based rain, snow/sleet behaviour, gauge levels and emblem icons, per-field rendering from mocked payloads, raw-text preservation, ambient themes.
- **Errors (17):** every error kind and mapping path, first-load vs. existing-data presentation, retry recovery (banner and fatal card, with focus management), client timeout, external abort, 14 malformed-payload variants leaving valid data untouched, slow-search updating state, race protection, rapid chip clicks, proxy contract (GET only, query validation, `no-store`, pass-through status and body).
- **UI/A11y (7):** overflow and metric stacking across nine viewports, axe scans in six states (loaded, raw view, error banner, skeleton, fatal error, validation — 0 violations), semantics, keyboard-only flow, reduced motion.

A separate contrast audit sampled the rendered pixels behind 35 text elements; all met WCAG AA thresholds after the fixes noted above.

---

## Known limitations & notes

- **Reference screenshot:** none was provided, so pixel-level fidelity to a specific mock-up could not be checked.
- **“Last updated” and local time** are displayed in the **city's** timezone (via `tz_id`), not the visitor's browser timezone.
- **Icon CDN:** condition icons are loaded from `cdn.weatherapi.com`; if that CDN is blocked, the icon is hidden and the condition text still conveys the weather.
- **Copy fallback:** when the async Clipboard API is unavailable, the legacy `execCommand('copy')` path is used; if both fail the button shows “Copy failed”.
- **Proxy is public:** the server-side proxy hides the API key from the browser but can still be called by anyone who can reach the site; see the security note for mitigation options.
- **Popular city canonicalization** is intentional (see table above) and only applies to the ten chip names.
- **Personality classification** is a heuristic based on WeatherAPI condition codes/text and fixed thresholds; the exact rules and priority are documented above so they are easy to adjust.

---

Weather data by [WeatherAPI.com](https://www.weatherapi.com/).
