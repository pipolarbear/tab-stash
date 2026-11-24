// Firefox smoke test for Tab Stash, driven over WebDriver BiDi.
//
// Loads dist/firefox into a real (headless) Firefox and verifies:
//   1. the temporary add-on installs and the UI renders;
//   2. a restore triggered from a UI page completes after that page is closed
//      (the same background-mutation guarantee exercised for Chrome);
//   3. a fresh UI page still connects to the background.
//
// Firefox's WebDriver BiDi blocks direct navigation to moz-extension:// URLs, so
// a tiny temporary "opener" add-on is installed whose content script asks its
// background to open the Tab Stash page.  Firefox must also be started with
// MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 so BiDi can evaluate scripts in extension
// pages.
//
// Usage:
//   npm run build:firefox
//   npm run test:smoke:firefox
//
// Requires a Firefox binary (Firefox 128+ with WebDriver BiDi) on PATH, or set
// FIREFOX_BIN.  No geckodriver needed.

import {spawn} from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {createServer} from "node:http";
import {join, resolve} from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const EXT = resolve(ROOT, "dist/firefox");
const OPENER = resolve(ROOT, "tmp/firefox-smoke-opener");
const PROFILE = resolve(ROOT, "tmp/firefox-smoke-profile");
const FIREFOX = process.env.FIREFOX_BIN ?? "firefox";

const sleep = ms => new Promise(r => setTimeout(r, ms));

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function waitFor(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${label}`);
}

if (!existsSync(join(EXT, "manifest.json"))) {
  console.error(`No Firefox build at ${EXT}. Run: npm run build:firefox`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
const extensionId = manifest.browser_specific_settings?.gecko?.id;
assert(
  extensionId,
  "Firefox manifest is missing browser_specific_settings.gecko.id",
);

// A tiny local origin so restored tabs don't depend on the internet, and so the
// opener's content script has a page to run on.
const server = createServer((_req, res) => {
  res.writeHead(200, {"content-type": "text/html"});
  res.end("<!doctype html><title>opener</title><h1>opener</h1>");
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const {port} = server.address();
const origin = `http://127.0.0.1:${port}`;

rmSync(PROFILE, {recursive: true, force: true});
rmSync(OPENER, {recursive: true, force: true});
mkdirSync(PROFILE, {recursive: true});
mkdirSync(OPENER, {recursive: true});

const firefox = spawn(
  FIREFOX,
  [
    "--headless",
    "--no-remote",
    "--profile",
    PROFILE,
    "--remote-debugging-port=0",
    "about:blank",
  ],
  {
    stdio: "ignore",
    env: {...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1"},
  },
);

let ws;
let passed = false;

try {
  // 1. Wait for Firefox's BiDi server, then connect.
  const serverFile = join(PROFILE, "WebDriverBiDiServer.json");
  await waitFor(() => existsSync(serverFile), 20000, "Firefox BiDi server");
  const {ws_host, ws_port} = JSON.parse(readFileSync(serverFile, "utf8"));

  ws = new WebSocket(`ws://${ws_host}:${ws_port}/session`);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, {once: true});
    ws.addEventListener("error", rej, {once: true});
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener("message", ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id === undefined) return; // events; we poll instead
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.type === "error") {
      p.reject(new Error(`${msg.error}: ${msg.message ?? ""}`));
    } else {
      p.resolve(msg.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, {resolve, reject});
      ws.send(JSON.stringify({id, method, params}));
    });

  await send("session.new", {capabilities: {}});

  // 2. Install Tab Stash as a temporary add-on.
  await send("webExtension.install", {
    extensionData: {type: "path", path: EXT},
  });

  // 3. Resolve the moz-extension:// origin from the profile's UUID map.
  const uuid = await waitFor(
    () => {
      try {
        const prefs = readFileSync(join(PROFILE, "prefs.js"), "utf8");
        const m = prefs.match(
          /"extensions\.webextensions\.uuids",\s*("(?:[^"\\]|\\.)*")/,
        );
        if (!m) return undefined;
        return JSON.parse(JSON.parse(m[1]))[extensionId];
      } catch {
        return undefined;
      }
    },
    20000,
    "extension UUID",
  );
  const base = `moz-extension://${uuid}`;

  // 4. Install the tiny opener add-on (Firefox BiDi can't navigate directly to
  //    moz-extension:// pages).
  writeFileSync(
    join(OPENER, "manifest.json"),
    JSON.stringify(
      {
        manifest_version: 2,
        name: "Tab Stash smoke opener",
        version: "1.0",
        permissions: ["tabs"],
        background: {scripts: ["bg.js"]},
        content_scripts: [{matches: ["http://127.0.0.1/*"], js: ["open.js"]}],
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(OPENER, "bg.js"),
    `browser.runtime.onMessage.addListener(() => {
       browser.tabs.create({url: "${base}/stash-list.html?view=tab"});
     });`,
  );
  writeFileSync(
    join(OPENER, "open.js"),
    "browser.runtime.sendMessage({open: true});",
  );
  await send("webExtension.install", {
    extensionData: {type: "path", path: OPENER},
  });

  const evalIn = async (context, expression, awaitPromise = true) => {
    const res = await send("script.evaluate", {
      expression,
      target: {context},
      awaitPromise,
      resultOwnership: "none",
    });
    if (res.type !== "success") {
      throw new Error(`evaluate failed: ${JSON.stringify(res)}`);
    }
    return res.result.value;
  };

  const contexts = async () =>
    (await send("browsingContext.getTree", {maxDepth: 1})).contexts;

  const uiContexts = async () =>
    (await contexts()).filter(c => c.url.startsWith(`${base}/stash-list.html`));

  const waitForUi = async (context, timeoutMs = 20000) => {
    await waitFor(
      async () => {
        try {
          return await evalIn(
            context,
            "!!document.querySelector('main.stash-list')",
            false,
          );
        } catch {
          return false;
        }
      },
      timeoutMs,
      "stash list UI",
    );
  };

  // Trigger the opener by loading a page from the local origin.
  const tree = await contexts();
  const initial = tree[0].context;
  await send("browsingContext.navigate", {
    context: initial,
    url: `${origin}/start`,
    wait: "complete",
  });

  // 5. The stash list UI renders in a real Firefox.
  const ui = await waitFor(
    async () => (await uiContexts())[0],
    20000,
    "Tab Stash page",
  );
  await waitForUi(ui.context);
  console.log("stash list rendered");

  // 6. Restore from the UI page, then close it mid-restore.
  const urls = Array.from({length: 6}, (_, i) => `${origin}/tab-${i}`);
  const expected = urls.map(u => new URL(u).pathname);

  await waitFor(
    async () => {
      try {
        return await evalIn(ui.context, "!!globalThis.the?.model", false);
      } catch {
        return false;
      }
    },
    20000,
    "UI model",
  );

  await evalIn(
    ui.context,
    `(() => {
      const the = globalThis.the;
      void the.model.restoreTabs(${JSON.stringify(urls)}.map(url => ({url})), {});
      return true;
    })()`,
    false,
  );

  const restored = async () =>
    (await contexts()).filter(c => {
      try {
        return expected.includes(new URL(c.url).pathname);
      } catch {
        return false;
      }
    });

  await waitFor(
    async () => (await restored()).length > 0,
    20000,
    "first restored tab",
  );
  await send("browsingContext.close", {context: ui.context});
  console.log("closed the initiating page mid-restore");

  await waitFor(
    async () => (await restored()).length >= urls.length,
    30000,
    `all ${urls.length} restored tabs`,
  );
  console.log(
    `restore completed after the initiator closed (${urls.length} tabs)`,
  );

  // 7. A fresh UI page still connects to the background.
  await send("browsingContext.navigate", {
    context: initial,
    url: `${origin}/fresh`,
    wait: "complete",
  });
  const fresh = await waitFor(
    async () => (await uiContexts()).find(c => c.context !== ui.context),
    20000,
    "fresh Tab Stash page",
  );
  await waitForUi(fresh.context);
  console.log("fresh UI page still connects to the background");

  passed = true;
  console.log("SMOKE PASS");
} catch (e) {
  console.error("SMOKE FAIL:", e);
  process.exitCode = 1;
} finally {
  try {
    ws?.close();
  } catch {}
  firefox.kill("SIGKILL");
  server.close();
  rmSync(PROFILE, {recursive: true, force: true});
  rmSync(OPENER, {recursive: true, force: true});
}

if (!passed) {
  process.exitCode = 1;
}
