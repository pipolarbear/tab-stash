import browser from "webextension-polyfill";

import type {Platform} from "./types.js";

/** Create the Firefox (Manifest V2) platform adapter.
 *
 * The optional `api` parameter is for tests; it defaults to the real
 * `webextension-polyfill` `browser` object. */
export function createFirefoxPlatform(api: any = browser): Platform {
  const sidebarAction = api.sidebarAction;
  const browserAction = api.browserAction;
  const pageAction = api.pageAction;

  return {
    id: "firefox",

    capabilities: {
      sideUi: sidebarAction ? "sidebar" : null,
      pageAction: !!pageAction,
      tabHiding: typeof api.tabs?.hide === "function",
      containers: typeof api.contextualIdentities?.query === "function",
      browserSettings: !!api.browserSettings,
      tabGroups: !!api.tabGroups,
      sidePanelClose: false,
    },

    sideUi: {
      view: "sidebar",
      async open() {
        await sidebarAction.open();
      },
      async toggle() {
        await sidebarAction.toggle();
      },
      async close() {
        await sidebarAction.close();
      },
      async isOpen(windowId?: number) {
        return sidebarAction.isOpen(windowId === undefined ? {} : {windowId});
      },
    },

    action: {
      async setPopup(popup: string) {
        await browserAction.setPopup({popup});
      },
      async openPopup() {
        await browserAction.openPopup();
      },
      async setTitle(title: string) {
        await browserAction.setTitle({title});
      },
      onActionClicked(listener) {
        browserAction.onClicked.addListener(listener);
      },
      onPageActionClicked(listener) {
        pageAction.onClicked.addListener(listener);
      },
    },

    menus: {
      groups: [
        {idPrefix: "1:", contexts: ["tab", "page", "tools_menu"]},
        {idPrefix: "2:", contexts: ["browser_action"]},
        {idPrefix: "3:", contexts: ["page_action"]},
      ],
    },
  };
}
