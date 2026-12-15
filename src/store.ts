import { create } from "zustand";
import { backend } from "./backend";
import { openInSplitPatch, startSplitPatch } from "./navigation";
import type { Command, DisplayOptions, Snapshot, Tab, UiState } from "./backend/types";

/** Which tab each new tab was opened from, so leaving it (Settings' "Back to
 *  app") returns there rather than to whichever tab happens to sit next to it. */
const openers = new Map<string, string>();

/** The id of the tab `id` was opened from with openInNewTab, if known. */
export function openerOf(id: string): string | undefined {
  return openers.get(id);
}

interface AppState {
  snap: Snapshot | null;
  /** The tabs visited in order, so back and forward can walk them. */
  history: Tab[];
  historyIndex: number;
  ready: boolean;
  error: string | null;
  load: () => Promise<void>;
  run: (command: Command) => Promise<void>;
  setUi: (patch: Partial<UiState>) => void;
  openTab: (tab: Tab) => void;
  openInNewTab: (tab: Tab) => void;
  /** Navigates the split view's right pane, leaving the active tab alone. */
  openInSplit: (tab: Tab) => void;
  /** Opens split view; with one tab, the right pane gets a copy of it. */
  startSplit: () => void;
  closeTab: (id: string) => void;
  activateTab: (index: number) => void;
  visit: (tab: Tab) => void;
  show: (entry: Tab, index: number) => void;
  goBack: () => void;
  goForward: () => void;
  setDisplay: (key: string, options: DisplayOptions) => void;
  /** Forgets a view's own options, so it falls back to the defaults again. */
  resetDisplay: (key: string) => void;
  /** Stores options every view of a kind starts from. */
  setDisplayDefault: (kind: string, options: Partial<DisplayOptions>) => void;
}

export const useApp = create<AppState>((set, get) => ({
  snap: null,
  history: [],
  historyIndex: -1,
  ready: false,
  error: null,

  async load() {
    try {
      const b = await backend();
      const snap = await b.snapshot();
      const tab = snap.ui.tabs[snap.ui.active] ?? null;
      set({
        snap,
        ready: true,
        error: null,
        history: tab ? [tab] : [],
        historyIndex: tab ? 0 : -1,
      });
    } catch (e) {
      set({ error: String(e), ready: true });
    }
  },

  async run(command) {
    try {
      const b = await backend();
      set({ snap: await b.mutate(command), error: null });
    } catch (e) {
      set({ error: String(e) });
    }
  },

  setUi(patch) {
    const snap = get().snap;
    if (!snap) return;
    set({ snap: { ...snap, ui: { ...snap.ui, ...patch } } });
    void get().run({ type: "SetUi", patch });
  },

  /** Remembers a visited tab, cutting anything that was ahead of it. */
  visit(tab: Tab) {
    const { history, historyIndex } = get();
    if (history[historyIndex]?.id === tab.id) return;
    const next = [...history.slice(0, historyIndex + 1), tab];
    set({ history: next, historyIndex: next.length - 1 });
  },

  openTab(tab) {
    const { snap, setUi } = get();
    if (!snap) return;
    const at = snap.ui.tabs.findIndex((t) => t.id === tab.id);
    if (at >= 0) {
      setUi({ active: at });
      get().visit(tab);
      return;
    }
    const tabs = [...snap.ui.tabs];
    if (tabs.length === 0) {
      setUi({ tabs: [tab], active: 0 });
      return;
    }
    // Navigation happens inside the tab you are on; only the new-tab button adds one.
    const active = Math.min(snap.ui.active, tabs.length - 1);
    tabs[active] = tab;
    setUi({ tabs, active });
    get().visit(tab);
  },

  openInNewTab(tab) {
    const { snap, setUi } = get();
    if (!snap) return;
    const from = snap.ui.tabs[snap.ui.active]?.id;
    if (from && from !== tab.id) openers.set(tab.id, from);
    const at = snap.ui.tabs.findIndex((t) => t.id === tab.id);
    if (at >= 0) {
      setUi({ active: at });
      return;
    }
    const tabs = [...snap.ui.tabs, tab];
    setUi({ tabs, active: tabs.length - 1 });
  },

  openInSplit(tab) {
    const { snap, setUi } = get();
    const patch = snap ? openInSplitPatch(snap.ui, tab) : null;
    if (patch) setUi(patch);
  },

  startSplit() {
    const { snap, setUi } = get();
    const patch = snap ? startSplitPatch(snap.ui) : null;
    if (patch) setUi(patch);
  },

  closeTab(id) {
    const { snap, setUi } = get();
    if (!snap) return;
    const at = snap.ui.tabs.findIndex((t) => t.id === id);
    if (at < 0) return;
    const tabs = snap.ui.tabs.filter((t) => t.id !== id);
    if (tabs.length === 0) return;
    const active = at < snap.ui.active ? snap.ui.active - 1 : Math.min(snap.ui.active, tabs.length - 1);
    setUi({ tabs, active });
  },

  activateTab(index) {
    const { snap, setUi } = get();
    if (!snap || index < 0 || index >= snap.ui.tabs.length) return;
    setUi({ active: index });
    get().visit(snap.ui.tabs[index]);
  },

  /** Shows a history entry, reopening its tab when it was replaced. */
  show(entry: Tab, index: number) {
    const { snap, setUi } = get();
    if (!snap) return;
    const at = snap.ui.tabs.findIndex((t) => t.id === entry.id);
    if (at >= 0) {
      setUi({ active: at });
    } else {
      const tabs = [...snap.ui.tabs];
      tabs[Math.min(snap.ui.active, tabs.length - 1)] = entry;
      setUi({ tabs, active: Math.min(snap.ui.active, tabs.length - 1) });
    }
    set({ historyIndex: index });
  },

  goBack() {
    const { history, historyIndex } = get();
    if (historyIndex > 0) get().show(history[historyIndex - 1], historyIndex - 1);
  },

  goForward() {
    const { history, historyIndex } = get();
    if (historyIndex < history.length - 1) get().show(history[historyIndex + 1], historyIndex + 1);
  },

  setDisplay(key, options) {
    const { snap, setUi } = get();
    if (!snap) return;
    setUi({ display: { ...snap.ui.display, [key]: options } });
  },

  resetDisplay(key) {
    const { snap, setUi } = get();
    if (!snap) return;
    const display = { ...snap.ui.display };
    delete display[key];
    setUi({ display });
  },

  setDisplayDefault(kind, options) {
    const { snap, setUi } = get();
    if (!snap) return;
    setUi({ displayDefaults: { ...snap.ui.displayDefaults, [kind]: options } });
  },
}));

export const activeTab = (snap: Snapshot | null): Tab | null =>
  snap ? (snap.ui.tabs[snap.ui.active] ?? null) : null;

/** The display options a view falls back to when none were saved for it. */
export const defaultDisplay = (): DisplayOptions => ({
  layout: "list",
  group: "Status",
  subGroup: "No grouping",
  order: "Priority",
  orderCompletedByRecency: false,
  completed: "All",
  showSubIssues: true,
  nested: "Show matching",
  showEmptyGroups: false,
  showEmptyColumns: false,
  properties: [
    "ID",
    "Status",
    "Assignee",
    "Priority",
    "Project",
    "Due date",
    "Labels",
    "Pull requests",
  ],
  collapsed: [],
  hidden: [],
});

/** The kind of view a display key belongs to, for the workspace default. */
export const viewKind = (key: string): string => {
  if (key.startsWith("project:")) return "project";
  if (key.startsWith("view:")) return "view";
  return "issues";
};

export const displayFor = (snap: Snapshot | null, key: string): DisplayOptions => ({
  ...defaultDisplay(),
  ...(snap?.ui.displayDefaults?.[viewKind(key)] ?? {}),
  ...(snap?.ui.display[key] ?? {}),
});
