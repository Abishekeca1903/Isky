# I SKY

**Check the sky's credit score before you step out.**

I SKY is a lightweight weather app built with vanilla HTML, CSS and JavaScript. Pick a city (Mumbai is the default) and it shows live conditions from [WeatherAPI.com](https://www.weatherapi.com/) together with a simple, rule-based "sky personality" recommendation — Freeze Frame, Perfect Day, Sun Alert, Rain Check or Breezy Mode. These personalities are application-generated interpretations, **not a real credit score**.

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
├── .vercelignore           # Keeps .env and tooling out of deployments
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

Typed names are sent to WeatherAPI as typed (whitespace trimmed/collapsed), **except** the ten popular city names (matched case-insensitively), which map to canonical queries so they resolve to the well-known city:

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

This matters in practice: WeatherAPI resolves a plain `Delhi` to Delhi, Ontario (Canada). Any other input (e.g. `Paris`, `Tokyo`, `Springfield, Illinois`) is passed through unchanged after whitespace trimming, so `"City, Country"` searches work as expected.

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
- **Copy** copies the currently selected representation (formatted text or raw text) via the Clipboard API, with a `textarea` + `execCommand` fallback. On Windows, the OS clipboard stores line breaks as CRLF, so formatted JSON read back from the clipboard may contain `\r\n` instead of `\n`; the Raw body is unaffected.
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

Each search increments a sequence counter and aborts the previous `AbortController`. Responses and errors from superseded requests are ignored, and aborted requests never surface a message. Verified with a delayed search (Paris) followed immediately by a fast search (Tokyo): Tokyo stayed on screen after the delayed response would have arrived.

---

## Accessibility

- Landmarks (`header`, `main`, `footer`), a single `h1`, and a skip link to `#main`.
- Search input has a `<label>`, `aria-describedby` pointing at the validation message, `aria-invalid` on error, and a visible focus ring on its field wrapper.
- Native `<button>`s for chips, tabs, copy and retry; all have accessible names.
- Tabs implement the ARIA tabs pattern with roving `tabindex` and Arrow/Home/End keys; the panel's `aria-labelledby` follows the active tab.
- Status changes are announced through a polite live region (`#live-status`); errors use `role="alert"`.
- The JSON `<pre>` is a labelled, focusable, keyboard-scrollable region.
- Decorative SVGs are `aria-hidden`; the condition image has descriptive `alt` and is hidden if the CDN image fails.
- `prefers-reduced-motion` collapses animations and transitions (implemented in CSS; not separately exercised in automated tests).
- Automated `axe-core` scans (WCAG 2 A/AA and 2.1 A/AA) returned **0 violations** in six rendered states: loaded weather, Raw JSON view, empty-input validation, loading skeleton, error banner with existing data, and fatal error card.

---

## Requirement checklist

Status on 18 Dec 2026: **262 automated assertions passed, 0 failed** against the local dev server (live WeatherAPI data plus intercepted payloads and proxy calls), together with screenshot review. Rows marked ⚠️ are implemented but only partially verified. See [Verification run](#verification-run--18-dec-2026) for details.

| ID | Requirement | Implementation | Verified by |
| --- | --- | --- | --- |
| FR-01.1 | Default city is Mumbai | `DEFAULT_CITY = 'Mumbai'` in `js/config.js` | Unit check on config; live initial request `q=Mumbai, India`; hero shows `Mumbai` |
| FR-01.2 | Initial API call on launch | `app.js` `init()` → `loadCity(DEFAULT_CITY)` | First response delayed 1.1 s; request captured while loading, content hidden until it resolved |
| FR-01.3 | Initial loading indicator | Skeleton layout, JSON loading placeholder, busy button | While delayed: skeleton + "Mumbai" status text visible, JSON "Loading", input `Mumbai`, weather content hidden |
| FR-01.4 | Successful response renders weather card | `renderWeather()` fed only by the normalized API payload | Every displayed weather field compared against the live response body |
| FR-01.5 | Failed response shows error state | Fatal error card with Retry, never a blank area | First-load `503`, `401`, malformed payload and 15 s timeout paths exercised |
| FR-02.1 | City search input | `#city-input` labelled via `<label for>` | Used in every browser flow; included in all axe scans |
| FR-02.2 | Search button triggers search | Form submit via `#search-button` | London searched via button; request + rendered temperature, timezone and JSON matched the live API |
| FR-02.3 | Enter key triggers search | Same form submit handler | Delhi, Paris, Tokyo, Chennai and others searched via Enter |
| FR-02.4 | Empty search sends no request and shows validation | `loadCity()` rejects whitespace before fetching; inline `role="alert"` message | API request count unchanged; message text, `aria-invalid=true` and focus on the input checked; valid Paris data kept |
| FR-02.5 | Searching calls the weather API | `resolveCityQuery()` → `fetchWeather()` → `/api/weather` → WeatherAPI | Request URLs inspected during live searches; displayed values matched API responses |
| FR-02.6 | Result updates the weather card | `renderWeather()` runs only for the latest request | Delhi, London, Paris, Tokyo, Chennai, plus all ten chips matched live API responses |
| FR-02.7 | Search failure shows an error | WeatherAPI code `1006` → `CITY_NOT_FOUND` | Intercepted `400 / 1006` for "Atlantis": "City not found" banner; previous data kept |
| FR-03.1 | Ten popular city chips | `POPULAR_CITIES` + `renderChips()` | Unit + DOM: exact names and order `Mumbai, Delhi, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Ahmedabad, New York, London` |
| FR-03.2 | Clicking a chip fetches that city | Chip handler sets the input + calls `loadCity()` | All ten chips clicked in the browser; each sent its canonical query and returned live data |
| FR-03.3 | Search input syncs to the selected chip | `els.input.value = city.name` | Input equalled the chip name after each of the ten chip clicks |
| FR-03.4 | Selected chip is highlighted | `aria-pressed="true"` managed by `setActiveChip()` | Exactly the clicked chip highlighted after all ten clicks; previous chip restored after a failed search |
| FR-03.5 | All weather updates on chip selection | Full `renderWeather()` + `setJsonData()` | Hero city, temperature, timezone and Formatted JSON matched each chip's API response for all ten chips |
| FR-04.1 | Temperature in Celsius | `current.temp_c` → rounded integer with `°C` | Live Mumbai + five intercepted payloads compared with `current.temp_c` |
| FR-04.2 | Wind speed in km/h | `current.wind_kph` → 1 decimal + `km/h` | Metric card and detail wind matched `current.wind_kph` (live + five intercepted payloads) |
| FR-04.3 | API condition icon | `current.condition.icon` upgraded to `128x128`; hidden if loading fails | `src` matched API-derived URL, image loaded (`naturalWidth > 0`), `alt` contained the API condition text (live + five intercepted payloads) |
| FR-04.4 | Local time in the city's timezone | `location.localtime_epoch` + `location.tz_id` via `Intl.DateTimeFormat` | Live Mumbai (`Asia/Kolkata`), London (`Europe/London`), New York (`America/New_York`) matched `tz_id`; formatter unit tests for IST vs New York; timezone check on all five intercepted payloads |
| FR-05.1 | Freeze Frame personality | `PERSONALITIES.FREEZE_FRAME` | Unit copy/gauge + intercepted UI render (gauge 2/5, 10°C boundary) |
| FR-05.2 | Perfect Day personality | `PERSONALITIES.PERFECT_DAY` | Unit + intercepted UI render (gauge 5/5); live Mumbai rendered Perfect Day per rules |
| FR-05.3 | Sun Alert personality | `PERSONALITIES.SUN_ALERT` | Unit + intercepted UI render (gauge 3/5, 35°C boundary) |
| FR-05.4 | Rain Check personality | `PERSONALITIES.RAIN_CHECK` | Unit + intercepted UI render (gauge 2/5, rain condition) |
| FR-05.5 | Breezy Mode personality | `PERSONALITIES.BREEZY_MODE` | Unit + intercepted UI render (gauge 3/5, 30 km/h boundary) |
| FR-05.6 | Dynamic from temperature, condition and wind, with documented thresholds and priority | `determinePersonality()` and `PERSONALITY_RULES` (`<=10°C`, `>=35°C`, `>=30 km/h`; rain > cold > heat > wind > pleasant) | 20 unit checks: boundaries (10/10.1, 34.9/35, 29.9/30), rain/cold/heat/wind overlaps, text-only and code-based rain, thunder text, snow fall-back, copy and gauge levels; five intercepted payloads rendered end-to-end |
| FR-05.7 | Note that this is not a real credit score | Static note in the personality panel + footer | Panel note and footer text checked in the live browser flow |
| FR-06.1 | Humidity metric from `current.humidity` | Primary metric card + meter | Live API + five intercepted payloads compared with API values |
| FR-06.2 | Wind metric from `current.wind_kph` | Primary metric card + meter | Live API + five intercepted payloads compared with API values |
| FR-06.3 | UV index from `current.uv` | Primary metric card + meter | Live API + five intercepted payloads compared with API values |
| FR-06.4 | Secondary info: cloud, visibility, pressure, wind speed/direction, °F, last updated | "More conditions" grid from the six API fields | Live response checked for all six fields; all five intercepted payloads checked for cloud, visibility, pressure, wind speed + direction, °F and last-updated in the city's timezone |
| FR-07.1 | Formatted and Raw JSON tabs | `setupJsonTabs()`, `setJsonView()`; ARIA tabs | Tab click and keyboard switching (ArrowLeft, End, Home) checked: `aria-selected`, `tabindex`, `aria-labelledby` |
| FR-07.2 | Copy the currently selected JSON | `getJsonText()` + Clipboard API with `execCommand` fallback | Raw copy equalled the raw body byte-for-byte; Formatted copy equalled pretty-printed JSON (Windows CRLF normalized); "Copied" feedback checked |
| FR-07.3 | JSON updates after each successful request | `setJsonData()` on every success | Raw/Formatted matched every live search and all ten chip responses; last successful JSON kept after every failure case |
| FR-07.4 | Raw JSON preserves the original response text | Proxy passes upstream status/body through untouched; Raw view uses `textContent` | Raw view exactly equalled the live `/api/weather` body; proxy unit test returned a non-standard 418 body byte-for-byte (including whitespace) |
| FR-07.5 | Scroll through large responses | `.json-pre` bounded height, `overflow-y: auto`, internal scroll; Raw text wraps | Tall Formatted response had `overflow-y: auto` and `scrollHeight > clientHeight`; Raw view at 320 px did not widen the page |
| FR-08.1 | Empty city input validation | Client-side guard + inline alert; no request | Request count unchanged; message, `aria-invalid`, focus checked; valid data retained |
| FR-08.2 | Invalid city → "City not found" | Code `1006` mapping | Banner title/message, stale marker, restored chip and unchanged data + JSON checked |
| FR-08.3 | Invalid API key → API configuration error | Codes `1002, 1004, 2006, 2008, 2009, 1010`, HTTP 401/403, or proxy `CONFIG` | First-load 401 and with-data 401 paths (title, Retry hidden, data kept; first-load hint names `WEATHER_API_KEY`); proxy missing-key path returns `503 CONFIG`; invalid key passed through from WeatherAPI |
| FR-08.4 | Rate limit → temporary service error | Codes `2007, 1008, 1009, 9001`, HTTP 429 | 429 path: "Weather service is busy", Retry shown, valid data kept |
| FR-08.5 | Internet unavailable message | `NETWORK` on fetch rejection | Aborted request → "No internet connection", Retry shown, data kept |
| FR-08.6 | API server unavailable message | 5xx / `UPSTREAM_UNREACHABLE` → `SERVICE_UNAVAILABLE` | First-load and with-data 503 HTML responses → "Weather service unavailable"; proxy test for unreachable upstream (502 `UPSTREAM_UNREACHABLE`) |
| FR-08.7 | Slow response shows a loading indicator | Skeleton (no data) or updating bar + faded content + busy button (existing data) | 1.1 s delayed first load and 1.3 s London search checked mid-flight; skeleton persists until response arrives |
| FR-08.8 | Slow response timeout | 10 s proxy timeout, 15 s client timeout → "Request timed out" | 16 s stalled first load errored client-side at ~15 s with Retry shown (proxy timeout code path not delayed in tests) |
| FR-08.9 | Unexpected response → generic error | Strict normalizer in `weather-data.js` | Malformed first-load JSON and malformed with-data payload (`temp_c: "hot"`) → "Something went wrong"; existing data + JSON unchanged |
| FR-08.10 | Never blank; never replace valid data with incomplete data | Fatal error card vs. data-retaining banner; state committed only after validation | First-load failure states always showed the error card; malformed and error flows never changed valid weather or JSON |
| FR-08.11 | Retry where appropriate | Banner Retry, fatal-card Retry; hidden for non-retryable errors | 429 banner Retry re-ran failed Tokyo search and recovered; fatal-card Retry loaded Mumbai and moved focus to the hero heading; Retry hidden for city-not-found and API-key errors |
| FR-08.12 | Outdated responses ignored | Monotonic request id + `AbortController` | Delayed Paris search (2.6 s) followed immediately by Tokyo: Tokyo remained on screen after the delayed response window; first-load timeout path also covered |
| FR-09.1 | Desktop: centered app, max content width | `.app { width: min(100% - 40px, 1220px); margin-inline: auto; }` | At 1440 and 1280 px: width 1220 px, center delta ≤ 1 px, no overflow |
| FR-09.2 | Laptop/tablet: consistent spacing, adapted cards | Two-column workspace, then single column below 1080 px; hero stacks below 1180 px | 1024, 820, 768, 641, 640 px: no overflow; metrics in one row at 1024/820/768/641 and stacked at 640; details grid ≤ 2 columns at ≤ 860 px |
| FR-09.3 | Mobile: stacked metric cards, optimized search, no horizontal overflow | Mobile styles ≤ 560/420/350 px | 430, 390, 360, 320 px: `scrollWidth <= innerWidth`, all controls/cards inside viewport, metrics stacked, details 1 column at 320 px, Raw JSON at 320 px does not widen the page |
| FR-10.1 | WeatherAPI `/v1/current.json` integration with `key` + `q` | `api/weather.js` reads `WEATHER_API_KEY` from server env and calls WeatherAPI with `key` and `q` | Live browser searches through the local server (same handler as the Vercel function) and direct handler calls returned real WeatherAPI data (`location`/`current`); JSON content type checked on proxy response |
| FR-10.2 | API key in `.env`, not in frontend | Local `.env` (git-ignored); `.vercelignore` excludes `.env*`; Vercel project env `WEATHER_API_KEY` | Browser request URLs contained no key; missing key returns `503 CONFIG`; Vercel project env checked via API (production, preview, development); deployed bundle checked after release |
| FR-10.3 | Live data only; no hardcoded/mock weather | All values rendered from API payload; config holds only city names/queries | Every displayed weather field compared with live API response; intercepted payloads were only used inside the verification harness |
| FR-10.4 | PRD conflict: Mumbai vs Mannargudi | App follows **Mumbai**, per FR-01.1/FR-01.2 and the FR-10 acceptance criteria ("Mumbai weather loads on initial launch") | See Known limitations; change `DEFAULT_CITY` in `js/config.js` if Mannargudi is intended |
| NFR-1 | Fast rendering | No framework/build; static assets + 9 small ES modules + one serverless function | ⚠️ Not benchmarked; page rendered live during tests |
| NFR-2 | Loading feedback immediately after request | `showInitialLoading` / `showUpdating` before `fetch` | Verified in delayed first-load and slow-search tests |
| NFR-3 | Reliability: graceful failures | Error mapping + strict validation + state retention | Error/first-load/timeout/race groups passed (39 assertions) |
| NFR-4 | Security: no frontend secret handling | Key only in server env; never in HTML/CSS/JS | Browser request inspection, proxy tests, and deployed asset/secret check (see Verification run) |
| NFR-5 | Maintainability: separate HTML/CSS/JS | `index.html`, `css/styles.css`, modular `js/*.js` | Structure reviewed (see Project structure) |
| NFR-6 | Compatibility: modern Chrome, Safari, Firefox, Edge | Standard HTML, CSS, ES modules, `fetch`, `AbortController`, `Intl` | ⚠️ Verified in Chrome only (desktop + mobile viewports). Safari, Firefox and Edge were not run in this environment |
| NFR-7 | Accessibility: keyboard + labels | Semantic landmarks, labels, ARIA tabs/live regions, focus management | axe-core 0 violations in six states; keyboard search, tab click/Arrow/Home/End and post-retry focus verified; physical screen reader not tested |
| NFR-8 | Responsiveness | Media queries at 1180/1080/860/720/640/560/420/350 px | 11 viewport widths from 320 to 1440 px: no horizontal overflow |
| NFR-9 | Scalability: modular logic | Separate config, errors, API client, validation, personality, theme, formatters, UI and controller modules | ⚠️ Structure reviewed; no automated load/scalability test |
| Scope | No login, database, profiles, history, forecasts, notifications, payments, admin or backend services | Static frontend + minimal `/api/weather` serverless proxy | Source tree reviewed: no out-of-scope features |

### Responsive & visual verification

Automated layout checks at **1440, 1280, 1024, 820, 768, 641, 640, 430, 390, 360 and 320 px** confirm `scrollWidth <= innerWidth` (no horizontal overflow), every control/chip/card stays inside the viewport, the three metric cards sit in one row above 640 px and stack below it, the details grid uses at most two columns at ≤ 860 px (one at 320 px), and the Raw JSON view does not widen the page at 320 px. The app container is 1220 px wide and centered at 1440 and 1280 px.

Full-page screenshots were reviewed at desktop (1440 px), tablet (768 px), mobile (390 px) and narrow mobile (320 px).

> **Design note:** no reference screenshot was attached to the brief, so the visual design was built from the components described in the PRD (search, popular chips, hero card with personality gauge, three metric cards, secondary conditions, developer JSON panel) rather than matched to a specific image.

---

## Verification run — 18 Dec 2026

Environment: Node v26.15.1, local dev server (`npm run dev`), live WeatherAPI responses, headless Chrome via `playwright-core`, and `axe-core`. **262 assertions passed; 0 failed.** The verification harness lives outside the repository and is not part of the shipped application.

| Group | Checks | What it covered |
| --- | ---: | --- |
| Unit: personality rules & priority | 20 | Exact copy, gauge levels, thresholds (10 / 10.1 / 34.9 / 35 °C, 29.9 / 30 km/h), overlap priority, rain via code or text only, thunder text, snow fall-back |
| Unit: formatters & timezone | 11 | `°C`, `°F`, km/h, humidity, UV, cloud, visibility, pressure formats; local time and last-updated in `Asia/Kolkata` vs `America/New_York` |
| Unit: default city & popular-city mapping | 15 | `DEFAULT_CITY === 'Mumbai'`, exact 10-city list/order, each canonical query (case-insensitive, whitespace-tolerant), non-popular pass-through, explicit `"City, Country"` not rewritten |
| Proxy `/api/weather` contract | 11 | POST → 405 `METHOD_NOT_ALLOWED`; `Cache-Control: no-store`; empty query → 400 `EMPTY_QUERY`; > 100 chars → 400 `INVALID_QUERY`; missing key → 503 `CONFIG`; invalid key passed through as WeatherAPI error; live Mumbai 200 JSON; invalid city → 400 code `1006`; fake upstream 418 status/body passed byte-for-byte (non-standard whitespace); unreachable upstream → 502 `UPSTREAM_UNREACHABLE` |
| Core live browser journey | 84 | 1.1 s delayed initial load (skeleton, busy button, JSON placeholder, input, Mumbai text); every displayed field vs live API; icon loaded; local time/timezone; Formatted = pretty-printed raw body; Raw = exact body text; tabs by click/keyboard (ArrowLeft/End/Home); clipboard copy (Raw exact, Formatted CRLF-normalized); internal JSON scroll; Enter search (Delhi), button search (London), arbitrary city (Paris), all ten popular chips (live request + input sync + highlight + hero city/temp/tz + JSON); no page reload; empty-input validation; no console/page errors; axe scans for loaded, Raw view and validation |
| FR-08 with existing data, retry, slow state, race | 27 | Unknown city → "City not found" (data/JSON/chip kept, stale marker, Retry hidden); recovery via Chennai; invalid key → config error; 429 → busy + Retry recovers Tokyo; 503; network abort; malformed payload; slow London search shows updating state; delayed Paris vs fast Tokyo race; axe scan for error banner |
| FR-08 first-load failures | 12 | 503 → fatal error card + Retry loads Mumbai + focus moves to hero heading; 401 configuration error (hint naming `WEATHER_API_KEY`, Retry hidden); malformed first payload → generic error with Retry; stalled request shows skeleton and times out client-side at ~15 s with Retry; axe scans for fatal error card and loading skeleton |
| FR-04/05/06 personalities (intercepted payloads) | 35 | Five payloads render exact title/copy, gauge 2–5 of 5 segments, °C + condition + icon, humidity/wind/UV metrics and meters, cloud/visibility/pressure/wind + direction/°F/last-updated, timezone and Formatted JSON |
| Responsive layout | 47 | 11 widths (1440 → 320 px): no horizontal overflow, all controls/cards inside viewport, metric row (one row at 641 px, stacked at 640 px), details columns (≤ 2 at ≤ 860 px, 1 at 320 px), 1220 px centered container at ≥ 1280 px; Raw JSON at 320 px; mobile search button; I SKY brand + title |

**Accessibility:** 6 axe-core scans (WCAG 2 A/AA, 2.1 A/AA) — **0 violations** — across loaded weather, Raw JSON view, empty-input validation, loading skeleton, error banner with existing data, and fatal error card. Keyboard flows were exercised (Enter/button search, tab click, Arrow/Home/End keys, post-retry focus).

**Deployment verification:** the production Vercel URL was checked after release for live Mumbai data, search and chips, `/api/weather`, branding, no secret in static assets, and that `/.env` is not publicly served. Results are recorded in the hand-off summary.

**Not covered by automation:**

- Safari, Firefox, Edge and physical mobile devices (Chrome with desktop/mobile viewports was used).
- Screen-reader announcements (ARIA/live regions were inspected; a real screen reader was not run).
- Clipboard legacy fallback (`execCommand`) and the "Copy failed" state.
- Icon CDN failure hiding the image.
- `prefers-reduced-motion` rendering.
- Formal performance benchmarks.
- Rapid simultaneous chip clicks (stale-response handling was tested with a delayed search followed by a fast search).
- Proxy upstream timeout (`UPSTREAM_TIMEOUT`) and invalid `WEATHER_API_BASE` configuration path.

---

## Known limitations & notes

- **Default city PRD conflict:** FR-01.1/FR-01.2 and the FR-10 acceptance criteria specify **Mumbai** on launch, while FR-10's sample URL (`q=mannargudi`) and one bullet mention Mannargudi. The app follows Mumbai. To switch, change `DEFAULT_CITY` in `js/config.js`.
- **Reference screenshot:** none was provided, so pixel-level fidelity to a specific mock-up could not be checked.
- **"Last updated" and local time** are displayed in the **city's** timezone (via `tz_id`), not the visitor's browser timezone.
- **Icon CDN:** condition icons are loaded from `cdn.weatherapi.com`; if that CDN is blocked, the icon is hidden and the condition text still conveys the weather.
- **Copy fallback & Windows line endings:** when the async Clipboard API is unavailable, the legacy `execCommand('copy')` path is used; if both fail the button shows "Copy failed". On Windows, formatted JSON read back from the clipboard has CRLF line breaks instead of LF; the Raw body is unaffected.
- **Proxy is public:** the server-side proxy hides the API key from the browser but can still be called by anyone who can reach the site; see the security note for mitigation options. Rotate any key that has been shared outside Vercel environment settings.
- **Popular city canonicalization** is intentional (see table above) and only applies to the ten chip names; typed names are trimmed/whitespace-collapsed.
- **Personality classification** is a heuristic based on WeatherAPI condition codes/text and fixed thresholds; the exact rules and priority are documented above so they are easy to adjust.

---

Weather data by [WeatherAPI.com](https://www.weatherapi.com/).
