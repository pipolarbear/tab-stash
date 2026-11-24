/// <reference path="../env.d.ts" />

import {createChromePlatform} from "./chrome.js";
import {createFirefoxPlatform} from "./firefox.js";
import type {Platform, PlatformId} from "./types.js";

export type {
  ActionApi,
  Capabilities,
  MenuGroup,
  Platform,
  PlatformId,
  SideUiApi,
  SideUiKind,
} from "./types.js";
export {CLOSE_SIDE_PANEL_MSG} from "./types.js";
export {createChromePlatform} from "./chrome.js";
export {createFirefoxPlatform} from "./firefox.js";

export function createPlatform(id: PlatformId): Platform {
  switch (id) {
    case "firefox":
      return createFirefoxPlatform();
    case "chrome":
      return createChromePlatform();
    default: {
      const never: never = id;
      throw new Error(`Unknown platform: ${never}`);
    }
  }
}

const target: PlatformId =
  typeof __BROWSER__ !== "undefined" && __BROWSER__ === "chrome"
    ? "chrome"
    : "firefox";

/** The platform adapter selected by the build (see `__BROWSER__`). */
export const platform: Platform = createPlatform(target);
