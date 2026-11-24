import type {Menus, Tabs} from "webextension-polyfill";

export type PlatformId = "firefox" | "chrome";

export type SideUiKind = "sidebar" | "sidepanel" | null;

/** Message type the Chrome side panel listens for to close itself.  Chrome's
 * sidePanel API has no background-side "close" before Chrome 141, so the panel
 * closes itself on request (see chrome.ts and sidepanel/index.ts). */
export const CLOSE_SIDE_PANEL_MSG = "tab-stash:close-side-panel";

export interface Capabilities {
  /** Which side UI this browser exposes (or null if none). */
  readonly sideUi: SideUiKind;

  /** Firefox MV2 page action (address-bar button). */
  readonly pageAction: boolean;

  /** Whether tabs can be hidden (`tabs.hide`). */
  readonly tabHiding: boolean;

  /** Firefox contextual identities (containers). */
  readonly containers: boolean;

  /** Firefox `browserSettings` (new-tab/home-page overrides). */
  readonly browserSettings: boolean;

  /** Native tab groups (`tabGroups` API). */
  readonly tabGroups: boolean;

  /** Chrome `sidePanel.close()` is available (Chrome 141+). */
  readonly sidePanelClose: boolean;
}

export interface SideUiApi {
  /** Which surface this adapter drives ("sidebar" or "sidepanel"). */
  readonly view: "sidebar" | "sidepanel";

  open(windowId?: number): Promise<void>;
  toggle(windowId?: number): Promise<void>;
  close?(windowId?: number): Promise<void>;
  isOpen?(windowId?: number): Promise<boolean>;
}

export interface ActionApi {
  setPopup(popup: string): Promise<void>;
  openPopup(): Promise<void>;
  setTitle(title: string): Promise<void>;
  onActionClicked(listener: (tab: Tabs.Tab) => void): void;
  onPageActionClicked?(listener: (tab: Tabs.Tab) => void): void;
}

/** A group of context-menu items sharing an id prefix and set of contexts. */
export interface MenuGroup {
  readonly idPrefix: string;
  readonly contexts: Menus.ContextType[];
}

export interface Platform {
  readonly id: PlatformId;
  readonly capabilities: Capabilities;
  readonly sideUi: SideUiApi;
  readonly action: ActionApi;
  readonly menus: {readonly groups: MenuGroup[]};
}
