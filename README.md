# Cadence — Cross-Browser Instagram Discovery Extension Builder

Cadence is a web-based configurator, offline simulator, and Manifest V3 packager for **Microsoft Edge**, **Google Chrome**, and **Mozilla Firefox**. Configure paced profile discovery rules, test every behavior offline, and download a ready-to-load browser extension archive straight from the top bar.

## Supported Browsers

All three major browsers are supported from the same unified WebExtension codebase (`ext = globalThis.browser ?? globalThis.chrome`) with tailored Manifest V3 packaging:

| Browser | Engine | Background Model | Options UI | Min Version | Archive | Extensions Page |
| --- | --- | --- | --- | --- | --- | --- |
| **Microsoft Edge** | Chromium MV3 | `service_worker` (`background.js`) | `options_page` | Edge 99+ | `cadence-edge-extension.zip` | `edge://extensions` |
| **Google Chrome** | Chromium MV3 | `service_worker` (`background.js`) | `options_page` | Chrome 99+ | `cadence-chrome-extension.zip` | `chrome://extensions` |
| **Mozilla Firefox** | Gecko MV3 | `background.scripts` (`background.js`) | `options_ui` (`open_in_tab: true`) | Firefox 121.0+ | `cadence-firefox-addon.zip` | `about:debugging#/runtime/this-firefox` |

Cross-browser compatibility guarantees:
- **Zero leaked browser-specific globals**: Every script (`background.js`, `content.js`, `popup.js`, `options.js`) routes WebExtension APIs (`storage.local`, `alarms`, `action`, `tabs`, `runtime`) through the shared `ext` shim.
- **Dual messaging model**: `background.js` returns a `Promise` directly on Firefox and uses `sendResponse` + `return true` on Edge and Chrome.
- **Valid MV3 manifests per target**: Firefox includes `browser_specific_settings.gecko` (`id: cadence-discovery@local.addon`, `strict_min_version: "121.0"`); Edge and Chrome omit Gecko-only fields and use `service_worker`.

## Key Functionality

### 1. Safety Presets & Action Modes
- Three baseline presets (**Conservative**, **Balanced**, **Faster Discovery**) plus automatic **Custom** detection whenever you tweak a parameter.
- Action modes: **Like & Follow**, **Like Only**, and **Follow Only**.
- **Dry-Run Mode** (enabled by default) highlights target buttons with a dashed cobalt outline instead of clicking them.
- Live 4-column summary strip showing **Estimated Pace** (actions/hr), **Daily Ceiling**, **Micro-Break Cadence**, and **Estimated Risk Tier** (`Low`, `Moderate`, `High`).

### 2. Human-Like Interaction Behavior
- **Curved Bézier Cursor Movement**: Generates eased cubic Bézier trajectories between targets with configurable arc intensity (`10%–100%`).
- **Overshoot & Micro-Correction**: Optionally passes slightly past the target button before settling smoothly onto the click point.
- **Randomized Click Offset**: Lands within the interior bounds of target buttons instead of hitting dead-center every time.
- **Visible Virtual Cursor Overlay**: Optional cobalt pointer indicator and click ripple on `instagram.com`.
- **Hover & Reading Dwell**: Configurable pre-click hover pause (`ms`) and post reading dwell (`s`).
- **Idle Pointer Drift**: Subtle wandering cursor movements during wait intervals.
- **Variable Scroll Rhythm & Scroll-Back**: Breaks scrolling into uneven bursts with an optional chance to scroll back slightly as if re-reading.
- **Natural Skip (View Only)**: Configurable probability of viewing a post and moving on without liking or following.

### 3. Auto-Scroll Through Feed
- Smoothly scrolls the Instagram feed to discover and load new posts automatically.
- Configurable **Scroll Step Distance** (`px` min–max), **Pause Between Scrolls** (`s` min–max), and **Max Empty Scrolls Before Pause**.
- Optional **Loop Back to Top** when reaching the end of the feed.

### 4. Hashtag-Specific Search, Like & Follow
- **Hashtag Discovery Mode**: Automatically navigates through `/explore/tags/<tag>/` pages, opens posts in `[role="dialog"]`, applies filters and dwell timings, likes/follows, closes the modal, and rotates to the next tag after reaching **Max Posts / Tag** (or after hitting the empty-scroll limit).
- **Caption-Only Matching**: Optionally stay on your current feed and engage only posts whose caption or tag links match one of your target hashtags.
- **Tag Normalization**: Automatically strips leading `#`, spaces, punctuation, and uppercasing (e.g. `##Film_Photo!` → `film_photo`).
- **Rotation Persistence**: Tracks `activeHashtagIndex` and `postsOnCurrentHashtag` in the background script across page navigations via `SET_HASHTAG_STATE`.

### 5. Delays, Cooldowns, Safety Caps & Circuit Breaker
- Randomized inter-profile delays with **Bell-Weighted (Gaussian/Irwin-Hall)** or **Uniform** jitter.
- **Like → Follow Offset** delay applied only after a Like executes in `Like & Follow` mode.
- **Automatic Micro-Breaks** after a configurable number of actions.
- Hourly and daily hard caps for both Likes and Follows, reset automatically by UTC hour/day keys.
- **Active Hours Window** restricting activity to your chosen local time range.
- **Action-Block Circuit Breaker** detecting warning modals (`"Try Again Later"`, `"Action Blocked"`, `"We restrict certain activity"`, etc.) and halting automation for a cooldown period.
- **Emergency Stop**: Pressing `Esc` on the page stops automation immediately.

### 6. Filters & Skip List
- Skip **private accounts**, **verified accounts**, and **already-liked posts**.
- Editable **Excluded Handles** list (`skipHandles`) synced to the extension popup and options page.
- Optional custom CSS selector overrides for Like and Follow buttons in the extension's Options page.

### 7. Offline Simulator & Diagnostic Self-Test
- Runs entirely offline in your browser with state saved in `localStorage` (`cadence_offline_session_v1`).
- **Offline Account Panel**: Set a local `@handle` label, paste target handles, or import `.json` / `.txt` / `.csv` queues and Instagram `following.json` exports (auto-skips accounts you already follow).
- **Hashtag Search & Filter Bar**: Search or click `#tag` filters to narrow visible posts and log skipped non-matching accounts during simulation.
- **Live Self-Test (`Run Self-Test`)**: Exercises and reports PASS/FAIL metrics for:
  1. **Auto-Scroll**: Verifies smooth scroll overflow delta (`Δpx`) and return to top.
  2. **Cursor Path**: Checks Bézier waypoint count, overshoot, and landing accuracy (`px` error).
  3. **Like Action**: Runs a dry-run highlight and click ripple on the target post.
  4. **Follow & Timings**: Verifies Like → Follow offset and validates 200 `sampleDelay` draws stay strictly inside `[minDelaySec, maxDelaySec]`.
  5. **Hashtag Filter**: Verifies normalization and counts matched vs. skipped posts.
- **Playback Controls**: `1× Real-Time` vs `6× Fast Preview`, **Simulate Action Block**, manual **Scroll Step / Scroll to Top**, **Reset Run**, and **Export Log JSON**.

### 8. Cross-Browser MV3 Packaging & Local SQLite Download Counter
- Single **Download .zip** dropdown in the top bar builds tailored archives containing `manifest.json`, `background.js`, `content.js`, `popup.html/css/js`, `options.html/css/js`, `README.md`, and generated `16/48/128px` PNG icons:
  - **Microsoft Edge**: `cadence-edge-extension.zip` (Chromium MV3 service worker)
  - **Google Chrome**: `cadence-chrome-extension.zip` (Chromium MV3 service worker)
  - **Mozilla Firefox**: `cadence-firefox-addon.zip` (Gecko MV3 `background.scripts`, `options_ui`, `browser_specific_settings.gecko` min v121.0)
- All extension scripts use a cross-browser `ext` shim (`globalThis.browser ?? globalThis.chrome`) with zero leaked `chrome.*` calls.
- Download counts per browser are persisted locally in an embedded SQLite database (`sql.js` WebAssembly stored in IndexedDB).

## Installing the Downloaded Extension

### Microsoft Edge / Google Chrome
1. Unzip `cadence-edge-extension.zip` or `cadence-chrome-extension.zip` to a permanent folder.
2. Open `edge://extensions` or `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Pin **Cadence**, open `https://www.instagram.com`, and start with **Dry-run mode** enabled.

### Mozilla Firefox
1. Unzip `cadence-firefox-addon.zip`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `manifest.json` inside the extracted folder.
4. Pin **Cadence**, open `https://www.instagram.com`, and keep **Dry-run mode** enabled for your first run.
> Note: Temporary add-ons remain loaded until Firefox restarts. Permanent installation on Firefox Release requires signing as an `.xpi` via addons.mozilla.org (AMO).

## Recent Fixes & Updates
- Replaced the **Extension Code** tab with this **README** tab covering all features and latest updates.
- Added full hashtag-specific discovery (`/explore/tags/<tag>/` rotation, caption-only filter, per-tag limits, normalization) across configurator, generated extension, and offline Simulator.
- Added the **Run Self-Test** diagnostic runner inside the Simulator.
- Fixed regex escaping in the generated `content.js` (`extractHandle` and `getCurrentExploreTag`).
- Fixed `isVerified` selector so it no longer false-matches Like/Comment SVGs containing `<title>`.
- Fixed duplicate React log key IDs in the Simulator by generating IDs outside the `setLogs` updater callback.
- Fixed an extra Like → Follow offset pause that previously fired even in **Follow Only** mode.
- Synced manual Like/Follow button clicks in the Simulator with the displayed daily counters.
- Exposed every single configuration option—presets, delays, jitter, Like → Follow offset, micro-breaks, hourly/daily caps, active hours, circuit breaker, human-like cursor/dwell/scroll, auto-scroll, hashtag discovery, skip filters, excluded handles, custom CSS selectors, plus JSON export/import—directly inside the installed extension's **Options** page across Edge, Chrome, and Firefox.

## Important note on browser automation
Automated liking and following can violate Instagram's Terms of Service and may still trigger temporary action blocks regardless of delay settings. Script-dispatched pointer and mouse events always report `event.isTrusted === false` in the browser. Use Dry-Run mode first, keep daily caps conservative, and pause immediately if prompted by Instagram.

## Transparency & Account Safety Notice
- Cadence never asks for or stores Instagram passwords or session cookies. The web app cannot log into or automate live `instagram.com` directly; real browsing requires sideloading the downloaded extension in your own browser.
- Automated liking and following may violate Instagram's Terms of Service and can result in temporary action blocks or account restrictions, even with conservative delays.
- Browser-dispatched `PointerEvent` and `MouseEvent` objects always have `event.isTrusted === false`. Curved cursor movement, dwell times, and jitter mimic natural pacing but cannot guarantee exemption from rate limits or platform detection.
