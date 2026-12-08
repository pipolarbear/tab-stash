# Cross-browser support in Tab Stash

This document records how Tab Stash supports both Firefox and Chrome-based
browsers (Chrome, Edge, Brave, …) from one source tree: what differs, how the
difference is abstracted, and how to verify changes on both.

- **Firefox is the reference implementation** (`assets/manifest.json`, Manifest V2).
- **Chrome builds from the same source** (`assets/manifest.chrome.json`, Manifest V3).
- Build artifacts: `dist/firefox` and `dist/chrome`.

## Build and artifacts

```bash
npm run build            # both targets (production)
npm run build:dev        # both targets (development)
npm run build:firefox    # -> dist/firefox
npm run build:chrome     # -> dist/chrome
npm run check:manifests  # validate both manifests
npm run check:i18n
npm run check:built-manifests  # after a build; verifies injected versions
npm test
npm run typecheck
```

Load `dist/firefox` via `about:debugging` → "Load Temporary Add-on", and
`dist/chrome` via `chrome://extensions` → Developer mode → "Load unpacked".

### Versioning

`package.json.version` is the single source of truth. Both source manifests
omit `version`; `scripts/build.mjs` injects the package version into each built
`manifest.json`. `npm run check:manifests` validates the version against the
cross-browser rules (1–4 dot-separated integers, each 0–65535, no leading
zeros) and rejects a `version` field in either source manifest, while
`npm run check:built-manifests` confirms the built manifests match
`package.json`. Release zips are named with the version (e.g.
`releases/tab-stash-firefox-3.5.1.zip`).

This is a deliberate deviation from upstream, which uses
`assets/manifest.json.version` as the release-tag source. Bump the version only
in `package.json` (e.g. `npm version 3.6.0 --no-git-tag-version`).

## Capability matrix

| Capability         | Firefox                                           | Chrome                       | Abstraction                                          |
| ------------------ | ------------------------------------------------- | ---------------------------- | ---------------------------------------------------- |
| Manifest           | V2                                                | V3                           | separate manifests, one build script                 |
| Background         | persistent background page                        | MV3 service worker           | synchronous listeners + lazy `modelReady`; `alarms`  |
| Side UI            | native sidebar (`sidebar_action`)                 | side panel (`side_panel`)    | `src/platform` `sideUi` strategy                     |
| Toolbar            | `browser_action`                                  | `action`                     | `Platform.action`                                    |
| Address-bar button | `page_action`                                     | —                            | capability `pageAction`                              |
| Context menus      | tab strip, page, tools menu, toolbar, page action | page + action                | `Platform.menus`                                     |
| Tab hiding         | `tabs.hide` + session markers + autodiscard       | — (stashing closes tabs)     | capability `tabHiding`; `Tabs.Model.hide()` fallback |
| Containers         | `contextualIdentities`, colored bars              | —                            | capability `containers`; `Containers.Model` no-ops   |
| New-tab detection  | `browserSettings` overrides                       | built-in URL list            | capability `browserSettings`                         |
| Tab groups         | `tabGroups`                                       | `tabGroups`                  | common                                               |
| Options page       | embedded (`browser_style`)                        | full tab (`open_in_tab`)     | manifest only                                        |
| Minimum version    | `strict_min_version` 150.0                        | `minimum_chrome_version` 127 | manifests                                            |
| Artifacts          | `dist/firefox`                                    | `dist/chrome`                | `scripts/build.mjs`                                  |

## UI/UX deviations

| Area                   | Firefox                                             | Chrome                                                                                         | Reason                                      |
| ---------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Side UI                | native sidebar; `open/close/toggle/isOpen`          | side panel; `open()` needs a gesture + window id; no toggle/isOpen; `close()` only Chrome 141+ | Chrome API                                  |
| Toolbar vs address bar | toolbar button + per-tab address-bar button         | toolbar button only                                                                            | Chrome MV3 merged page action into `action` |
| Context menu placement | tab strip, page, tools menu, toolbar, page action   | page + action only                                                                             | Chrome has no tab-strip context             |
| Stashing               | hides tabs, optional autodiscard                    | closes tabs                                                                                    | no `tabs.hide` in Chrome                    |
| Restore                | re-shows the hidden tab                             | opens a new tab                                                                                | no hidden tabs in Chrome                    |
| Containers             | colored indicators                                  | none                                                                                           | no `contextualIdentities`                   |
| Custom new-tab page    | detected via `browserSettings`                      | only built-in URLs detected                                                                    | no `browserSettings`                        |
| Tab memory             | hide / hide+unload / close + autodiscard            | close-only, with a note                                                                        | hiding unsupported                          |
| Shortcuts              | `Ctrl+Alt+T/S/W`                                    | `Alt+Shift+T/S`                                                                                | manifest                                    |
| Copy                   | sidebar / side panel / toolbar button / address bar | side panel / toolbar button                                                                    | platform copy                               |
| Privileged URLs        | `about:…` via restore page                          | `chrome://…` opened directly                                                                   | platform behavior                           |
| Focus loss             | keeps focus                                         | can report "no window"; falls back to clicked/last-focused window                              | Chrome window model                         |

## Settings and storage compatibility

- The canonical side-UI option value is **`"sidebar"`** (the semantic name used
  by Firefox and sync). The legacy Chrome-port value `"sidepanel"` is normalized
  to `"sidebar"` on load (see `parseShowWhat()` in `src/model/options.ts`), so
  existing Chrome-port profiles keep their settings.
- `after_stashing_tab` is shared: Firefox can hide/unload; Chrome always closes.
  The Chrome options page shows a close-only choice plus a note.
- Storage is shared across extension contexts within one browser; it is **not**
  shared between Firefox and Chrome. There is no cross-browser sync of settings.

## Mutation ownership

Mutating browser state (tabs, bookmarks, windows) is a background
responsibility. UI contexts build a read-only projection for rendering and send
mutation intents over the `model` NanoService:

```
UI (popup / panel / tab)  ── ModelCommandClient ──▶ background "model" service
                                                       └─ authoritative Model
```

This is what makes a Chrome popup safe: if the popup closes mid-operation, the
background still finishes the restore/stash/move.

Implemented through the command channel:

- restore, restore-and-delete, stash, stash-all, move (window or group),
  hide/close, delete, delete-tree, rename, gc.
- `Model.remote` is set only in UI contexts (see `src/globals-ui.ts`); the
  background model executes locally.

Still UI-local (single fast operations; follow-up work):

- `createStashFolder` (needs to return the created folder over the wire)
- `undelete` (needs `deleted_at` serialization)
- progress/TaskMonitor streaming for long commands
- the full thin-client refactor (remove the UI's duplicated read models)

## Test matrix

These are manual smoke checks for now (see "Automation path"). The scenario
list is adapted from the spec-driven Chrome port exploration in
`chriscz/fork-tab-stash#1` (E01–E28), adjusted for this fork's side panel and
background-owned mutations.

| ID      | Check                                                   | Firefox          | Chrome            | Notes                                     |
| ------- | ------------------------------------------------------- | ---------------- | ----------------- | ----------------------------------------- |
| E01     | Extension installs; stash list starts                   | ✔                | ✔                 | load unpacked; no console errors          |
| E02     | Stash all open tabs                                     | ✔ (hidden)       | ✔ (closed)        |                                           |
| E03     | Stash one tab, twice                                    | ✔                | ✔                 |                                           |
| E04     | Copying keeps tabs open                                 | ✔                | ✔                 |                                           |
| E05     | Restore a bookmark reuses its hidden tab                | ✔                | ✔ (new tab)       |                                           |
| E06     | Restore a folder                                        | ✔                | ✔                 |                                           |
| E07     | Restore and remove                                      | ✔                | ✔                 |                                           |
| E08     | Delete a bookmark, then undo                            | ✔                | ✔                 |                                           |
| E09     | Deleting a folder lists it in Deleted Items             | ✔                | ✔                 |                                           |
| E10     | Deleted items survive a background restart              | ✔                | ✔                 | Chrome: terminate the worker              |
| E11     | Rename a folder                                         | ✔                | ✔                 |                                           |
| E12     | Stashing a URL already in the folder moves it           | ✔                | ✔                 |                                           |
| E13     | Search filters the stash                                | ✔                | ✔                 |                                           |
| E14     | Removing a stashed bookmark closes its hidden tab       | ✔                | —                 | no hidden tabs on Chrome                  |
| E15     | Pinned tabs left out of "Stash all"                     | ✔                | ✔                 |                                           |
| E16     | Privileged URLs restore                                 | ✔ (restore page) | ✔ (direct)        | see deviations                            |
| E17     | Options persist                                         | ✔                | ✔                 |                                           |
| E18     | Popup view renders                                      | ✔                | ✔                 |                                           |
| E19     | Restore a folder from Deleted Items                     | ✔                | ✔                 |                                           |
| E20     | Pinned tabs included when option is on                  | ✔                | ✔                 |                                           |
| E21     | Side UI view renders                                    | ✔ sidebar        | ✔ side panel      |                                           |
| E22     | Toolbar button can't show popup while stashing          | ✔                | ✔                 |                                           |
| E23     | Showing popup doesn't open the sidebar                  | ✔                | —                 | upstream fall-through fixed               |
| E24/E25 | "Show Stashed Tabs" works after focus leaves the window | ✔                | ✔                 | falls back to clicked/last-focused window |
| E26–E28 | Empty-stash paths create no folder                      | ✔                | ✔                 |                                           |
| N1      | Restore from the popup completes after the popup closes | ✔                | ✔                 | automated by both smoke tests             |
| N2      | Side-panel keyboard toggle (`Alt+Shift+S`)              | —                | ✔                 | open/close                                |
| N3      | Side panel/action work after service-worker restart     | —                | ✔                 | terminate worker, retry                   |
| N4      | Tab-memory UI                                           | hide/unload      | close-only + note |                                           |
| N5      | Chrome copy says "side panel" / "toolbar button"        | —                | ✔                 |                                           |
| N6      | Legacy `"sidepanel"` setting loads as `"sidebar"`       | —                | ✔                 | Chrome-port upgrade                       |

### Behavior differences to watch while testing

- **Stash:** Firefox hides; Chrome closes. Assertions must check "hidden and
  marked" on Firefox and "closed" on Chrome.
- **Restore:** Firefox re-shows the original hidden tab; Chrome opens a new tab
  and activates it.
- **Privileged URLs:** Firefox routes through Tab Stash's restore page; Chrome
  opens `chrome://` URLs directly.
- **Focus:** Chrome can report `WINDOW_ID_NONE`; we fall back to the clicked
  tab's window, then the last focused window.
- **Background restarts:** Firefox reloads the add-on; Chrome terminates the
  service worker. Verify the `model` service reconnects.

## Automation path

The smoke matrix is the manual baseline. If/when we automate it, the approach
worth borrowing from `chriscz/fork-tab-stash#1` is:

- browser-neutral, plain-English specs (given/when/then) with per-browser
  adapters,
- WebDriver BiDi for Firefox, Puppeteer/Playwright over CDP for Chrome,
- screenshot goldens for the popup/sidebar/side-panel views,
- a small set of "upstream bug" specs that run as expected-failures.

### Automated smokes (implemented)

**Chrome:** `npm run build:chrome && npm run test:smoke:chrome` loads
`dist/chrome` into Playwright's Chromium and checks:

1. the extension loads and the background model is ready;
2. the stash list and side-panel views render;
3. a restore initiated from a UI page completes after that page is closed
   (the popup-lifetime regression);
4. a fresh UI page still connects to the background.

It needs a display; on headless CI use `xvfb-run -a npm run test:smoke:chrome`.
Playwright's Chromium is installed with `npx playwright install chromium`.

**Firefox:** `npm run build:firefox && npm run test:smoke:firefox` uses
WebDriver BiDi directly against a headless Firefox (no geckodriver) and checks
the same four things. Two Firefox quirks are handled by the script:

- BiDi refuses to navigate directly to `moz-extension://` URLs, so a tiny
  temporary "opener" add-on (installed only for the test) asks its background
  to open the Tab Stash page.
- Firefox is started with `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` so BiDi can
  evaluate scripts in extension pages.

Firefox 128+ is required (WebDriver BiDi). The full
`chriscz/fork-tab-stash#1` harness (spec DSL + screenshot goldens) remains the
heavier option; it would mean MPL-2.0 compliance (keep headers/notice) and a
source credit.

## Upstream merge guidance

- Prefer changes to shared model/UI code that keep Firefox behavior identical.
- Put browser-specific behavior in `src/platform/` (adapters) or behind a
  `platform.capabilities` check; avoid scattering `if (chrome)` branches.
- Manifests: keep `assets/manifest.json` (Firefox) and
  `assets/manifest.chrome.json` in sync for shared fields; run
  `npm run check:manifests`.
- Versioning: upstream bumps `assets/manifest.json.version`; keep both source
  manifests version-less and move any upstream version bump into
  `package.json.version` (the build injects it into both manifests).
- Keep locale message names within Chrome's allowed characters
  (`[A-Za-z0-9_@]`); plurals use `_one`/`_other`, not `$one`/`$other`, which
  Chrome rejects at load time. Note that `check:manifests` only validates
  `__MSG_` references and manifest structure; the key-character check lives in
  `check:i18n`.
- Expect merge conflicts primarily in `src/index.ts`, `src/model/index.ts`, and
  the two manifests.
