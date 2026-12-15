import type { Tab } from "./backend/types";

// The order of the list an issue was last opened from, so the issue header's
// previous and next buttons step through the rows the person was looking at
// (its filters, grouping, ordering and folds) rather than the whole team.
let listOrder: number[] | null = null;

/** Remembers the rows of the list an issue is being opened from. */
export function rememberListOrder(numbers: readonly number[]): void {
  listOrder = Array.from(new Set(numbers));
}

/** The rows of the list an issue was last opened from, if any. */
export function lastListOrder(): readonly number[] | null {
  return listOrder;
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
