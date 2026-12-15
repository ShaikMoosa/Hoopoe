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
