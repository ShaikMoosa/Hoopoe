import { create } from "zustand";
import { backend } from "./backend";
import type { Command, DisplayOptions, Snapshot, Tab, UiState } from "./backend/types";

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
  closeTab: (id: string) => void;
  activateTab: (index: number) => void;
  visit: (tab: Tab) => void;
  show: (entry: Tab, index: number) => void;
  goBack: () => void;
  goForward: () => void;
  setDisplay: (key: string, options: DisplayOptions) => void;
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
    const at = snap.ui.tabs.findIndex((t) => t.id === tab.id);
    if (at >= 0) {
      setUi({ active: at });
      return;
    }
    const tabs = [...snap.ui.tabs, tab];
    setUi({ tabs, active: tabs.length - 1 });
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

export const displayFor = (snap: Snapshot | null, key: string): DisplayOptions => ({
  ...defaultDisplay(),
  ...(snap?.ui.display[key] ?? {}),
});
