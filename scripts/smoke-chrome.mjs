// Chrome (MV3) smoke test for Tab Stash.
//
// Loads dist/chrome into Chromium and verifies:
//   1. the extension's service worker starts and the background model loads;
//   2. the stash list and side-panel views render;
//   3. a restore triggered from a UI page completes after that page is closed
//      (the popup-lifetime regression that the background mutation service
//      exists to prevent);
//   4. a fresh UI page still connects to the background afterwards.
//
// Usage:
//   npm run build:chrome
//   npm run test:smoke:chrome            # needs a display
//   xvfb-run -a npm run test:smoke:chrome  # headless CI

import {existsSync} from "node:fs";
import {mkdirSync, rmSync} from "node:fs";
import {createServer} from "node:http";
import {resolve} from "node:path";

import {chromium} from "playwright";

const ROOT = resolve(import.meta.dirname, "..");
const EXT = resolve(ROOT, "dist/chrome");
const PROFILE = resolve(ROOT, "tmp/playwright-chrome-profile");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function waitFor(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`timed out waiting for ${label}`);
}

if (!existsSync(resolve(EXT, "manifest.json"))) {
  console.error(`No Chrome build at ${EXT}. Run: npm run build:chrome`);
  process.exit(1);
}

// A tiny local origin so restored tabs don't depend on the internet.
const server = createServer((req, res) => {
  res.writeHead(200, {"content-type": "text/html"});
  res.end(
    `<!doctype html><title>smoke ${req.url}</title><h1>smoke ${req.url}</h1>`,
  );
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const {port} = server.address();
const origin = `http://127.0.0.1:${port}`;

rmSync(PROFILE, {recursive: true, force: true});
mkdirSync(PROFILE, {recursive: true});

const context = await chromium.launchPersistentContext(PROFILE, {
  headless: false,
  // Playwright adds --disable-extensions by default, which conflicts with
  // --load-extension.
  ignoreDefaultArgs: ["--disable-extensions"],
  args: [
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    "--no-first-run",
    "--no-default-browser-check",
    // Force X11: this environment advertises Wayland, which Chromium's Vulkan
    // path doesn't cope with (the browser otherwise hangs on launch).
    "--ozone-platform=x11",
    "--disable-gpu",
  ],
});

let passed = false;
try {
  // 1. The extension service worker starts.
  let worker = context.serviceWorkers()[0];
  if (!worker) {
    worker = await context.waitForEvent("serviceworker", {timeout: 15000});
  }
  const extId = new URL(worker.url()).host;
  assert(extId, "could not determine extension id from service worker URL");
  console.log(`extension id: ${extId}`);

  await waitFor(
    () => worker.evaluate(() => !!globalThis.model),
    20000,
    "background model",
  );
  console.log("background model ready");

  // 2. Stash list (tab view) renders.
  const list = await context.newPage();
  await list.goto(`chrome-extension://${extId}/stash-list.html?view=tab`);
  await list.waitForSelector("main.stash-list", {timeout: 15000});
  console.log("stash list rendered");

  // 3. Side panel page renders in its side-panel view.
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
  await panel.waitForSelector("main.stash-list", {timeout: 15000});
  await panel.waitForFunction(
    () => document.documentElement.dataset.view === "sidepanel",
    null,
    {timeout: 15000},
  );
  console.log("side panel view rendered");

  // 4. Restore from a UI page, then close that page mid-restore.
  const urls = Array.from({length: 6}, (_, i) => `${origin}/tab-${i}`);
  const expected = new Set(urls.map(u => new URL(u).pathname));

  const initiator = await context.newPage();
  await initiator.goto(
    `chrome-extension://${extId}/stash-list.html?view=popup`,
  );
  await initiator.waitForFunction(() => !!globalThis.the?.model, null, {
    timeout: 15000,
  });

  const restored = () =>
    context.pages().filter(p => {
      try {
        return expected.has(new URL(p.url()).pathname);
      } catch {
        return false;
      }
    });

  await initiator.evaluate(urls => {
    const the = globalThis.the;
    // Fire-and-forget: this is a UI context dispatching to the background.
    void the.model.restoreTabs(
      urls.map(url => ({url})),
      {},
    );
  }, urls);

  // Wait until the restore is actually underway, then kill the initiator.
  await waitFor(() => restored().length > 0, 20000, "first restored tab");
  await initiator.close();
  console.log("closed the initiating page mid-restore");

  await waitFor(
    () => restored().length >= urls.length,
    30000,
    `all ${urls.length} restored tabs`,
  );
  console.log(
    `restore completed after the initiator closed (${urls.length} tabs)`,
  );

  // 5. A fresh UI page still connects to the background.
  const check = await context.newPage();
  await check.goto(`chrome-extension://${extId}/stash-list.html?view=tab`);
  await check.waitForSelector("main.stash-list", {timeout: 15000});
  console.log("fresh UI page still connects to the background");

  passed = true;
  console.log("SMOKE PASS");
} catch (e) {
  console.error("SMOKE FAIL:", e);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  server.close();
  rmSync(PROFILE, {recursive: true, force: true});
}

if (!passed) {
  process.exitCode = 1;
}
