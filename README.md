# Tab Stash

[![ci](https://github.com/pipolarbear/tab-stash/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/pipolarbear/tab-stash/actions?query=branch%3Amaster+)
[![codecov](https://codecov.io/gh/pipolarbear/tab-stash/branch/master/graph/badge.svg)](https://codecov.io/gh/pipolarbear/tab-stash)

This is the cross-browser, Chrome-first fork of
[Josh Berry's Tab Stash](https://github.com/josh-berry/tab-stash), maintained at
[pipolarbear/tab-stash](https://github.com/pipolarbear/tab-stash). Chrome-based
browsers are the primary distribution target, with Firefox built from the same
source tree.

Can't keep all your tabs straight? Need to clear your plate, but want to come
back to your tabs later?

Tab Stash is a no-fuss way to save and organize batches of tabs as bookmarks.
Sweep your browser clean with one click of the Tab Stash icon (if configured).
Your open tabs will be stashed away in your bookmarks, conveniently organized
into groups. When it's time to pick up where you left off, open Tab Stash and
restore just the tabs or groups you want.

<img src="docs/screenshot.png" alt="Screenshot" width="100%"/>

## Browser support

This branch is cross-browser, with **Chrome-based browsers** (Chrome, Edge,
Brave; Manifest V3) as the primary target and **Firefox** (Manifest V2) as a
secondary target built from the same source tree. See
[`CROSS_BROWSER.md`](CROSS_BROWSER.md) for the capability matrix, UI/UX
differences, and test matrix.

## Want to give it a try?

- **Chrome / Edge / Brave:** install from the [Chrome Web Store][cws], or build
  this fork (`dist/chrome`).
- **Firefox:** build this fork from source (`dist/firefox`).

[cws]: https://chromewebstore.google.com/detail/tab-stash/fakddjldnffiehnchicepjfkeaoipecm

## Build and Packaging Instructions

You'll need Node.js and `npm` (the latest "Current" or "LTS" release), plus
[ImageMagick](https://imagemagick.org/) (`convert` on your PATH) to rasterize
toolbar icons. A UNIX-like system (macOS or Linux) is recommended.

1. Install dependencies: `npm install`.

2. **To build a debug/development version:** Run `npm run build:dev` (both
   targets), or `npm run build:chrome:dev` / `npm run build:firefox:dev` for
   one target.

3. **To build a release version:** Run `npm run build` (both targets).

4. You'll get the following artifacts:
   - `dist/chrome`: The unpacked Chrome extension (Manifest V3)

   - `dist/firefox`: The unpacked Firefox extension (Manifest V2)

   - `npm run package:chrome` / `npm run package:firefox`: Zipped release
     packages in `releases/`, named with the version (e.g.
     `tab-stash-chrome-<version>.zip`)

The extension version is defined once, in `package.json`. The source manifests
(`assets/manifest.json` and `assets/manifest.chrome.json`) are version-less
templates; the build injects the `package.json` version into each built
`manifest.json`. Bump it with `npm version x.y.z --no-git-tag-version`, then
`npm run check:built-manifests` after a build to verify both artifacts.

Other useful commands:

- `npm test` — unit tests (Node + mock browser)
- `npm run typecheck` — TypeScript type-check
- `npm run check:i18n` / `npm run check:manifests` — locale/manifest validation
- `npm run check:built-manifests` — verify built manifests match
  `package.json` (run after a build)
- `npm run test:smoke:chrome` — real-Chromium smoke test (needs a display;
  use `xvfb-run -a` on headless CI)
- `npm run lint:firefox` — `web-ext lint` on `dist/firefox`
- `npm run test:smoke:firefox` — real-Firefox smoke test (WebDriver BiDi)

If you use [`just`](https://github.com/casey/just), the same tasks are available
as `just dev`, `just dist`, `just check`, `just smoke`, and `just package`.

## Want to help out?

If you're interested in contributing to Tab Stash, be sure to read [the
contributing guidelines][contrib] to get oriented and learn how to submit your
changes for inclusion in future releases.

[contrib]: docs/contributing.md

## Want to re-distribute Tab Stash?

You're more than welcome to do so according to the terms of the
[license](LICENSE), and I'm happy to work with you to make sure Tab Stash users
have a great experience on your platform. I do have a couple requests, though:

- Please _only_ ship release packages that are built using `npm run build` (and
  `npm run package:chrome` / `package:firefox`) per the instructions above.
  Debug builds may cause performance problems or include other changes that make
  for a poor user experience.

- If you find it necessary to apply patches to Tab Stash, please work with me
  _ahead of time_ to get your proposed changes merged into a release. I
  unfortunately cannot provide support to users running patched builds. (If
  your patch introduces a bug, it's going to cause a lot of headache for the
  user only for me to have to tell them to install the official version.)
