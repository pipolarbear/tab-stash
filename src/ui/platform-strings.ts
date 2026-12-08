// Platform-specific UI copy.  Kept separate from the platform adapters so the
// adapters stay free of i18n and the strings remain easy to review.

import {platform} from "../platform/index.js";
import {$t} from "../util/index.js";

/** Label for the "show the stash" tab item.  When a side UI exists, clarify
 * that this option opens a tab; otherwise use the plain label. */
export function showStashedTabsMenuLabel(): string {
  return platform.capabilities.sideUi
    ? $t("showStashedTabsInTabMenu")
    : $t("showStashedTabsMenu");
}

/** Label for the "show the stash in the side UI" item, using this platform's
 * own terminology (sidebar vs side panel). */
export function showSideUiMenuLabel(): string {
  return platform.capabilities.sideUi === "sidebar"
    ? $t("showStashedTabsInSidebarMenu")
    : $t("showStashedTabsInSidePanelMenu");
}

/** Options-page label for the side-UI "show" option. */
export function showInSideUiLabel(): string {
  return platform.capabilities.sideUi === "sidebar"
    ? $t("showInSidebar")
    : $t("showInSidePanel");
}

/** Options-page label for the side-UI "open stash in" option. */
export function showStashInSideUiLabel(): string {
  return platform.capabilities.sideUi === "sidebar"
    ? $t("showStashInSidebar")
    : $t("showStashInSidePanel");
}

/** Setup-page label for the side-UI option. */
export function setupShowSideUiLabel(): string {
  return platform.capabilities.sideUi === "sidebar"
    ? $t("setupShowSidebar")
    : $t("setupShowSidePanel");
}

/** Label for the "when stashing from menu" setting; Firefox has a page action
 * (address bar), Chrome only has the toolbar button. */
export function whenStashingFromMenuLabel(): string {
  return platform.capabilities.pageAction
    ? $t("whenStashingFromMenu")
    : $t("whenStashingFromMenuChrome");
}

/** Setup-page copy for the "open stash in" section. */
export function setupAddressBarContextStashLabel(): string {
  return platform.capabilities.pageAction
    ? $t("setupAddressBarContextStash")
    : $t("setupToolbarContextStash");
}
