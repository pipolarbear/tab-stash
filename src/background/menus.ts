import type {Menus} from "webextension-polyfill";

import type {MenuGroup} from "../platform/types.js";

export type MenuLabels = {
  showTab: string;
  showSideUi: string;
  stashAll: string;
  stashPinned: string;
  stashOne: string;
  stashOneNewGroup: string;
  copyAll: string;
  copyOne: string;
  options: string;
};

type ContextMenusApi = Pick<Menus.Static, "removeAll" | "create">;

export interface MenuSetupOptions {
  contextMenus: ContextMenusApi;
  groups: MenuGroup[];
  labels: MenuLabels;
  hasSideUi: boolean;
  allowedContexts: string[];
}

/** Create the extension's context menus.
 *
 * Chrome MV3 service workers restart while their context-menu items persist,
 * so we clear the existing menus first; otherwise recreating the same IDs
 * raises "duplicate id" errors on every worker start.  Firefox's MV2
 * background loads once, so the clear is effectively a no-op there, but it is
 * harmless. */
export async function setupMenus(options: MenuSetupOptions): Promise<void> {
  const {contextMenus, groups, labels, hasSideUi, allowedContexts} = options;

  try {
    await contextMenus.removeAll();
  } catch (e) {
    console.warn("Unable to clear context menus:", e);
  }

  const sideItems = hasSideUi ? [["show_side_ui", labels.showSideUi]] : [];

  const definitions: [string, string[][]][] = [
    [
      "1:",
      [
        ["show_tab", labels.showTab],
        ...sideItems,
        ["", ""],
        ["stash_all", labels.stashAll],
        ["stash_pinned", labels.stashPinned],
        ["stash_one", labels.stashOne],
        ["stash_one_newgroup", labels.stashOneNewGroup],
        ["", ""],
        ["copy_all", labels.copyAll],
        ["copy_one", labels.copyOne],
        ["", ""],
        ["options", labels.options],
      ],
    ],
    [
      "2:",
      [
        ["show_tab", labels.showTab],
        ...sideItems,
        ["", ""],
        ["stash_all", labels.stashAll],
        ["stash_pinned", labels.stashPinned],
        ["copy_all", labels.copyAll],
      ],
    ],
    [
      "3:",
      [
        ["show_tab", labels.showTab],
        ...sideItems,
        ["", ""],
        ["stash_one", labels.stashOne],
        ["stash_one_newgroup", labels.stashOneNewGroup],
        ["copy_one", labels.copyOne],
      ],
    ],
  ];

  for (const [idPrefix, def] of definitions) {
    createMenu(contextMenus, groups, allowedContexts, idPrefix, def);
  }
}

function createMenu(
  contextMenus: ContextMenusApi,
  groups: MenuGroup[],
  allowedContexts: string[],
  idPrefix: string,
  def: string[][],
): void {
  const group = groups.find(g => g.idPrefix === idPrefix);
  if (!group) return; // this platform doesn't expose this menu group

  const contexts = group.contexts.filter(x => allowedContexts.includes(x));
  if (contexts.length === 0) return;

  let sepCount = 0;
  for (const [id, title] of def) {
    if (id) {
      contextMenus.create({contexts, title, id: idPrefix + id});
    } else {
      // MV3 requires every context-menu item (including separators) to have an
      // explicit id.
      contextMenus.create({
        contexts,
        type: "separator",
        enabled: false,
        id: `${idPrefix}sep${sepCount++}`,
      });
    }
  }
}
