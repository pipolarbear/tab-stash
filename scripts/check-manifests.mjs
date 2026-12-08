// Validates the two platform manifests for cross-browser consistency and
// correctness:
//
//   assets/manifest.json         (Firefox, Manifest V2)
//   assets/manifest.chrome.json  (Chrome, Manifest V3)
//
// This runs at source level (before build).  Icon file existence is checked
// post-build, once the icon pipeline has generated the light/dark PNGs.

import {readFileSync} from "node:fs";
import {join, resolve} from "node:path";

import {isValidExtensionVersion} from "./version.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const read = p => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

const checkBuilt = process.argv.includes("--built");
const errors = [];

const firefox = read("assets/manifest.json");
const chrome = read("assets/manifest.chrome.json");
const pkg = read("package.json");

// `package.json` is the single source of truth for the extension version.
if (!isValidExtensionVersion(pkg.version)) {
  errors.push(
    `package.json version "${pkg.version}" is not a valid extension version ` +
      "(1-4 dot-separated integers, each 0-65535, no leading zeros)",
  );
}

// The source manifests are templates; the build injects the version.
for (const [label, manifest] of [
  ["Firefox", firefox],
  ["Chrome", chrome],
]) {
  if ("version" in manifest) {
    errors.push(
      `${label} source manifest must not declare "version" ` +
        "(set it in package.json)",
    );
  }
}

// Shared fields must match.
for (const key of ["name", "description", "default_locale"]) {
  if (JSON.stringify(firefox[key]) !== JSON.stringify(chrome[key])) {
    errors.push(`manifest.${key} differs between Firefox and Chrome`);
  }
}
if (JSON.stringify(firefox.icons) !== JSON.stringify(chrome.icons)) {
  errors.push("manifest.icons differs between Firefox and Chrome");
}

// Manifest versions.
if (firefox.manifest_version !== 2) errors.push("Firefox manifest must be MV2");
if (chrome.manifest_version !== 3) errors.push("Chrome manifest must be MV3");

// Background shape.
if (
  !Array.isArray(firefox.background?.scripts) ||
  firefox.background.scripts.length === 0
) {
  errors.push("Firefox manifest must use background.scripts");
}
if (
  chrome.background?.service_worker !== "index.js" ||
  chrome.background?.type !== "module"
) {
  errors.push(
    "Chrome manifest must use background.service_worker = index.js (type: module)",
  );
}

// Firefox-only manifest keys must not appear in the Chrome manifest.
for (const key of [
  "browser_action",
  "page_action",
  "sidebar_action",
  "browser_specific_settings",
]) {
  if (key in chrome) errors.push(`Chrome manifest must not contain "${key}"`);
}
if (typeof chrome.content_security_policy === "string") {
  errors.push(
    "Chrome manifest must not use an MV2 content_security_policy string",
  );
}

// Chrome-only manifest keys must not appear in the Firefox manifest.
for (const key of [
  "action",
  "side_panel",
  "minimum_chrome_version",
  "host_permissions",
]) {
  if (key in firefox) errors.push(`Firefox manifest must not contain "${key}"`);
}

// Firefox-only permissions must not appear in the Chrome manifest.
for (const perm of [
  "sessions",
  "tabHide",
  "browserSettings",
  "contextualIdentities",
  "cookies",
]) {
  if (chrome.permissions?.includes(perm)) {
    errors.push(`Chrome permissions must not include "${perm}"`);
  }
}

// All __MSG_*__ references must resolve to a key in the en locale.
const en = read("assets/_locales/en/messages.json");
const msgRe = /__MSG_([A-Za-z0-9_]+)__/g;
function checkLocaleRefs(manifest, label) {
  const src = JSON.stringify(manifest);
  for (const m of src.matchAll(msgRe)) {
    if (!(m[1] in en)) errors.push(`${label}: missing locale key "${m[1]}"`);
  }
}
checkLocaleRefs(firefox, "Firefox");
checkLocaleRefs(chrome, "Chrome");

// --built: verify the build injected the package version into both manifests.
if (checkBuilt) {
  for (const target of ["firefox", "chrome"]) {
    const path = `dist/${target}/manifest.json`;
    try {
      const built = read(path);
      if (built.version !== pkg.version) {
        errors.push(
          `${path} version "${built.version}" != package.json "${pkg.version}"`,
        );
      }
    } catch {
      errors.push(`${path} is missing (run npm run build first)`);
    }
  }
}

if (errors.length) {
  console.error("Manifest validation failed:");
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log(checkBuilt ? "Built manifests OK" : "Manifests OK");
