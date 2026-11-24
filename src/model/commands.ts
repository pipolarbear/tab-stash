/* c8 ignore start -- protocol types and simple conversions */

import type {StashItem} from "./index.js";

/** A serializable reference to an item that can be sent between a UI context
 * and the background service worker.  The receiver looks items up by id, or
 * re-creates external items from their URL/title. */
export type ItemRef =
  | {kind: "tab"; id: number}
  | {kind: "tab-group"; id: number}
  | {kind: "bookmark"; id: string}
  | {kind: "folder"; id: string}
  | {kind: "new-folder"; title: string; children: ItemRef[]}
  | {kind: "url"; url: string; title?: string};

/** A mutation intent sent from a UI context to the background service worker.
 * The background owns the model and is the only context that mutates the
 * browser. */
export type ModelCommand =
  | {
      op: "restore";
      items: ItemRef[];
      windowId?: number;
      groupTitle?: string;
      background?: boolean;
    }
  | {
      op: "restore-delete";
      items: ItemRef[];
      windowId?: number;
      groupTitle?: string;
      background?: boolean;
      delete: "items" | "tree";
      folderId?: string;
    }
  | {
      op: "stash";
      items: ItemRef[];
      toFolder: string;
      toIndex?: number;
      allowDuplicates?: boolean;
    }
  | {op: "stash-all"; windowId?: number; toFolder?: string; copy?: boolean}
  | {
      op: "move";
      items: ItemRef[];
      toWindow?: number;
      toGroup?: number;
      toIndex?: number;
    }
  | {op: "hide-close"; tabs: number[]}
  | {op: "delete"; items: ItemRef[]}
  | {op: "delete-tree"; folder: string}
  | {op: "rename"; id: string; title: string}
  | {op: "gc"};

/** Summary of what a mutation did, so the UI can reconcile its own
 * (UI-local) selection state. */
export type ModelResult = {
  restored: ItemRef[];
  moved: ItemRef[];
  closed: number[];
};

export type Progress = {
  value: number;
  max: number;
  label?: string;
};

export type ProgressMsg = {progress: Progress};

/** The service sends either the final result or progress notifications. */
export type ModelResponse = ModelResult | ProgressMsg;

/** Convert an in-memory model item into a serializable reference. */
export function itemRef(item: StashItem): ItemRef {
  const i = item as any;
  if (i.type === "tab") return {kind: "tab", id: i.id};
  if (i.type === "folder") return {kind: "folder", id: i.id};
  if (i.type === "bookmark") return {kind: "bookmark", id: i.id};
  if (i.group) return {kind: "tab-group", id: i.group.id};
  if (i.children) {
    return {
      kind: "new-folder",
      title: i.title ?? "",
      children: (i.children as StashItem[]).map(itemRef),
    };
  }
  return {kind: "url", url: i.url, title: i.title};
}

/** Convert a list of model items into references. */
export function itemRefs(items: Iterable<StashItem>): ItemRef[] {
  return Array.from(items, itemRef);
}
