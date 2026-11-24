import browser from "webextension-polyfill";

import {CLOSE_SIDE_PANEL_MSG, type Platform} from "./types.js";

/** Create the Chrome (Manifest V3) platform adapter.
 *
 * The optional `api` parameter is for tests.  It defaults to the raw Chrome
 * MV3 APIs (`action`, `sidePanel`), which webextension-polyfill does not alias
 * onto `browser` (the polyfill predates those APIs). */
export function createChromePlatform(api: any = defaultChromeApi()): Platform {
  const action = api.action;
  const sidePanel = api.sidePanel;
  const b = api.browser ?? browser;

  async function resolveWindowId(
    windowId?: number,
  ): Promise<number | undefined> {
    if (windowId !== undefined) return windowId;
    try {
      return (await b.windows.getLastFocused({populate: false})).id;
    } catch {
      return undefined;
    }
  }

  async function open(windowId?: number): Promise<void> {
    if (!sidePanel) return;
    const w = await resolveWindowId(windowId);
    if (w === undefined) return;
    await sidePanel.open({windowId: w});
  }

  return {
    id: "chrome",

    capabilities: {
      sideUi: sidePanel ? "sidepanel" : null,
      pageAction: false,
      tabHiding: typeof b.tabs?.hide === "function",
      containers: typeof b.contextualIdentities?.query === "function",
      browserSettings: !!b.browserSettings,
      tabGroups: !!b.tabGroups,
      sidePanelClose: typeof sidePanel?.close === "function",
    },

    sideUi: {
      view: "sidepanel",
      open,

      async toggle(windowId?: number) {
        // Chrome has no toggle()/isOpen().  open() is a no-op if the panel is
        // already open, then we ask the panel to close itself; if the panel was
        // closed there is no receiver, so the freshly-opened panel stays open.
        await open(windowId);
        b.runtime.sendMessage({type: CLOSE_SIDE_PANEL_MSG}).catch(() => {});
      },

      async close(windowId?: number) {
        if (!sidePanel) return;
        if (typeof sidePanel.close === "function") {
          const w = await resolveWindowId(windowId);
          if (w !== undefined) await sidePanel.close({windowId: w});
        } else {
          b.runtime.sendMessage({type: CLOSE_SIDE_PANEL_MSG}).catch(() => {});
        }
      },
    },

    action: {
      async setPopup(popup: string) {
        await action.setPopup({popup});
      },
      async openPopup() {
        await action.openPopup();
      },
      async setTitle(title: string) {
        await action.setTitle({title});
      },
      onActionClicked(listener) {
        action.onClicked.addListener(listener);
      },
    },

    menus: {
      groups: [
        {idPrefix: "1:", contexts: ["page"]},
        {idPrefix: "2:", contexts: ["action"]},
      ],
    },
  };
}

function defaultChromeApi() {
  const chromeApi = (globalThis as any).chrome;
  return {
    action: (browser as any).action ?? chromeApi?.action,
    sidePanel: (browser as any).sidePanel ?? chromeApi?.sidePanel,
    browser,
  };
}
