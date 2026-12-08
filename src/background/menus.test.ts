import {expect} from "chai";

import {setupMenus, type MenuLabels} from "./menus.js";

const labels: MenuLabels = {
  showTab: "Show tab",
  showSideUi: "Show side",
  stashAll: "Stash all",
  stashPinned: "Stash pinned",
  stashOne: "Stash one",
  stashOneNewGroup: "Stash one new group",
  copyAll: "Copy all",
  copyOne: "Copy one",
  options: "Options",
};

const groups = [
  {idPrefix: "1:", contexts: ["page"]},
  {idPrefix: "2:", contexts: ["action"]},
] as any;

describe("background/menus", () => {
  it("clears existing menus before creating new ones", async () => {
    const calls: string[] = [];
    const contextMenus = {
      removeAll: async () => {
        calls.push("removeAll");
      },
      create: (props: any) => {
        calls.push(`create:${props.id}`);
        return props.id;
      },
    } as any;

    await setupMenus({
      contextMenus,
      groups,
      labels,
      hasSideUi: true,
      allowedContexts: ["page", "action"],
    });

    expect(calls[0]).to.equal("removeAll");
    expect(calls).to.include("create:1:show_tab");
    expect(calls).to.include("create:1:show_side_ui");
    expect(calls).to.include("create:2:stash_all");
    expect(calls).not.to.include("create:3:show_tab");
  });

  it("still creates menus if clearing fails", async () => {
    const calls: string[] = [];
    const contextMenus = {
      removeAll: async () => {
        throw new Error("clear failed");
      },
      create: (props: any) => {
        calls.push(`create:${props.id}`);
        return props.id;
      },
    } as any;

    await setupMenus({
      contextMenus,
      groups,
      labels,
      hasSideUi: false,
      allowedContexts: ["page", "action"],
    });

    expect(calls).to.include("create:1:show_tab");
    expect(calls).not.to.include("create:1:show_side_ui");
  });
});
