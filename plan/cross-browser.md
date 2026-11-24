# Cross-browser plan: Tab Stash (Firefox-first + Chrome MV3)

Status: proposed — awaiting implementation.

## 0. Summary / recommendation

Build a dedicated branch **`cross-browser`** from **`upstream/master`** (the Firefox original, commit `c7fd975`, v3.5.1). Keep **Firefox Manifest V2 as the behavioral source of truth**, add a **Chrome Manifest V3** build from the same source, and use a **narrow platform adapter + strategy objects selected by a build-time factory**, layered on top of `webextension-polyfill`. Do **not** wrap every WebExtension API.

The critical piece of work — and the one that matters most — is relocating tab/window/bookmark **mutations out of the UI and into the service worker** (Phase 5 below). Everything else (manifest, side panel, i18n, `cookieStoreId`, styling) is real but shallow by comparison.

## 1. Baseline

- **`upstream/master`** = Firefox MV2 original: `browser_action`, `page_action`, `sidebar_action`, `browserSettings`, `contextualIdentities`, `sessions`, `tabHide`.
- **`origin/master`** = the Chrome port (MV3): side panel, service worker, alarms — but it **deleted** Firefox-only features (containers, browser settings), renamed the stored `"sidebar"` option to `"sidepanel"`, and genericized browser-specific comments.
- Upstream's `patch-manifest-for-chrome.js` only patches the MV2 manifest; it is not a real Chrome MV3 solution.

**Branch setup**

```bash
git fetch upstream origin
git switch --create cross-browser upstream/master
```

Do **not** merge `origin/master`. Use `git diff upstream/master...origin/master` as the reference. Optionally tag `origin/master` as `chrome-port-reference`.

### Lessons to keep from the Chrome port

- MV3 service-worker lifecycle: synchronous listener registration, lazy `modelReady`, early KVS/nanoservice registration.
- Gesture-safe side-panel opening and focused-window tracking.
- `alarms` for background jobs.
- Persistent-storage request from extension pages.
- Nanoservice disconnect/reconnect handling.
- Chrome-compatible i18n plural keys (`_`, not `$`).
- `tabs.create` only sends `cookieStoreId` when defined.
- `scripts/build.mjs` structure and Chrome MV3 manifest specifics.

### Lessons to reject

- Deleting Firefox features instead of degrading gracefully.
- Renaming the `"sidebar"` stored option value.
- Showing non-functional tab-memory settings on Chrome.
- Replacing useful "Firefox has bug X" comments with generic "some browsers" comments.

## 2. Pattern comparison

Weights reflect the priority: Firefox fidelity/upstream mergeability 30%, Chrome coverage 20%, UI-divergence handling 20%, testability 15%, simplicity 10%, bundle/runtime 5%.

| Approach                                                                | Grade | Why                                                                                                                                                                       |
| ----------------------------------------------------------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser polyfill only                                                   |     C | Handles `chrome.*`↔`browser.*` promises, but not side panel vs sidebar, page action, menu contexts, tab hiding, containers, or UI copy. Scatters `if (sidePanel)` checks. |
| Factory only                                                            |    C+ | A selection mechanism, not an abstraction. Callers still branch everywhere.                                                                                               |
| Broad adapter (wrap all APIs)                                           |    B− | Testable but huge boilerplate; hides Firefox-specific bugs; painful upstream merges.                                                                                      |
| Strategy only                                                           |    B+ | Good for genuinely divergent behaviors, but no single capability/contract surface and no factory.                                                                         |
| Build-time conditional compilation                                      |     C | Two source variants drift; worst for upstream compatibility.                                                                                                              |
| Runtime detection only, single bundle                                   |     C | Manifests must still differ; runtime branching spreads.                                                                                                                   |
| **Hybrid: polyfill + narrow adapter + strategies + build-time factory** | **A** | Polyfill for API shape, adapter only at divergent edges, strategies for side UI/menus/actions, factory per build. Firefox code stays close to upstream.                   |

### Recommended shape

```
UI (Vue) ── platform.capabilities + platform-strings
src/index.ts ── platform (factory) ── firefox.ts | chrome.ts
All other code ── webextension-polyfill (`browser.*`) unchanged
```

Narrow interface:

```ts
type PlatformId = "firefox" | "chrome";

interface Platform {
  id: PlatformId;
  capabilities: {
    sideUi: "sidebar" | "sidepanel" | null;
    pageAction: boolean;
    tabHiding: boolean;
    containers: boolean;
    browserSettings: boolean;
    tabGroups: boolean;
    sidePanelClose: boolean;
  };
  sideUi: {
    view: "sidebar" | "sidepanel";
    open(windowId?: number): Promise<void>;
    toggle(windowId?: number): Promise<void>;
    close?(windowId?: number): Promise<void>;
    isOpen?(windowId?: number): Promise<boolean>;
  };
  action: {
    setPopup(path: string): Promise<void>;
    openPopup(): Promise<void>;
    setTitle(title: string): Promise<void>;
    onActionClicked(listener): void;
    onPageActionClicked?(listener): void;
  };
  menus: {groups: MenuGroup[]};
}
```

Build-time selection: Vite defines `__BROWSER__` as `"firefox" | "chrome"`; `createPlatform(__BROWSER__)` chooses the adapter. Tests call `createPlatform("firefox")` / `createPlatform("chrome")` directly.

**Not abstracted:** tabs, bookmarks, storage, windows, tab groups, i18n, and most UI stay direct `browser.*` calls. Optional APIs remain feature-detected inside the adapters.

## 3. Explicit platform differences

### How the hybrid maps to these differences

1. **Polyfill (`webextension-polyfill`)** — normalizes `chrome.*` vs `browser.*` callbacks/promises (base, not repeated per-row).
2. **Capability flags** — feature-detected booleans for graceful degradation (`tabHiding`, `containers`, `browserSettings`, `pageAction`, …).
3. **Narrow adapter** (`src/platform/firefox.ts` / `chrome.ts`) — the `Platform` contract covering only divergent surfaces: side UI, action/page action, menu contexts.
4. **Strategy objects** — concrete divergent behaviors, e.g. `FirefoxSidebar` (`sidebarAction.open/toggle/close/isOpen`) vs `ChromeSidePanel` (`sidePanel.open` + message self-close / `close()`).
5. **Build-time factory** — `createPlatform(__BROWSER__)`; each flavor ships only its own behavior.
6. **UI strings layer** (`src/ui/platform-strings.ts`) — per-platform copy ("sidebar" vs "side panel") via literal i18n keys.

### Difference matrix

| Area                 | Firefox (reference)                                                         | Chrome (MV3)                                                                                                   | Hybrid layer                                           | User-visible difference                                                             |
| -------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Side UI              | Native sidebar via `sidebar_action`; `open/close/toggle/isOpen`             | Side panel via `side_panel`; `open()` needs gesture + `windowId`; no toggle/isOpen; `close()` only Chrome 141+ | Adapter `sideUi` + strategy                            | Chrome toggle is best-effort open-then-close; panel is per-window, can't be queried |
| Toolbar              | `browser_action` + `page_action` (address bar)                              | Single `action`; no page action                                                                                | Adapter `action` + capability `pageAction`             | Chrome loses per-tab address-bar button; toolbar/context menu/keyboard remain       |
| Context menus        | Tab strip, page, tools menu, toolbar, page action                           | Page + action only                                                                                             | Adapter `menus`                                        | Chrome can't add items to the tab strip                                             |
| Containers           | `contextualIdentities`; colored bars; `cookieStoreId`                       | None                                                                                                           | Capability `containers`; model no-ops                  | No container indicators/identity on Chrome                                          |
| Tab hiding           | `tabs.hide` + `sessions` markers + autodiscard                              | None; stashing closes tabs                                                                                     | Capability `tabHiding`; model falls back to `remove()` | Chrome stashed tabs close; tab-memory options must be honest                        |
| New-tab detection    | `browserSettings.newTabPageOverride/homepageOverride`                       | No API; built-in URL list only                                                                                 | Capability `browserSettings`; model no-ops             | Custom Chrome new-tab/home pages may not be recognized                              |
| Options page         | Embedded, `browser_style`                                                   | Full tab, `open_in_tab`                                                                                        | Manifest/build only                                    | Same content, different browser chrome                                              |
| Shortcuts            | `Ctrl+Alt+T/S/W`                                                            | `Alt+Shift+T/S`                                                                                                | Manifest/build only                                    | Different keys; no page-action shortcut                                             |
| Background lifecycle | MV2 persistent page, `setTimeout`                                           | MV3 service worker, `alarms`, sync listeners                                                                   | `src/index.ts` lifecycle + capability                  | Chrome worker can sleep; first-click caches may be empty                            |
| i18n                 | Permissive message names                                                    | Only `[A-Za-z0-9_@]`; plurals use `_`                                                                          | Shared locales + UI strings layer                      | None (labels differ only for side UI wording)                                       |
| Permissions          | `sessions`, `tabHide`, `browserSettings`, `contextualIdentities`, `cookies` | `sidePanel`, `alarms`, `tabGroups`                                                                             | Separate manifests                                     | Chrome requests fewer capabilities, loses corresponding features                    |
| Artifacts            | `dist/firefox`, AMO zip                                                     | `dist/chrome`, Chrome zip                                                                                      | Build script                                           | Developer-facing path change only                                                   |

### Chrome UX changes vs the current Chrome port

1. **Stored option value** changes internally from `"sidepanel"` to `"sidebar"` (upstream semantic name); a migration preserves existing Chrome settings. Label stays "side panel".
2. **Tab-memory settings become honest.** Chrome shows a single "Close stashed tabs" choice + a note that Chrome cannot hide tabs, instead of non-functional hide/unload controls.
3. **Side-panel toggle** keeps open-then-self-close fallback; uses `sidePanel.close({windowId})` when available (Chrome 141+).
4. **Popup** uses `action.openPopup()`; a fallback is added if supporting Chrome < 127.
5. **Chrome output moves to `dist/chrome`**; `dist/firefox` is the Firefox artifact.
6. **Firefox-only features are restored** in the Firefox build (containers, browser settings, tab hiding).
7. **No page action on Chrome** is a platform limitation, not a design choice.

## 4. Branch and migration sequence

Each phase keeps the Firefox build passing before moving on.

1. **Build/manifests** — dual targets; Firefox remains loadable.
2. **Platform layer** — adapter/factory added; Firefox behavior unchanged.
3. **Restore Firefox-first models/UI** — containers, browser settings, hidden tabs, container colors.
4. **Chrome MV3 runtime** — sync listeners, early service registration, side panel/action/menus, alarms, storage.
5. **Mutation relocation** — Phase D → A below (move mutations into the service worker).
6. **Settings/UX migration** — `"sidepanel"` → `"sidebar"`, tab-memory note, platform strings.
7. **Tests/CI/docs** — dual build matrix, e2e/manual smoke, `CROSS_BROWSER.md`.

## 5. Mutation relocation (Phase D → A)

The popup-lifetime problem and its fix. **This is Josh Berry's #1 requirement** and the hardest part.

### Why

A Chrome action popup is destroyed when the active tab changes. Any multi-step mutation started _inside the popup_ is torn down mid-flight. Tab Stash's UI currently builds its own `Model` and calls `browser.*` mutations directly (`src/globals-ui.ts` builds `Tabs.Model.from_browser()` / `Bookmarks.Model.from_browser()`; `stash-list/*.vue` call `the.model.restoreTabs(...)`, `deleteBookmark(...)`, `putItemsInFolder(...)`).

The current code partially masks this by ordering work so destructive tab changes happen last (`active: false` in `putItemsInWindow`, deferred activation in `restoreTabs`, bookmarks-then-`remove` in `putItemsInFolder`). Firefox is unaffected because its popup stays open. The fix is to stop running mutations in the UI at all.

### Architecture

```
UI (popup / panel / tab)
  └─ read model (event-driven, unchanged)
  └─ ModelCommandClient ──request/notify──▶ background "model" NanoService
                                              └─ authoritative Model (owns all mutations)
```

- **Moves:** every browser-mutating method (`restoreTabs`, `putItemsInFolder`, `putItemsInWindow`, `stashAllTabsInWindow`, `hideOrCloseStashedTabs`, `deleteBookmarkTree`, `deleteItems`, `undelete`, `rename`, `createStashFolder`, `move`, `gc`).
- **Stays in UI:** rendering, search/filter, selection, `model.attempt()` error reporting, read-only accessors.
- **Sync:** the UI model converges via existing `tabs.*`/`bookmarks.*` events; only UI-local selection is reconciled from command results.

### Command protocol (`src/model/commands.ts`)

```ts
type ItemRef =
  | {kind: "tab"; id: number}
  | {kind: "bookmark"; id: string}
  | {kind: "folder"; id: string}
  | {kind: "url"; url: string; title?: string};

type ModelCommand =
  | {
      op: "restore";
      items: ItemRef[];
      windowId?: number;
      groupTitle?: string;
      background?: boolean;
    }
  | {
      op: "restore-delete";
      items: ItemRef[];
      windowId?: number;
      groupTitle?: string;
      background?: boolean;
      delete: "items" | "tree";
    }
  | {
      op: "stash";
      items: ItemRef[];
      toFolder: string;
      toIndex?: number;
      allowDuplicates?: boolean;
      copy?: boolean;
    }
  | {op: "stash-all"; windowId: number; toFolder?: string; copy?: boolean}
  | {
      op: "move";
      items: ItemRef[];
      toFolder: string;
      toIndex?: number;
      allowDuplicates?: boolean;
      copy?: boolean;
    }
  | {op: "delete"; items: ItemRef[]}
  | {op: "delete-tree"; folder: string}
  | {op: "undelete"; ids: string[]}
  | {op: "rename"; id: string; title: string}
  | {op: "new-folder"; parent?: string; title?: string}
  | {op: "gc"};

type ModelResult = {moved: ItemRef[]; closed: number[]; restored: ItemRef[]};
type ProgressMsg = {progress: {value: number; max: number; label?: string}};
```

Progress streams via `port.notify()` (single in-flight mutation per UI). Errors ride back as `RemoteNanoError`, preserving `name`/`data` so `UserError` reaches `model.attempt()` intact.

### Sub-phases

- **D1 — Channel infrastructure (no behavior change).** `commands.ts`, `remote.ts` (client), `background/model-service.ts` (service); register `listen("model", …)` in `service-model.ts`; wire the client in `globals-ui.ts`; unit tests.
- **D2 — Route restore.** `restoreTabs` dispatches when `remote` set; `beforeClosing` callback path (`restoreAndRemove`/`openRemove`) becomes atomic `restore-delete`. Selection reconciled from `ModelResult.restored`.
- **D3 — Route stash/move/delete.** `putItemsInFolder`, `putItemsInWindow`, `stashAllTabsInWindow`, `putSelectedIn*`, `deleteBookmarkTree`, `deleteItems`, `undelete` dispatch when `remote` set.
- **A — Full thin-client (later).** Remove the UI's own `Tabs`/`Bookmarks` models; sync read state from the background (snapshot + event stream).

## 6. Build tasks

| #   | Task                                                                          | Acceptance                                                               |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| B1  | Add `assets/manifest.chrome.json`; keep `assets/manifest.json` as Firefox MV2 | Both manifests validate; no cross-platform keys                          |
| B2  | Target-aware `scripts/build.mjs` (`firefox`/`chrome`, dev/prod)               | `npm run build:firefox` → `dist/firefox`; `build:chrome` → `dist/chrome` |
| B3  | Complete icon matrix incl. Firefox light/dark PNGs                            | Every manifest-referenced icon exists in the artifact                    |
| B4  | `scripts/check-manifests.mjs`                                                 | Version, shared fields, permissions, icons, `__MSG_` keys validated      |
| B5  | Vite `__BROWSER__` / `DIST_DIR` defines + conditional `sidepanel.html`        | Firefox artifact has no unused sidepanel entry; Chrome includes it       |
| B6  | `npm run package:firefox` / `package:chrome`                                  | Zips open and load as unpacked extensions                                |
| B7  | CI Firefox/Chrome matrix                                                      | Both builds and artifact uploads pass                                    |
| B8  | Replace Makefile/Unix build scripts with npm scripts; keep `process-icon.js`  | Docs and CI use one build path                                           |

## 7. Test tasks

| #   | Task                                  | Acceptance                                                                                              |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| T1  | Unit tests for both platform adapters | Factory, capabilities, side UI, menu contexts, action/page-action paths                                 |
| T2  | Manifest validation in CI             | Both manifests valid; all referenced files present                                                      |
| T3  | Firefox regression suite              | Existing mocha tests pass; containers/browser-settings/tab-hiding restored                              |
| T4  | Chrome fallback tests                 | No `sessions`/`tabs.hide`/`containers`/`browserSettings`; stashing closes tabs; `cookieStoreId` omitted |
| T5  | Settings migration tests              | `"sidepanel"` loads as `"sidebar"`; old Chrome settings preserved                                       |
| T6  | Service-worker lifecycle test         | Terminate Chrome worker; side panel/action services reconnect                                           |
| T7  | Side-panel toggle test                | Open, toggle closed, toggle open; no orphan panel                                                       |
| T8  | Manual Firefox smoke                  | Sidebar, toolbar, page action, tab context menu, containers, hidden tabs, options/setup                 |
| T9  | Manual Chrome smoke                   | Side panel, action, page/action context menus, popup/tab fallback, stash/restore, options/setup         |
| T10 | `web-ext lint` Firefox                | Clean or documented warnings                                                                            |
| T11 | `npm run check:i18n`                  | Both manifests and all platform strings valid                                                           |

Plus mutation-relocation tests:

- `src/model/commands.test.ts` — `ItemRef` (de)serialization and validation.
- `src/background/model-service.test.ts` — each op routes to the correct `Model` method; `UserError` survives as `RemoteNanoError`.
- `src/model/remote.test.ts` — client message shape; `notify`→`TaskMonitor` mapping; response→result mapping.
- `src/model/index.test.ts` (extend) — mutation methods dispatch when `remote` set, run locally when not.
- e2e (chriscz-style spec approach or manual): popup restore/stash completes after popup is closed; Firefox unchanged.

## 8. File-level change checklist

### Build, manifests, CI

1. `assets/manifest.json` — keep Firefox MV2; add `alarms`; preserve `browser_action`, `page_action`, `sidebar_action`, `browser_specific_settings`.
2. `assets/manifest.chrome.json` — new MV3: `action`, `side_panel`, service worker, `alarms`, `sidePanel`, `tabGroups`, commands, `minimum_chrome_version`.
3. `scripts/build.mjs` — target/mode args, dual outputs (`dist/firefox`, `dist/chrome`), manifest selection, conditional HTML, complete icon matrix, post-build validation.
4. `scripts/check-manifests.mjs` — new validation.
5. `vite.config.base.ts`, `vite.config.html.ts`, `vite.config.lib.ts` — `__BROWSER__`, `DIST_DIR`, conditional sidepanel input, merged defines.
6. `package.json`, `package-lock.json` — dual scripts, `web-ext`, version/description.
7. `check-i18n.js` — scan both manifests; Chrome-safe keys + platform strings.
8. `.github/workflows/ci.yml`, `.github/workflows/test-release-build.yml` — matrix.
9. `.gitignore` — dist dirs, release zips, analysis artifacts.
10. Delete `Makefile`, `install-deps.sh`, `patch-manifest-for-chrome.js`; keep `process-icon.js`; update docs.

### Platform layer

11. `src/platform/types.ts` — new.
12. `src/platform/firefox.ts` — sidebar/browser-action/page-action strategy, Firefox capabilities/menus.
13. `src/platform/chrome.ts` — side-panel/action strategy, Chrome capabilities/menus, `sidePanel.close` detection.
14. `src/platform/index.ts` — `createPlatform()` factory, `__BROWSER__` selection, dev/test fallback.
15. `src/ui/platform-strings.ts` — new literal `$t` helpers.
16. `src/env.d.ts` — declare `__BROWSER__`.
17. `src/background/menus.ts` — pure builder + MV3 separator IDs.
18. `src/util/chrome-compat.ts` — delete.

### Background/runtime

19. `src/index.ts` — rewrite to sync listener registration + `modelReady`; use platform; alarms, GC, autodiscard, hidden-tab migration.
20. `src/service-model.ts` — restore `browser_settings`/`containers`; keep early KVS registration; register `model` command service (Phase D1).
21. `src/globals-ui.ts` — restore `browser_settings`/`containers`; runtime-manifest version; platform identity; wire `ModelCommandClient` (Phase D1).
22. `src/util/persistent-storage.ts` — keep; use from pages + KVS service.
23. `src/datastore/kvs/service.ts` — guard `navigator.storage.persist`.
24. `src/datastore/kvs/client.ts`, `src/util/nanoservice/live.ts`, `src/util/nanoservice/live.test.ts` — reconnect/start/disconnect changes.

### Mutation relocation (Phase 5)

25. `src/model/commands.ts` — new protocol + `ItemRef` (de)serialization.
26. `src/model/remote.ts` — new `ModelCommandClient`.
27. `src/background/model-service.ts` — new command `NanoService`.
28. `src/model/index.ts` — add optional `remote`; dispatch mutating methods when present; atomic `restore-delete`.
29. `src/stash-list/folder.vue`, `src/stash-list/bookmark.vue`, `src/stash-list/folder-list.vue` — replace `beforeClosing` usages; call new dispatch methods.

### Model and UI

30. `src/model/index.ts` — restore `browser_settings`/`containers`, `isNewTabURL`, reload wiring.
31. `src/model/options.ts` — restore `"sidebar"` canonical; normalize legacy `"sidepanel"`; `hasSideUi()`; capability checks.
32. `src/model/browser-settings.ts` — restore.
33. `src/model/containers.ts` — restore.
34. `src/model/tabs.ts` — keep Chrome `cookieStoreId`/discarded-tab guards; guard `sessions`; restore Firefox-specific comments.
35. `src/model/bookmarks.ts`, `src/model/favicons.ts` — revert cosmetic comment-only changes; keep behavior.
36. `src/model/index.testlib.ts`, `src/model/fixtures.testlib.ts`, `src/model/index.test.ts` — restore model sources; revert cosmetic changes; add cases.
37. `src/mock/browser/containers.ts` — restore.
38. `src/mock/browser/index.ts`, `src/mock/index.ts` — restore container exports/reset.
39. `src/mock/browser/runtime.ts` — Firefox/Chrome test modes; add `src/mock/browser/platform.ts`.
40. `src/options/index.vue`, `src/setup/index.vue` — capability checks, `"sidebar"` values, platform strings, Chrome tab-memory note.
41. `src/stash-list/bookmark.vue`, `src/stash-list/tab.vue` — restore container color bindings.
42. `src/sidepanel/index.ts`, `src/sidepanel.html` — keep Chrome-only launcher.
43. `src/launch-vue.ts` — only if view defaults move to `data-view`; otherwise unchanged.
44. `src/whats-new/index.ts` — runtime-manifest version.
45. `src/components/oops-notification.vue` — optional runtime-manifest version fallback.
46. Comment-only reverts (no behavior): `src/components/dnd.ts`, `src/components/menu.vue`, `src/components/item-icon.vue`, `src/tasks/siteinfo.ts`, `src/util/index.ts`, `styles/base.less`, `styles/metrics/compact.less`, `styles/modal.less`, `styles/mods-options.less`, `styles/themes/light.less`, `src/mock/browser/bookmarks.ts`, `src/mock/browser/tabs-and-windows.ts`.

### Locales, tests, docs

47. `assets/_locales/en/messages.json`, `assets/_locales/ru/messages.json` — add side panel/sidebar, toolbar/address-bar, and Chrome tab-memory strings.
48. New tests: `src/platform/*.test.ts`, `src/background/menus.test.ts`, `src/model/options.test.ts`, `src/model/browser-settings.test.ts`, `src/model/containers.test.ts`, mutation-relocation tests (section 7); extend `src/model/tabs.test.ts`.
49. `CROSS_BROWSER.md` — new: capability matrix, UI/UX deviations, storage migration, test matrix, upstream-merge guidance.
50. `README.md`, `docs/contributing.md` — dual build/load instructions; link `CROSS_BROWSER.md`.
51. `docs/index.md`, `docs/support.md`, `docs/tips.md`, `PRIVACY.md`, `docs/privacy.md` — review/update browser-specific claims and links.

## 9. Decisions made

- **Firefox:** Manifest V2 (preserves page action, browser action, sidebar, containers, tab hiding).
- **Chrome tab-memory UX:** close-only option + note ("Chrome cannot hide tabs").
- **Build layout:** `dist/firefox` + `dist/chrome`.
- **Branch:** `cross-browser` from `upstream/master`.

## 10. Open decisions

- **Chrome minimum version.** Recommended **127+** (guarantees `action.openPopup`, no popup fallback; side-panel open is 116; keep message self-close for toggle). Alternatives: 116+ (add popup fallback, ~50–70 LOC), 141+ (native `sidePanel.close`/events, adds worker-state tracking for toggle, drops 116–140).
- **Store IDs / homepage URLs** (Chrome Web Store listing exists; Firefox AMO ID for a fork).

## 11. Risks

- Rewriting `src/index.ts` for MV3 can regress Firefox — keep Firefox buildable at each commit, run upstream tests.
- Chrome service-worker suspension loses gesture/cached settings — document first-click side-panel limits, test worker termination.
- `webextension-polyfill` does not know `action`/`sidePanel` — all casts stay inside `src/platform/chrome.ts`.
- Chrome side-panel toggle relies on panel self-close (`window.close()`) on older Chrome — test thoroughly.
- Restoring Firefox models on Chrome must be no-op-safe — test without `contextualIdentities`/`browserSettings`.
- Mutation relocation: selection reconciliation is the subtle part; progress streaming assumes one in-flight mutation per UI; service-worker suspension mid-command is deferred to a later slice.
- Upstream merges will conflict in `src/index.ts` and manifests — isolate platform code, keep model/UI changes minimal.
