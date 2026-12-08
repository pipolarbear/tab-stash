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

  function open(windowId?: number): Promise<void> {
    if (!sidePanel) return Promise.resolve();

    // Chrome requires sidePanel.open() to be called within the user gesture.
    // Call it synchronously when we already know the window; an await (even of
    // an already-resolved promise) before the call can lose the gesture.
    if (windowId !== undefined) return sidePanel.open({windowId});

    return b.windows
      .getLastFocused({populate: false})
      .catch((e: any) => {
        console.log("open_side_panel: no focused window", e);
        return undefined;
      })
      .then((w: any) =>
        w?.id === undefined ? undefined : sidePanel.open({windowId: w.id}),
      )
      .then(() => undefined);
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
        // Chrome has no toggle()/isOpen().  Call open() WITHOUT awaiting: if the
        // panel was closed, the self-close message must be sent before the
        // panel loads (so there is no receiver and the newly-opened panel stays
        // open); if it was already open, the message closes it.  Awaiting
        // open() would let the panel load first and it would always close
        // itself immediately.
        open(windowId).catch(console.log);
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
