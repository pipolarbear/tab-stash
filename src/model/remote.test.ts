import {expect} from "chai";

import type {ModelCommand} from "./commands.js";
import {setupModelTestEnv} from "./index.testlib.js";

describe("model remote dispatch", () => {
  it("delegates restore to the command client", async () => {
    const env = await setupModelTestEnv();
    const commands: ModelCommand[] = [];
    (env.model as any).remote = {
      command: async (cmd: ModelCommand) => {
        commands.push(cmd);
        return {restored: [], moved: [], closed: []};
      },
    };

    const win = env.model.tabs.targetWindow.value!;
    const res = await env.model.restoreTabs(
      [{url: "https://example.com", title: "Example"}],
      {groupTitle: "G", background: true},
    );

    expect(commands).to.deep.equal([
      {
        op: "restore",
        items: [{kind: "url", url: "https://example.com", title: "Example"}],
        windowId: win.id,
        groupTitle: "G",
        background: true,
      },
    ]);
    expect(res).to.deep.equal([]);
  });

  it("sends restore-delete with the folder id", async () => {
    const env = await setupModelTestEnv();
    const commands: ModelCommand[] = [];
    (env.model as any).remote = {
      command: async (cmd: ModelCommand) => {
        commands.push(cmd);
        return {restored: [], moved: [], closed: []};
      },
    };

    await env.model.restoreTabs([{url: "https://example.com"}], {
      deleteAfter: {type: "tree", folderId: "f1"},
    });

    expect(commands[0]).to.deep.include({
      op: "restore-delete",
      delete: "tree",
      folderId: "f1",
    });
  });

  it("delegates stash to the command client", async () => {
    const env = await setupModelTestEnv();
    const commands: ModelCommand[] = [];
    (env.model as any).remote = {
      command: async (cmd: ModelCommand) => {
        commands.push(cmd);
        return {restored: [], moved: [], closed: []};
      },
    };

    const folder = env.model.bookmarks.stash_root.value!;
    await env.model.putItemsInFolder({
      items: [{url: "https://example.com", title: "Example"}],
      toFolder: folder,
      toIndex: 2,
    });

    expect(commands[0]).to.deep.include({
      op: "stash",
      items: [{kind: "url", url: "https://example.com", title: "Example"}],
      toFolder: folder.id,
      toIndex: 2,
    });
  });

  it("delegates hide/close to the command client", async () => {
    const env = await setupModelTestEnv();
    const commands: ModelCommand[] = [];
    (env.model as any).remote = {
      command: async (cmd: ModelCommand) => {
        commands.push(cmd);
        return {restored: [], moved: [], closed: []};
      },
    };

    const tab = env.model.tabs.allTabs()[0];
    await env.model.hideOrCloseStashedTabs([tab]);

    expect(commands[0]).to.deep.equal({op: "hide-close", tabs: [tab.id]});
  });

  it("delegates rename to the command client", async () => {
    const env = await setupModelTestEnv();
    const commands: ModelCommand[] = [];
    (env.model as any).remote = {
      command: async (cmd: ModelCommand) => {
        commands.push(cmd);
        return {restored: [], moved: [], closed: []};
      },
    };

    const folder = env.model.bookmarks.stash_root.value!;
    await env.model.renameBookmark(folder, "New Name");

    expect(commands[0]).to.deep.equal({
      op: "rename",
      id: folder.id,
      title: "New Name",
    });
  });
});
