// Cross-browser build script for Tab Stash.
//
// Produces unpacked extension directories:
//   dist/firefox  (Manifest V2)
//   dist/chrome   (Manifest V3)
//
// Usage: node scripts/build.mjs [firefox|chrome|all] [development|production]

import {execFileSync} from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {join, resolve} from "node:path";

import less from "less";

import {assertPackageVersion} from "./version.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const rel = p => join(ROOT, p);

const TARGET = process.argv[2] ?? "all";
const MODE = process.argv[3] === "development" ? "development" : "production";
const targets = TARGET === "all" ? ["firefox", "chrome"] : [TARGET];

const DARK_FILL = "#fbfbfe";
const LIGHT_FILL = "#222426";

for (const target of targets) {
  await buildTarget(target);
}

function recolor(svg, fill) {
  // The raw SVGs all carry an inline `style="fill:#808080"` placeholder.
  return svg.replace(/style="[^"]*"/g, `style="fill:${fill}"`);
}

function vite(config, env) {
  execFileSync(
    "node",
    [
      join(ROOT, "node_modules/vite/bin/vite.js"),
      "build",
      "-c",
      rel(config),
      "-m",
      MODE,
    ],
    {stdio: "inherit", env},
  );
}

function runConvert(svgPath, size, outPath) {
  execFileSync(
    "convert",
    [
      "-background",
      "none",
      "-density",
      "300",
      svgPath,
      "-resize",
      `${size}x${size}`,
      outPath,
    ],
    {stdio: "inherit"},
  );
}

async function buildTarget(target) {
  const dist = join(ROOT, "dist", target);
  const env = {
    ...process.env,
    NODE_ENV: MODE,
    BROWSER: target,
    DIST_DIR: dist,
  };

  // 1. Clean.
  rmSync(dist, {recursive: true, force: true});
  mkdirSync(dist, {recursive: true});

  // 2 & 3. Vite builds (HTML pages + background worker/script).
  vite("vite.config.html.ts", env);
  vite("vite.config.lib.ts", env);

  // 4. Static assets: locales + the target manifest.  The source manifests
  //    omit `version`; package.json is the single source of truth, so inject it
  //    into the built manifest.
  cpSync(rel("assets/_locales"), join(dist, "_locales"), {recursive: true});
  const version = assertPackageVersion(ROOT);
  const manifest = JSON.parse(
    readFileSync(
      rel(
        target === "firefox"
          ? "assets/manifest.json"
          : "assets/manifest.chrome.json",
      ),
      "utf8",
    ),
  );
  writeFileSync(
    join(dist, "manifest.json"),
    JSON.stringify({...manifest, version}, null, 2) + "\n",
  );

  // 5. Icons.
  buildIcons(dist);

  // 6. Styles.
  const {css} = await less.render(
    readFileSync(rel("styles/index.less"), "utf8"),
    {paths: [rel("styles")], math: "strict", filename: "index.less"},
  );
  writeFileSync(join(dist, "tab-stash.css"), css);

  console.log(`Built ${target} (${MODE}) -> ${dist}`);
}

function buildIcons(dist) {
  const ICONS_DIR = rel("icons");
  const iconsDist = join(dist, "icons");
  mkdirSync(join(iconsDist, "light"), {recursive: true});
  mkdirSync(join(iconsDist, "dark"), {recursive: true});

  for (const name of readdirSync(ICONS_DIR)) {
    if (!name.endsWith(".svg")) continue;
    const raw = readFileSync(join(ICONS_DIR, name), "utf8");

    // Generic theme-adaptive icon (injects prefers-color-scheme CSS).
    const generic = execFileSync(
      "node",
      [rel("process-icon.js"), join(ICONS_DIR, name)],
      {encoding: "utf8"},
    );
    writeFileSync(join(iconsDist, name), generic);

    // Explicit light/dark theme icons (fixed fills).
    writeFileSync(join(iconsDist, "light", name), recolor(raw, LIGHT_FILL));
    writeFileSync(join(iconsDist, "dark", name), recolor(raw, DARK_FILL));
  }

  // PNGs: top-level (extension/action icon) + Firefox light/dark theme icons.
  // Rendered from the fixed-fill recolors, since ImageMagick can't reliably
  // apply the prefers-color-scheme media queries emitted by process-icon.js.
  const lightLogo = join(iconsDist, "light", "logo.svg");
  const darkLogo = join(iconsDist, "dark", "logo.svg");

  for (const size of [16, 32, 48, 64, 96, 128]) {
    runConvert(lightLogo, size, join(iconsDist, `logo-${size}.png`));
  }
  for (const size of [16, 32, 64]) {
    runConvert(lightLogo, size, join(iconsDist, "light", `logo-${size}.png`));
    runConvert(darkLogo, size, join(iconsDist, "dark", `logo-${size}.png`));
  }
}
