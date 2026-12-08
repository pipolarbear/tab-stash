import {expect} from "chai";

import {
  CLOSE_SIDE_PANEL_MSG,
  createChromePlatform,
  createFirefoxPlatform,
  createPlatform,
} from "./index.js";

describe("platform", () => {
  describe("createPlatform", () => {
    it("selects the Firefox adapter", () => {
      expect(createPlatform("firefox").id).to.equal("firefox");
    });

    it("selects the Chrome adapter", () => {
      expect(createPlatform("chrome").id).to.equal("chrome");
    });
  });

  describe("firefox adapter", () => {
    function firefoxApi(overrides: any = {}) {
      return {
        sidebarAction: {
          open: async () => {},
          toggle: async () => {},
          close: async () => {},
          isOpen: async () => false,
        },
        browserAction: {
          setPopup: async () => {},
          openPopup: async () => {},
          setTitle: async () => {},
          onClicked: {addListener: () => {}},
        },
        pageAction: {onClicked: {addListener: () => {}}},
        tabs: {hide: async () => []},
        contextualIdentities: {query: async () => []},
        browserSettings: {},
        tabGroups: {},
        ...overrides,
      };
    }

    it("reports capabilities", () => {
      const p = createFirefoxPlatform(firefoxApi());
      expect(p.capabilities.sideUi).to.equal("sidebar");
      expect(p.capabilities.pageAction).to.equal(true);
      expect(p.capabilities.tabHiding).to.equal(true);
      expect(p.capabilities.containers).to.equal(true);
      expect(p.capabilities.browserSettings).to.equal(true);
      expect(p.capabilities.tabGroups).to.equal(true);
      expect(p.capabilities.sidePanelClose).to.equal(false);
    });

    it("reports absent Firefox-only features", () => {
      const p = createFirefoxPlatform(
        firefoxApi({
          sidebarAction: undefined,
          pageAction: undefined,
          tabs: {},
          contextualIdentities: undefined,
          browserSettings: undefined,
          tabGroups: undefined,
        }),
      );
      expect(p.capabilities.sideUi).to.equal(null);
      expect(p.capabilities.pageAction).to.equal(false);
      expect(p.capabilities.tabHiding).to.equal(false);
      expect(p.capabilities.containers).to.equal(false);
      expect(p.capabilities.browserSettings).to.equal(false);
      expect(p.capabilities.tabGroups).to.equal(false);
    });

    it("uses sidebarAction for side UI", async () => {
      const calls: string[] = [];
      const p = createFirefoxPlatform(
        firefoxApi({
          sidebarAction: {
            open: async () => calls.push("open"),
            toggle: async () => calls.push("toggle"),
            close: async () => calls.push("close"),
            isOpen: async () => {
              calls.push("isOpen");
              return true;
            },
          },
        }),
      );
      await p.sideUi.open();
      await p.sideUi.toggle();
      await p.sideUi.close!();
      expect(await p.sideUi.isOpen!(1)).to.equal(true);
      expect(calls).to.deep.equal(["open", "toggle", "close", "isOpen"]);
    });

    it("provides Firefox menu contexts", () => {
      const p = createFirefoxPlatform(firefoxApi());
      expect(p.menus.groups).to.deep.equal([
        {idPrefix: "1:", contexts: ["tab", "page", "tools_menu"]},
        {idPrefix: "2:", contexts: ["browser_action"]},
        {idPrefix: "3:", contexts: ["page_action"]},
      ]);
    });
  });

  describe("chrome adapter", () => {
    function chromeApi(overrides: any = {}) {
      return {
        action: {
          setPopup: async () => {},
          openPopup: async () => {},
          setTitle: async () => {},
          onClicked: {addListener: () => {}},
        },
        sidePanel: {open: async () => {}},
        browser: {
          tabs: {},
          contextualIdentities: undefined,
          browserSettings: undefined,
          tabGroups: {},
          windows: {getLastFocused: async () => ({id: 7})},
          runtime: {sendMessage: async () => {}},
        },
        ...overrides,
      };
    }

    it("reports capabilities", () => {
      const p = createChromePlatform(chromeApi());
      expect(p.capabilities.sideUi).to.equal("sidepanel");
      expect(p.capabilities.pageAction).to.equal(false);
      expect(p.capabilities.tabHiding).to.equal(false);
      expect(p.capabilities.containers).to.equal(false);
      expect(p.capabilities.browserSettings).to.equal(false);
      expect(p.capabilities.tabGroups).to.equal(true);
      expect(p.capabilities.sidePanelClose).to.equal(false);
    });

    it("reports sidePanelClose when close() is available", () => {
      const p = createChromePlatform(
        chromeApi({sidePanel: {open: async () => {}, close: async () => {}}}),
      );
      expect(p.capabilities.sidePanelClose).to.equal(true);
    });

    it("opens the side panel in the given window", async () => {
      const opened: any[] = [];
      const p = createChromePlatform(
        chromeApi({sidePanel: {open: async (o: any) => opened.push(o)}}),
      );
      await p.sideUi.open(3);
      expect(opened).to.deep.equal([{windowId: 3}]);
    });

    it("resolves the focused window when none is given", async () => {
      const opened: any[] = [];
      const p = createChromePlatform(
        chromeApi({
          sidePanel: {open: async (o: any) => opened.push(o)},
          browser: {
            tabs: {},
            tabGroups: {},
            windows: {getLastFocused: async () => ({id: 11})},
            runtime: {sendMessage: async () => {}},
          },
        }),
      );
      await p.sideUi.open();
      expect(opened).to.deep.equal([{windowId: 11}]);
    });

    it("calls sidePanel.open synchronously when a window id is given", async () => {
      let called = false;
      const p = createChromePlatform(
        chromeApi({
          sidePanel: {
            open: (_o: any) => {
              called = true;
              return Promise.resolve();
            },
          },
          browser: {
            tabs: {},
            tabGroups: {},
            windows: {getLastFocused: async () => ({id: 9})},
            runtime: {sendMessage: async () => {}},
          },
        }),
      );

      const promise = p.sideUi.open(7);
      // Must be called before the first await; otherwise Chrome can lose the
      // user gesture.
      expect(called).to.equal(true);
      await promise;
      expect(called).to.equal(true);
    });

    it("toggles by opening then messaging the panel to close itself", async () => {
      const opened: any[] = [];
      const sent: any[] = [];
      const p = createChromePlatform(
        chromeApi({
          sidePanel: {open: async (o: any) => opened.push(o)},
          browser: {
            tabs: {},
            tabGroups: {},
            windows: {getLastFocused: async () => ({id: 9})},
            runtime: {sendMessage: async (m: any) => sent.push(m)},
          },
        }),
      );
      await p.sideUi.toggle(5);
      expect(opened).to.deep.equal([{windowId: 5}]);
      expect(sent).to.deep.equal([{type: CLOSE_SIDE_PANEL_MSG}]);
    });

    it("sends the self-close message before the panel finishes opening", async () => {
      let resolveOpen!: () => void;
      const openPromise = new Promise<void>(res => {
        resolveOpen = res;
      });
      const opened: any[] = [];
      const sent: any[] = [];
      const p = createChromePlatform(
        chromeApi({
          sidePanel: {
            open: (o: any) => {
              opened.push(o);
              return openPromise;
            },
          },
          browser: {
            tabs: {},
            tabGroups: {},
            windows: {getLastFocused: async () => ({id: 9})},
            runtime: {sendMessage: async (m: any) => sent.push(m)},
          },
        }),
      );

      const togglePromise = p.sideUi.toggle(5);
      await new Promise(r => setTimeout(r, 0));

      expect(opened).to.deep.equal([{windowId: 5}]);
      expect(sent).to.deep.equal([{type: CLOSE_SIDE_PANEL_MSG}]);

      resolveOpen();
      await togglePromise;
    });

    it("provides Chrome menu contexts", () => {
      const p = createChromePlatform(chromeApi());
      expect(p.menus.groups).to.deep.equal([
        {idPrefix: "1:", contexts: ["page"]},
        {idPrefix: "2:", contexts: ["action"]},
      ]);
    });
  });
});
