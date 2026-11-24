import {itemRefs, type ItemRef, type ModelResult} from "../model/commands.js";
import type {Model, NewFolder, NewTab, StashItem} from "../model/index.js";
import {isModelItem} from "../model/index.js";
import type {Tab, TabGroupExtent} from "../model/tabs.js";
import type {ModelCommandHandler} from "./model-service.js";

const EMPTY: ModelResult = {restored: [], moved: [], closed: []};

/** Build the background-side handler for the "model" command service.
 *
 * This is the only place that resolves serialized ItemRefs back to live model
 * items and runs the corresponding mutation against the authoritative model. */
export function makeModelHandler(model: Model): ModelCommandHandler {
  return async (cmd, _progress) => {
    switch (cmd.op) {
      case "restore":
        return await restore(model, cmd.items, {
          windowId: cmd.windowId,
          groupTitle: cmd.groupTitle,
          background: cmd.background,
        });

      case "restore-delete":
        return await restore(model, cmd.items, {
          windowId: cmd.windowId,
          groupTitle: cmd.groupTitle,
          background: cmd.background,
          deleteAfter:
            cmd.delete === "tree"
              ? {type: "tree", folderId: cmd.folderId ?? ""}
              : {type: "items"},
        });

      case "stash":
        return await stash(
          model,
          cmd.items,
          cmd.toFolder,
          cmd.toIndex,
          cmd.allowDuplicates,
        );

      case "stash-all":
        await stashAll(model, cmd.windowId, cmd.toFolder, cmd.copy);
        return EMPTY;

      case "move":
        return await move(
          model,
          cmd.items,
          cmd.toWindow,
          cmd.toGroup,
          cmd.toIndex,
        );

      case "hide-close":
        return await hideClose(model, cmd.tabs);

      case "delete":
        await model.deleteItems(
          resolveItems(model, cmd.items).filter(isModelItem),
        );
        return EMPTY;

      case "delete-tree":
        await deleteTree(model, cmd.folder);
        return EMPTY;

      case "rename": {
        const node = model.bookmarks.node(cmd.id);
        if (node && node.type !== "separator") {
          await model.bookmarks.rename(node, cmd.title);
        }
        return EMPTY;
      }

      case "gc":
        await model.gc();
        return EMPTY;

      default:
        throw new Error(`Unsupported model command: ${(cmd as any).op}`);
    }
  };
}

async function restore(
  model: Model,
  refs: ItemRef[],
  options: {
    windowId?: number;
    groupTitle?: string;
    background?: boolean;
    deleteAfter?: {type: "items"} | {type: "tree"; folderId: string};
  },
): Promise<ModelResult> {
  const items = resolveItems(model, refs);

  // Restore into the window the UI is looking at.  The background's target
  // window is whichever window is currently focused, which may differ.
  const prevWindow = model.tabs.initialWindow.value;
  if (options.windowId !== undefined) {
    model.tabs.initialWindow.value = model.tabs.window(options.windowId);
  }

  try {
    const restored = await model.restoreTabs(items, {
      groupTitle: options.groupTitle,
      background: options.background,
      deleteAfter: options.deleteAfter,
    });
    return {restored: itemRefs(restored), moved: [], closed: []};
  } finally {
    model.tabs.initialWindow.value = prevWindow;
  }
}

async function stash(
  model: Model,
  refs: ItemRef[],
  toFolderId: string,
  toIndex?: number,
  allowDuplicates?: boolean,
): Promise<ModelResult> {
  const toFolder = model.bookmarks.folder(toFolderId);
  if (!toFolder) return EMPTY;

  const moved = await model.putItemsInFolder({
    items: resolveItems(model, refs),
    toFolder,
    toIndex,
    allowDuplicates,
  });
  return {restored: [], moved: itemRefs(moved), closed: []};
}

async function stashAll(
  model: Model,
  windowId?: number,
  toFolderId?: string,
  copy?: boolean,
): Promise<void> {
  const win =
    windowId !== undefined
      ? model.tabs.window(windowId)
      : model.tabs.targetWindow.value;
  if (!win) return;

  const parent =
    toFolderId !== undefined ? model.bookmarks.folder(toFolderId) : undefined;
  await model.stashAllTabsInWindow(win, {copy, parent});
}

async function move(
  model: Model,
  refs: ItemRef[],
  toWindowId?: number,
  toGroupId?: number,
  toIndex?: number,
): Promise<ModelResult> {
  const items = resolveItems(model, refs);
  let moved: (TabGroupExtent | Tab)[];

  if (toGroupId !== undefined) {
    const group = findGroupExtent(model, toGroupId);
    if (!group) return EMPTY;
    moved = await model.putItemsInWindow({
      items,
      toParent: group,
      toIndex: toIndex ?? group.children.length,
    });
  } else if (toWindowId !== undefined) {
    const win = model.tabs.window(toWindowId);
    if (!win) return EMPTY;
    moved = await model.putItemsInWindow({
      items,
      toParent: win,
      toIndex: toIndex ?? win.children.length,
    });
  } else {
    return EMPTY;
  }

  return {restored: [], moved: itemRefs(moved), closed: []};
}

async function hideClose(model: Model, tabIds: number[]): Promise<ModelResult> {
  const tabs = tabIds
    .map(id => model.tabs.tab(id))
    .filter((t): t is Tab => t !== undefined);
  await model.hideOrCloseStashedTabs(tabs);
  return {restored: [], moved: [], closed: tabIds};
}

async function deleteTree(model: Model, folderId: string): Promise<void> {
  const folder = model.bookmarks.folder(folderId);
  if (folder) await model.deleteBookmarkTree(folder);
}

function resolveItems(model: Model, refs: ItemRef[]): StashItem[] {
  return refs.flatMap(ref => {
    const item = resolveItem(model, ref);
    return item ? [item] : [];
  });
}

function resolveItem(model: Model, ref: ItemRef): StashItem | undefined {
  switch (ref.kind) {
    case "tab":
      return model.tabs.tab(ref.id);
    case "tab-group":
      return findGroupExtent(model, ref.id);
    case "bookmark":
      return model.bookmarks.bookmark(ref.id);
    case "folder":
      return model.bookmarks.folder(ref.id);
    case "url":
      return {url: ref.url, title: ref.title};
    case "new-folder":
      return newFolder(ref);
  }
}

function newItem(ref: ItemRef): NewTab | NewFolder | undefined {
  if (ref.kind === "url") return {url: ref.url, title: ref.title};
  if (ref.kind === "new-folder") return newFolder(ref);
  return undefined;
}

function newFolder(ref: ItemRef & {kind: "new-folder"}): NewFolder {
  return {
    title: ref.title,
    children: ref.children
      .map(newItem)
      .filter((c): c is NewTab | NewFolder => c !== undefined),
  };
}

function findGroupExtent(model: Model, id: number): TabGroupExtent | undefined {
  for (const win of model.tabs.allWindows()) {
    for (const child of win.children) {
      if ("group" in child && child.group.id === id) return child;
    }
  }
  return undefined;
}
