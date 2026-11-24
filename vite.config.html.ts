import base from "./vite.config.base.ts";

base.build!.rollupOptions!.input = {
  "deleted-items": "src/deleted-items.html",
  restore: "src/restore.html",
  setup: "src/setup.html",
  "stash-list": "src/stash-list.html",
  options: "src/options.html",
  "whats-new": "src/whats-new.html",
  // The side panel is a Chrome-only surface.
  ...(process.env.BROWSER === "chrome"
    ? {sidepanel: "src/sidepanel.html"}
    : {}),
};

export default base;
