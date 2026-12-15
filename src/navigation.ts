import type { Tab } from "./backend/types";

// The order of the list each issue was opened from, so the issue header's
// previous and next buttons step through the rows the person was looking at
// (its filters, grouping, ordering and folds) rather than the whole team.
// It is kept per opened issue, not once for the app: with split view each
// pane's issue walks the list it came from, and stepping to the next issue
// hands the same order on.
const orders = new Map<number, number[]>();
/** Enough for every issue a session realistically has open; older ones fall
 *  back to the team order. */
const KEEP = 50;

/** Remembers the rows of the list `opened` is being opened from. */
export function rememberListOrder(opened: number, numbers: readonly number[]): void {
  orders.delete(opened);
  orders.set(opened, Array.from(new Set(numbers)));
  if (orders.size > KEEP) {
    const oldest = orders.keys().next();
    if (!oldest.done) orders.delete(oldest.value);
  }
}

/** The rows of the list an issue was opened from, if it is remembered. */
export function listOrderFor(issue: number): readonly number[] | null {
  return orders.get(issue) ?? null;
}

// The tabs a breadcrumb segment opens. They use the same ids as the sidebar,
// so following a crumb switches to a tab that is already open instead of
// making a second one.

/** A team's issue list, as the sidebar's team › Issues opens it. */
export function teamIssuesTab(team: string): Tab {
  return {
    id: `issues:${team}:all`,
    kind: "issues",
    team,
    target: null,
    view: "all",
    title: "Issues",
  };
}

/** The projects list, for one team or (with null) the whole workspace. */
export function projectsTab(team: string | null): Tab {
  return {
    id: `projects:${team ?? ""}:`,
    kind: "projects",
    team,
    target: null,
    view: null,
    title: "Projects",
  };
}

/** A project's page, opened on its overview. */
export function projectTab(project: { name: string; team: string | null }): Tab {
  return {
    id: `project:${project.name}`,
    kind: "project",
    team: project.team,
    target: project.name,
    view: "overview",
    title: project.name,
  };
}

/** The tab strip as split view needs it. */
export interface SplitState {
  tabs: Tab[];
  active: number;
  splitTab: string | null;
}

/** What opening `tab` in split view's right pane changes: that pane's own
 *  tab, never the active one. A tab already open is shown rather than
 *  opened twice; the left pane's own tab closes the split, since both panes
 *  would show the same screen. Null when nothing changes. */
export function openInSplitPatch(
  ui: SplitState,
  tab: Tab,
): Partial<SplitState> | null {
  const pane = ui.tabs.findIndex((t) => t.id === ui.splitTab);
  if (pane < 0 || ui.tabs[pane].id === tab.id) return null;
  const at = ui.tabs.findIndex((t) => t.id === tab.id);
  if (at === ui.active) return { splitTab: null };
  if (at >= 0) return { splitTab: tab.id };
  const tabs = [...ui.tabs];
  tabs[pane] = tab;
  return { tabs, splitTab: tab.id };
}

/** What starting split view changes: the right pane shows the tab after the
 *  active one, or any other. With a single tab it gets a copy of it under a
 *  new id, so the panes can then go separate ways. */
export function startSplitPatch(ui: SplitState): Partial<SplitState> | null {
  const active = ui.tabs[ui.active];
  if (!active) return null;
  const other = ui.tabs[ui.active + 1] ?? ui.tabs.find((t) => t !== active);
  if (other) return { splitTab: other.id };
  const taken = new Set(ui.tabs.map((t) => t.id));
  let id = `${active.id}:2`;
  for (let n = 3; taken.has(id); n += 1) id = `${active.id}:${n}`;
  return { tabs: [...ui.tabs, { ...active, id }], splitTab: id };
}
