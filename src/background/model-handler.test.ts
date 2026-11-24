import {expect} from "chai";

import {makeModelHandler} from "./model-handler.js";

describe("background/model-handler", () => {
  it("runs gc", async () => {
    let gcCalls = 0;
    const model = {
      gc: async () => {
        ++gcCalls;
      },
    } as any;

    const handler = makeModelHandler(model);
    const res = await handler({op: "gc"}, () => {});
    expect(gcCalls).to.equal(1);
    expect(res).to.deep.equal({restored: [], moved: [], closed: []});
  });

  it("restores external URLs", async () => {
    let received: any;
    const model = {
      tabs: {
        initialWindow: {value: undefined},
        window: () => undefined,
        allWindows: () => [],
      },
      restoreTabs: async (items: any, opts: any) => {
        received = {items, opts};
        return [{type: "tab", id: 5}];
      },
    } as any;

    const handler = makeModelHandler(model);
    const res = await handler(
      {
        op: "restore",
        items: [{kind: "url", url: "https://x", title: "X"}],
        windowId: 2,
      },
      () => {},
    );

    expect(received.items).to.deep.equal([{url: "https://x", title: "X"}]);
    expect(received.opts.groupTitle).to.be.undefined;
    expect(received.opts.background).to.be.undefined;
    expect(res.restored).to.deep.equal([{kind: "tab", id: 5}]);
  });

  it("supports restore-and-delete", async () => {
    let received: any;
    const model = {
      tabs: {
        initialWindow: {value: undefined},
        window: () => undefined,
        allWindows: () => [],
      },
      restoreTabs: async (_items: any, opts: any) => {
        received = opts;
        return [];
      },
    } as any;

    const handler = makeModelHandler(model);
    await handler(
      {
        op: "restore-delete",
        items: [{kind: "url", url: "https://x"}],
        delete: "tree",
        folderId: "f1",
      },
      () => {},
    );

    expect(received.deleteAfter).to.deep.equal({type: "tree", folderId: "f1"});
  });

  it("stashes items into a folder", async () => {
    const folder = {type: "folder", id: "f1", children: []};
    let received: any;
    const model = {
      bookmarks: {
        folder: (id: string) => (id === "f1" ? folder : undefined),
      },
      putItemsInFolder: async (opts: any) => {
        received = opts;
        return [{type: "bookmark", id: "b1"}];
      },
    } as any;

    const handler = makeModelHandler(model);
    const res = await handler(
      {
        op: "stash",
        items: [{kind: "url", url: "https://x", title: "X"}],
        toFolder: "f1",
        toIndex: 2,
      },
      () => {},
    );

    expect(received.items).to.deep.equal([{url: "https://x", title: "X"}]);
    expect(received.toFolder).to.equal(folder);
    expect(received.toIndex).to.equal(2);
    expect(res.moved).to.deep.equal([{kind: "bookmark", id: "b1"}]);
  });

  it("stashes all tabs in a window", async () => {
    const win = {id: 3, children: []};
    let received: any;
    const model = {
      tabs: {window: () => win, targetWindow: {value: win}},
      bookmarks: {folder: () => undefined},
      stashAllTabsInWindow: async (w: any, opts: any) => {
        received = {w, opts};
      },
    } as any;

    const handler = makeModelHandler(model);
    await handler({op: "stash-all", windowId: 3, copy: true}, () => {});

    expect(received.w).to.equal(win);
    expect(received.opts).to.deep.equal({copy: true, parent: undefined});
  });

  it("moves items into a window", async () => {
    const win = {id: 3, children: []};
    let received: any;
    const model = {
      tabs: {window: () => win},
      putItemsInWindow: async (opts: any) => {
        received = opts;
        return [{type: "tab", id: 9}];
      },
    } as any;

    const handler = makeModelHandler(model);
    const res = await handler(
      {
        op: "move",
        items: [{kind: "url", url: "https://x"}],
        toWindow: 3,
      },
      () => {},
    );

    expect(received.toParent).to.equal(win);
    expect(received.toIndex).to.equal(0);
    expect(res.moved).to.deep.equal([{kind: "tab", id: 9}]);
  });

  it("hides or closes tabs", async () => {
    const tabs = [
      {type: "tab", id: 1},
      {type: "tab", id: 2},
    ];
    let received: any;
    const model = {
      tabs: {tab: (id: number) => tabs.find(t => t.id === id)},
      hideOrCloseStashedTabs: async (t: any) => {
        received = t;
      },
    } as any;

    const handler = makeModelHandler(model);
    const res = await handler({op: "hide-close", tabs: [1, 2]}, () => {});

    expect(received).to.deep.equal(tabs);
    expect(res.closed).to.deep.equal([1, 2]);
  });

  it("deletes items", async () => {
    const folder = {type: "folder", id: "f1", children: []};
    let received: any;
    const model = {
      bookmarks: {folder: () => folder},
      deleteItems: async (items: any) => {
        received = items;
      },
    } as any;

    const handler = makeModelHandler(model);
    await handler(
      {op: "delete", items: [{kind: "folder", id: "f1"}]},
      () => {},
    );

    expect(received).to.deep.equal([folder]);
  });

  it("renames bookmarks and folders", async () => {
    const node = {type: "folder", id: "f1", title: "Old", children: []};
    let received: any;
    const model = {
      bookmarks: {
        node: (id: string) => (id === "f1" ? node : undefined),
        rename: async (n: any, title: string) => {
          received = {n, title};
        },
      },
    } as any;

    const handler = makeModelHandler(model);
    await handler({op: "rename", id: "f1", title: "New"}, () => {});

    expect(received).to.deep.equal({n: node, title: "New"});
  });

  it("rejects unsupported commands", async () => {
    const handler = makeModelHandler({} as any);
    let err: any;
    try {
      await handler({op: "bogus"} as any, () => {});
    } catch (e) {
      err = e;
    }
    expect(err).to.be.instanceOf(Error);
  });
});
