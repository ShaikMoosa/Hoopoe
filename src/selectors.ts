import type {
  DisplayOptions,
  Document,
  Draft,
  Issue,
  IssueLink,
  Priority,
  SavedView,
  Status,
  StatusGroup,
  Store,
  Team,
  ViewFilter,
  WorkflowState,
} from "./backend/types";

export const STATUS_ORDER: Status[] = [
  "InProgress",
  "InReview",
  "Todo",
  "Backlog",
  "Done",
  "Canceled",
  "Duplicate",
];

/** The board lays its columns out in workflow order, not list order. */
export const BOARD_STATUS_ORDER: Status[] = [
  "Backlog",
  "Todo",
  "InProgress",
  "InReview",
  "Done",
  "Canceled",
  "Duplicate",
];

export const STATUS_LABEL: Record<string, string> = {
  Backlog: "Backlog",
  Todo: "Todo",
  InProgress: "In Progress",
  InReview: "In Review",
  Done: "Done",
  Canceled: "Canceled",
  Duplicate: "Duplicate",
};

/** A list can group by status type as well as by status. */
export const STATUS_TYPE: Record<string, string> = {
  Backlog: "Backlog",
  Todo: "Unstarted",
  InProgress: "Started",
  InReview: "Started",
  Done: "Completed",
  Canceled: "Canceled",
  Duplicate: "Canceled",
};

/** The status a "status type" column stands for when a card lands in it. */
export const STATUS_TYPE_REP: Record<string, Status> = {
  Backlog: "Backlog",
  Unstarted: "Todo",
  Started: "InProgress",
  Completed: "Done",
  Canceled: "Canceled",
};

// An issue's status is the *name* of a workflow state ("In Progress"), which is
// what the core stores. Older files, saved views, templates and much of the UI
// still spell the built-in seven by their enum id ("InProgress"). These helpers
// read either spelling, so nothing compares one against the other.

const BUILTIN_BY_NAME: Record<string, Status> = Object.fromEntries(
  Object.entries(STATUS_LABEL).map(([id, label]) => [label, id as Status]),
);

/** The built-in state a status is, by id or by name; null for a custom state. */
export function builtinStatus(status: string): Status | null {
  if (STATUS_LABEL[status] !== undefined) return status as Status;
  return BUILTIN_BY_NAME[status] ?? null;
}

/** A status as the stored name: "InProgress" reads as "In Progress". */
export function statusName(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

/** Whether two statuses are the same state, whichever way each is spelled. */
export function sameStatus(a: string, b: string): boolean {
  return statusName(a) === statusName(b);
}

/** The workflow states in board order (by position, then name). */
export function orderedStates(store: Store): WorkflowState[] {
  return [...store.workflow_states].sort((a, b) =>
    a.position - b.position || a.name.localeCompare(b.name),
  );
}

// What a status *means* comes from its workflow state: the group it belongs to
// and its position. A state can be renamed ("In Progress" to "Doing") or added,
// so the list's tabs, ordering and review grouping read the group, never the
// built-in name. Without the states (older callers, tests) the built-in seven
// fall back to their own groups.

/** The order the list shows status groups in: work under way first. */
const LIST_GROUP_ORDER: StatusGroup[] = ["Started", "Unstarted", "Backlog", "Completed", "Canceled"];

function stateOf(
  states: readonly WorkflowState[] | undefined,
  status: string,
): WorkflowState | undefined {
  const name = statusName(status);
  return states?.find((s) => s.name === name);
}

/** A status's group, read from its workflow state when the states are given. */
export function groupOfStatus(
  states: readonly WorkflowState[] | undefined,
  status: string,
): StatusGroup {
  const state = stateOf(states, status);
  if (state) return state.group;
  return (STATUS_TYPE[builtinStatus(status) ?? ""] as StatusGroup) ?? "Unstarted";
}

/** Whether an issue's status closes it out: finished or set aside. Canceled and
 *  Duplicate count, so a project whose last issues were cut still reaches 100%. */
export function isClosedStatus(
  states: readonly WorkflowState[] | undefined,
  status: string,
): boolean {
  const group = groupOfStatus(states, status);
  return group === "Completed" || group === "Canceled";
}

/** A status's place in list order: by group, then by the state's position. */
function statusRank(status: string, states?: readonly WorkflowState[]): number {
  const group = LIST_GROUP_ORDER.indexOf(groupOfStatus(states, status));
  const state = stateOf(states, status);
  if (state) return group * 1000 + state.position;
  const builtin = builtinStatus(status);
  // Without states a built-in keeps its list place; an unknown one goes last.
  const within = builtin ? STATUS_ORDER.indexOf(builtin) : 999;
  return group * 1000 + within;
}

/** The built-in flavour a state reads as: itself when it is one of the seven
 *  (by id or name), else a representative of its group. Icons draw by it, and
 *  Reviews uses it to tell a state that means "in review". */
export function flavorOf(states: readonly WorkflowState[] | undefined, status: string): Status {
  const builtin = builtinStatus(status);
  if (builtin) return builtin;
  switch (groupOfStatus(states, status)) {
    case "Backlog":
      return "Backlog";
    case "Unstarted":
      return "Todo";
    case "Started":
      return /review|qa|test/i.test(status) ? "InReview" : "InProgress";
    case "Completed":
      return "Done";
    case "Canceled":
      return "Canceled";
  }
}

/** A state's group, or the built-in group for a state the store does not list. */
export function statusGroupOf(store: Store, name: string): StatusGroup {
  return groupOfStatus(store.workflow_states, name);
}

/** A state's display name; a custom name shows as itself. */
export function statusLabel(store: Store, name: string): string {
  return stateOf(store.workflow_states, name)?.name ?? statusName(name);
}

/** The built-in flavour an icon reads a state by. */
export function statusFlavor(store: Store, name: string): Status {
  return flavorOf(store.workflow_states, name);
}


export const PRIORITY_ORDER: Priority[] = ["Urgent", "High", "Medium", "Low", "None"];

export const PRIORITY_LABEL: Record<Priority, string> = {
  Urgent: "Urgent",
  High: "High",
  Medium: "Medium",
  Low: "Low",
  None: "No priority",
};

export interface Row {
  issue: Issue;
  depth: number;
  /** Shown only for context: an ancestor of an issue that is in this group. */
  ancestor: boolean;
}

export interface Group {
  key: string;
  label: string;
  status: string | null;
  kind: GroupKind;
  rows: Row[];
  /** The group's issues in display order, unnested: what the board draws. */
  issues: Issue[];
  count: number;
  /** The sub-grouping strips inside this group, empty when there is none. */
  subGroups: SubGroup[];
}

export function issueKey(issue: Issue, teams: Team[]): string {
  const team = teams.find((t) => t.name === issue.team);
  return `${team?.key ?? "ISS"}-${issue.number}`;
}

/** The link the app copies for an issue. */
export function issueUrl(issue: Issue, teams: Team[]): string {
  return `hoopoe://issue/${issueKey(issue, teams)}`;
}

/** The handle the current person goes by, e.g. `s.moosa`. */
export function handleOf(store: Store): string {
  const me = store.members.find((m) => m.name === store.me);
  return me?.handle || store.me.toLowerCase().replace(/[^a-z0-9]+/g, ".");
}

/** The branch name a person would create for the issue: their handle, the
 *  key and number, then a slug of the title. */
export function branchName(issue: Issue, teams: Team[], handle: string): string {
  const slug = issue.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
  const key = issueKey(issue, teams).toLowerCase();
  return `${handle}/${key}${slug ? `-${slug}` : ""}`;
}

/** The issue written out as Markdown, for pasting into a doc or a message. */
export function issueMarkdown(issue: Issue, store: Store): string {
  const key = issueKey(issue, store.teams);
  const lines = [
    `# ${key} ${issue.title}`,
    "",
    issue.description.trim() || "_No description._",
    "",
    `- Status: ${statusLabel(store, issue.status)}`,
    `- Priority: ${PRIORITY_LABEL[issue.priority]}`,
    `- Project: ${issue.project}`,
  ];
  if (issue.assignee) lines.push(`- Assignee: ${issue.assignee}`);
  if (issue.labels.length > 0) lines.push(`- Labels: ${issue.labels.join(", ")}`);
  lines.push(`- URL: ${issueUrl(issue, store.teams)}`);
  return lines.join("\n");
}

/** The issue as a prompt: what a person would hand to an agent to work on. */
export function issuePrompt(issue: Issue, store: Store): string {
  const key = issueKey(issue, store.teams);
  const details = [
    `Status: ${statusLabel(store, issue.status)}`,
    `Priority: ${PRIORITY_LABEL[issue.priority]}`,
    `Project: ${issue.project}`,
  ];
  if (issue.assignee) details.push(`Assignee: ${issue.assignee}`);
  if (issue.labels.length > 0) details.push(`Labels: ${issue.labels.join(", ")}`);
  return [
    `Work on ${key}: ${issue.title}`,
    "",
    issue.description.trim() || "(no description)",
    "",
    details.join(" · "),
  ].join("\n");
}

export function sortIssues(issues: Issue[], order: string): Issue[] {
  const out = [...issues];
  switch (order) {
    case "Created":
      return out.sort((a, b) => b.created - a.created || a.number - b.number);
    case "Updated":
      return out.sort((a, b) => b.updated - a.updated || a.number - b.number);
    case "Title":
      return out.sort((a, b) => a.title.localeCompare(b.title));
    default: {
      const byPriority = (a: Issue, b: Issue) =>
        PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority);
      if (order !== "Manual") return out.sort(byPriority);
      // Dragged issues keep their places; the rest follow by priority.
      const place = (i: Issue) => i.sort_order ?? Number.MAX_SAFE_INTEGER;
      return out.sort((a, b) => place(a) - place(b) || byPriority(a, b));
    }
  }
}

/** What dropping an issue into a group changes, given how the view groups.
 *  `from` is the group it left, which matters for labels. */
export function groupDropPatch(
  states: readonly WorkflowState[] | undefined,
  groupBy: string,
  issue: Issue,
  group: { key: string; status: string | null },
  from: string | undefined,
): Partial<Issue> | null {
  switch (groupBy) {
    case "Status":
      return group.status && group.status !== issue.status ? { status: group.status } : null;
    case "Status type": {
      // Dropping back into its own type changes nothing.
      if (groupOfStatus(states, issue.status) === group.key) return null;
      const next = STATUS_TYPE_REP[group.key];
      return next ? { status: next } : null;
    }
    case "Priority":
      return group.key !== issue.priority ? { priority: group.key as Priority } : null;
    case "Assignee": {
      const next = group.key === "Unassigned" ? null : group.key;
      return next !== issue.assignee ? { assignee: next } : null;
    }
    case "Project":
      return group.key !== issue.project ? { project: group.key } : null;
    case "Label": {
      // Dropping on a label the issue already carries changes nothing.
      if (group.key !== "No label" && issue.labels.includes(group.key)) return null;
      if (group.key === "No label") {
        if (!from || !issue.labels.includes(from)) return null;
        return { labels: issue.labels.filter((l) => l !== from) };
      }
      return { labels: [...issue.labels.filter((l) => l !== from), group.key] };
    }
    default:
      return null;
  }
}

/** A group's issue numbers with `moved` placed before `before`, or last. */
export function reordered(numbers: readonly number[], moved: number, before: number | null): number[] {
  const rest = numbers.filter((n) => n !== moved);
  const at = before === null ? -1 : rest.indexOf(before);
  rest.splice(at < 0 ? rest.length : at, 0, moved);
  return rest;
}

export const emptyFilter = (): ViewFilter => ({
  label: null,
  statuses: [],
  assignee: null,
  project: null,
  text: "",
});

/** The filters a saved view carries, in the shape the filter bar edits. */
export const filterFromView = (view: SavedView, me?: string): ViewFilter => ({
  label: view.filter_label,
  statuses: [...view.filter_status],
  assignee: view.filter_assignee ?? (view.mine && me ? me : null),
  project: view.project,
  text: view.filter_text ?? "",
  priority: view.filter_priority ?? null,
  creator: view.filter_creator ?? null,
  due: view.filter_due ?? null,
  created: view.filter_created ?? null,
  updated: view.filter_updated ?? null,
});

export const DUE_WINDOWS = ["Overdue", "Due today", "Next 7 days", "No due date"];
export const AGE_WINDOWS = ["Today", "Past week", "Past month"];
const AGE_DAYS: Record<string, number> = { Today: 0, "Past week": 7, "Past month": 30 };
const EXTRA_FILTERS = ["priority", "creator", "due", "created", "updated"] as const;

function inDueWindow(due: number | null, window: string, today: number): boolean {
  if (window === "No due date") return due === null;
  if (due === null) return false;
  if (window === "Overdue") return due < today;
  if (window === "Due today") return due === today;
  return due >= today && due <= today + 7;
}

export const filterActive = (f: ViewFilter): boolean =>
  f.label !== null ||
  f.statuses.length > 0 ||
  f.assignee !== null ||
  f.project !== null ||
  EXTRA_FILTERS.some((k) => Boolean(f[k])) ||
  f.text.trim() !== "";

export const sameFilter = (a: ViewFilter, b: ViewFilter): boolean =>
  a.label === b.label &&
  a.assignee === b.assignee &&
  a.project === b.project &&
  a.text.trim() === b.text.trim() &&
  EXTRA_FILTERS.every((k) => (a[k] ?? null) === (b[k] ?? null)) &&
  a.statuses.length === b.statuses.length &&
  a.statuses.every((s) => b.statuses.includes(s));

/** Narrows issues by the filter in force. "Unassigned" is the empty assignee. */
export function applyFilter(
  issues: Issue[],
  f: ViewFilter,
  today = Math.floor(Date.now() / 86400000),
): Issue[] {
  const text = f.text.trim().toLowerCase();
  return issues.filter((i) => {
    if (f.statuses.length > 0 && !f.statuses.some((s) => sameStatus(s, i.status))) return false;
    if (f.label && !i.labels.includes(f.label)) return false;
    if (f.assignee === "Unassigned" ? i.assignee !== null : f.assignee !== null && i.assignee !== f.assignee)
      return false;
    if (f.project && i.project !== f.project) return false;
    if (f.priority && i.priority !== f.priority) return false;
    if (f.creator && i.creator !== f.creator) return false;
    if (f.due && !inDueWindow(i.due, f.due, today)) return false;
    if (f.created && today - i.created > AGE_DAYS[f.created]) return false;
    if (f.updated && today - i.updated > AGE_DAYS[f.updated]) return false;
    if (text) {
      const haystack = `${i.number} ${i.title} ${i.description}`.toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });
}

/** Done/total for every issue's descendants, in one pass over the list, so a
 *  list of a thousand rows does not walk the tree a thousand times. */
export function childProgressMap(all: Issue[]): Map<number, { done: number; total: number }> {
  const children = new Map<number, Issue[]>();
  for (const i of all) {
    if (i.deleted || i.parent === null) continue;
    const list = children.get(i.parent) ?? [];
    list.push(i);
    children.set(i.parent, list);
  }
  const out = new Map<number, { done: number; total: number }>();
  const visiting = new Set<number>();
  const compute = (n: number): { done: number; total: number } => {
    const known = out.get(n);
    if (known) return known;
    if (visiting.has(n)) return { done: 0, total: 0 };
    visiting.add(n);
    let done = 0;
    let total = 0;
    for (const child of children.get(n) ?? []) {
      const below = compute(child.number);
      total += 1 + below.total;
      done += (child.status === "Done" ? 1 : 0) + below.done;
    }
    visiting.delete(n);
    const result = { done, total };
    out.set(n, result);
    return result;
  };
  for (const i of all) compute(i.number);
  return out;
}

/** Sub-issues directly and indirectly under an issue, and how many are done. */
export function childProgress(issue: Issue, all: Issue[]): { done: number; total: number } {
  const byNumber = new Map(all.map((i) => [i.number, i]));
  let total = 0;
  let done = 0;
  const stack = [issue.number];
  const seen = new Set<number>([issue.number]);
  while (stack.length) {
    const n = stack.pop()!;
    for (const i of all) {
      if (i.deleted || i.parent !== n || seen.has(i.number)) continue;
      seen.add(i.number);
      total += 1;
      if (i.status === "Done") done += 1;
      stack.push(i.number);
    }
  }
  void byNumber;
  return { done, total };
}

/**
 * Lay one group's issues out as rows: parents first, children indented under
 * them, and an ancestor that is not itself in the group shown dimmed above the
 * issue that brought it here.
 */
export function buildRows(groupIssues: Issue[], all: Issue[], nested: string): Row[] {
  const inGroup = new Set(groupIssues.map((i) => i.number));
  const byNumber = new Map(all.map((i) => [i.number, i]));
  const rendered = new Set<number>();
  const rows: Row[] = [];

  const withChildren = (issue: Issue, depth: number, ancestor: boolean) => {
    if (rendered.has(issue.number)) return;
    rendered.add(issue.number);
    rows.push({ issue, depth, ancestor });
    for (const child of groupIssues) {
      if (child.parent === issue.number) withChildren(child, depth + 1, ancestor);
    }
  };

  for (const issue of groupIssues) {
    if (rendered.has(issue.number)) continue;
    if (issue.parent !== null && inGroup.has(issue.parent)) continue;

    let depth = 0;
    if (nested !== "Hide" && issue.parent !== null) {
      const chain: Issue[] = [];
      let p: number | null = issue.parent;
      while (p !== null && !inGroup.has(p)) {
        const parent = byNumber.get(p);
        if (!parent) break;
        chain.unshift(parent);
        p = parent.parent;
      }
      for (const ancestor of chain) {
        if (!rendered.has(ancestor.number)) {
          rendered.add(ancestor.number);
          rows.push({ issue: ancestor, depth, ancestor: true });
        }
        depth += 1;
      }
    }
    withChildren(issue, depth, false);
  }

  // Anything whose parent was skipped and never drawn still has to appear.
  for (const issue of groupIssues) {
    if (!rendered.has(issue.number)) withChildren(issue, 0, false);
  }
  return rows;
}

export interface SubGroup {
  key: string;
  label: string;
  status: string | null;
  kind: GroupKind;
  rows: Row[];
  count: number;
}

export type GroupKind = "status" | "statusType" | "assignee" | "project" | "priority" | "label" | "agent";

export interface GroupContext {
  all: Issue[];
  options: DisplayOptions;
  team: string | null;
  /** The workspace's workflow states, so renamed and custom states group,
   *  order and count as completed by their group rather than their name. */
  states?: readonly WorkflowState[];
}

/** "Completed issues" keeps every done issue, none of them, or only the ones
 *  finished inside a recency window. */
const COMPLETED_WINDOWS: Record<string, number> = {
  "Past week": 7,
  "Past month": 30,
};

function isCompleted(issue: Issue, states?: readonly WorkflowState[]): boolean {
  return groupOfStatus(states, issue.status) === "Completed";
}

function keepsCompleted(
  issue: Issue,
  mode: string,
  today: number,
  states?: readonly WorkflowState[],
): boolean {
  if (!isCompleted(issue, states)) return true;
  if (mode === "Hidden") return false;
  const days = COMPLETED_WINDOWS[mode];
  return days === undefined ? true : today - issue.updated <= days;
}

/** The bucket an issue belongs to for one grouping choice. */
export function bucketOf(
  issue: Issue,
  grouping: string,
  states?: readonly WorkflowState[],
): { key: string; label: string; status: string | null; kind: GroupKind }[] {
  switch (grouping) {
    case "No grouping":
      return [{ key: "all", label: "", status: null, kind: "status" }];
    case "Status type": {
      const group = groupOfStatus(states, issue.status);
      return [{ key: group, label: group, status: issue.status, kind: "statusType" }];
    }
    case "Priority":
      return [
        { key: issue.priority, label: PRIORITY_LABEL[issue.priority], status: null, kind: "priority" },
      ];
    case "Assignee":
      return [
        {
          key: issue.assignee ?? "Unassigned",
          label: issue.assignee ?? "Unassigned",
          status: null,
          kind: "assignee",
        },
      ];
    case "Project":
      return [
        { key: issue.project, label: issue.project || "No project", status: null, kind: "project" },
      ];
    case "Label":
      if (issue.labels.length === 0) {
        return [{ key: "No label", label: "No label", status: null, kind: "label" }];
      }
      return issue.labels.map((l) => ({ key: l, label: l, status: null, kind: "label" as const }));
    case "Agent":
      // No issue carries an agent yet, so every issue lands in one group that
      // says so rather than pretending the grouping is empty.
      return [{ key: "No agent assigned", label: "No agent assigned", status: null, kind: "agent" }];
    default:
      return [
        {
          key: statusName(issue.status),
          label: statusName(issue.status),
          status: statusName(issue.status),
          kind: "status",
        },
      ];
  }
}

/** The order groups appear in for each grouping. */
function groupRank(
  kind: GroupKind,
  key: string,
  status: string | null,
  states?: readonly WorkflowState[],
): number {
  switch (kind) {
    case "status":
      return status ? statusRank(status, states) : 99_999;
    case "statusType":
      return status ? statusRank(status, states) : 99_999;
    case "priority":
      return PRIORITY_ORDER.indexOf(key as Priority);
    case "assignee":
      return key === "Unassigned" ? 1000 : 0;
    case "label":
      return key === "No label" ? 1000 : 0;
    default:
      return 0;
  }
}

export function groupIssues(issues: Issue[], ctx: GroupContext): Group[] {
  const { options, all, states } = ctx;
  const today = Math.floor(Date.now() / 86400000);
  const visible = (options.showSubIssues ? issues : issues.filter((i) => i.parent === null))
    .filter((i) => keepsCompleted(i, options.completed, today, states));
  const sorted = sortIssues(visible, options.order);
  const ordered = options.orderCompletedByRecency
    ? [
        ...sorted.filter((i) => !isCompleted(i, states)),
        ...sorted.filter((i) => isCompleted(i, states)).sort((a, b) => b.updated - a.updated),
      ]
    : sorted;
  const rank = (g: { kind: GroupKind; key: string; status: string | null }) =>
    groupRank(g.kind, g.key, g.status, states);

  const buckets = new Map<
    string,
    { label: string; status: string | null; kind: GroupKind; issues: Issue[] }
  >();
  const push = (b: { key: string; label: string; status: string | null; kind: GroupKind }, issue: Issue) => {
    const bucket = buckets.get(b.key) ?? {
      label: b.label,
      status: b.status,
      kind: b.kind,
      issues: [],
    };
    bucket.issues.push(issue);
    buckets.set(b.key, bucket);
  };

  for (const issue of ordered) {
    for (const b of bucketOf(issue, options.group, states)) push(b, issue);
  }

  const subGroupsOf = (issues: Issue[]): SubGroup[] => {
    if (options.subGroup === "No grouping") return [];
    const subs = new Map<
      string,
      { label: string; status: string | null; kind: GroupKind; issues: Issue[] }
    >();
    for (const issue of issues) {
      for (const b of bucketOf(issue, options.subGroup, states)) {
        const s = subs.get(b.key) ?? { label: b.label, status: b.status, kind: b.kind, issues: [] };
        s.issues.push(issue);
        subs.set(b.key, s);
      }
    }
    return [...subs.entries()]
      .map(([key, s]) => ({
        key,
        label: s.label,
        status: s.status,
        kind: s.kind,
        rows: buildRows(s.issues, all, options.nested),
        count: s.issues.length,
      }))
      .sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
  };

  const groups: Group[] = [];
  for (const [key, bucket] of buckets) {
    groups.push({
      key,
      label: bucket.label,
      status: bucket.status,
      kind: bucket.kind,
      rows: buildRows(bucket.issues, all, options.nested),
      issues: bucket.issues,
      count: bucket.issues.length,
      subGroups: subGroupsOf(bucket.issues),
    });
  }

  groups.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));

  if (options.group === "Status" && options.showEmptyGroups) {
    // Every state gets a group: the workspace's own when known, else the seven.
    const names = states ? states.map((s) => s.name) : STATUS_ORDER.map(statusName);
    for (const name of names) {
      if (!groups.some((g) => g.status !== null && sameStatus(g.status, name))) {
        groups.push({
          key: name,
          label: name,
          status: name,
          kind: "status",
          rows: [],
          issues: [],
          count: 0,
          subGroups: [],
        });
      }
    }
    groups.sort(
      (a, b) => statusRank(a.status ?? "Backlog", states) - statusRank(b.status ?? "Backlog", states),
    );
  }
  return groups;
}

/** The points a team's estimate scale offers, in menu order. */
export function estimateValues(scale: string | undefined): number[] {
  switch (scale) {
    case "none":
      return [];
    case "linear":
    case "tshirt":
      return [1, 2, 3, 4, 5];
    case "exponential":
      return [1, 2, 4, 8, 16];
    default:
      return [1, 2, 3, 5, 8];
  }
}

/** How a point reads under a scale: T-shirt sizes rather than numbers. */
export function estimateLabel(scale: string | undefined, points: number): string {
  if (scale === "tshirt") {
    return ["XS", "S", "M", "L", "XL"][points - 1] ?? String(points);
  }
  return `${points} ${points === 1 ? "Point" : "Points"}`;
}

/** Issues whose project is archived, or that are in the trash, stay out of
 *  every list. */
export function visibleIssues(store: Store): Issue[] {
  const hidden = new Set(store.projects.filter((p) => p.archived).map((p) => p.name));
  return store.issues.filter((i) => !i.deleted && !hidden.has(i.project));
}

/** What lists and boards show: an issue still waiting in triage has not been
 *  accepted yet, so it appears only on the Triage screen (search still finds it). */
export function listedIssues(store: Store): Issue[] {
  return visibleIssues(store).filter((i) => !i.triage);
}

/** An issue and every sub-issue under it, at any depth: what deleting or
 *  restoring the issue takes with it. */
export function issueTree(issues: readonly Issue[], number: number): Set<number> {
  const tree = new Set<number>([number]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const i of issues) {
      if (i.parent !== null && tree.has(i.parent) && !tree.has(i.number)) {
        tree.add(i.number);
        grew = true;
      }
    }
  }
  return tree;
}

/** Where an issue sits in its team's issue list, newest first, and its
 *  neighbours there — what the issue page's previous/next controls step
 *  through. */
export function issueNeighbours(
  store: Store,
  issue: Issue,
  /** The rows of the list the issue was opened from, top to bottom. When the
   *  issue is one of them, previous and next walk that list; otherwise they
   *  walk the team's issues, newest first. */
  order: readonly number[] | null = null,
): { index: number; total: number; prev: Issue | null; next: Issue | null } {
  const byNumber = new Map(store.issues.map((i) => [i.number, i]));
  const fromList =
    order && order.includes(issue.number)
      ? Array.from(new Set(order))
          .map((n) => byNumber.get(n))
          .filter((i): i is Issue => i !== undefined && !i.deleted)
      : null;
  const siblings =
    fromList ??
    store.issues
      .filter((i) => i.team === issue.team && !i.deleted)
      .sort((a, b) => b.number - a.number);
  const at = siblings.findIndex((i) => i.number === issue.number);
  return {
    index: at,
    total: siblings.length,
    prev: at > 0 ? siblings[at - 1] : null,
    next: at >= 0 && at < siblings.length - 1 ? siblings[at + 1] : null,
  };
}

/** The issues a saved view shows: its status and label filters, its project
 *  and, when it is mine, only what is assigned to the current person. */
export function issuesForSavedView(all: Issue[], view: SavedView, me: string): Issue[] {
  const extra = filterFromView(view);
  const narrowed = applyFilter(all, {
    ...emptyFilter(),
    priority: extra.priority,
    creator: extra.creator,
    due: extra.due,
    created: extra.created,
    updated: extra.updated,
  });
  return narrowed.filter((i) => {
    if (view.filter_status.length > 0 && !view.filter_status.some((s) => sameStatus(s, i.status))) {
      return false;
    }
    if (view.filter_label && !i.labels.includes(view.filter_label)) return false;
    if (view.project && i.project !== view.project) return false;
    if (view.mine && i.assignee !== me) return false;
    if (
      view.filter_assignee === "Unassigned"
        ? i.assignee !== null
        : view.filter_assignee && i.assignee !== view.filter_assignee
    ) {
      return false;
    }
    const text = (view.filter_text ?? "").trim().toLowerCase();
    if (text) {
      const haystack = `${i.number} ${i.title} ${i.description}`.toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });
}

/** What a saved view keeps, written the way the views list reads it. */
export function describeView(view: SavedView): string {
  const parts: string[] = [];
  if (view.project) parts.push(view.project);
  if (view.filter_status.length > 0) {
    parts.push(view.filter_status.map(statusName).join(", "));
  }
  if (view.filter_label) parts.push(`Label: ${view.filter_label}`);
  if (view.filter_assignee) parts.push(view.filter_assignee);
  if (view.filter_text) parts.push(`"${view.filter_text}"`);
  if (view.filter_priority) parts.push(PRIORITY_LABEL[view.filter_priority as Priority]);
  if (view.filter_creator) parts.push(`Created by ${view.filter_creator}`);
  if (view.filter_due) parts.push(view.filter_due);
  if (view.filter_created) parts.push(`Created: ${view.filter_created}`);
  if (view.filter_updated) parts.push(`Updated: ${view.filter_updated}`);
  if (view.mine) parts.push("Assigned to me");
  return parts.length > 0 ? parts.join(" · ") : "All issues";
}

/** The issues a view tab shows before grouping. */
export function issuesForView(
  all: Issue[],
  view: string | null,
  team: string | null,
  me?: string,
  /** The workspace's workflow states; Active and Backlog go by their groups. */
  states?: readonly WorkflowState[],
): Issue[] {
  const mine = team ? all.filter((i) => i.team === team) : all;
  switch (view) {
    case "active":
      return mine.filter((i) => {
        const group = groupOfStatus(states, i.status);
        return group === "Unstarted" || group === "Started";
      });
    case "backlog":
      return mine.filter((i) => groupOfStatus(states, i.status) === "Backlog");
    // The workspace issues screen's own tabs.
    case "assigned":
      return mine.filter((i) => me !== undefined && i.assignee === me);
    case "created":
      return mine.filter((i) => me !== undefined && i.creator === me);
    case "subscribed":
      return mine.filter((i) => me !== undefined && i.subscribers.includes(me));
    case "activity":
      return mine
        .filter((i) => i.comments.length > 0)
        .sort((a, b) => {
          const la = Math.max(...a.comments.map((c) => c.day));
          const lb = Math.max(...b.comments.map((c) => c.day));
          return lb - la || b.number - a.number;
        });
    default:
      return mine;
  }
}

/* ---------- documents, reviews, triage and people ---------- */

export type DocumentTab = "recent" | "mine" | "shared";

/** The documents one of the Documents screen's tabs shows. */
export function documentsForTab(docs: Document[], me: string, tab: DocumentTab): Document[] {
  const live = docs.slice().sort((a, b) => b.updated - a.updated || b.id - a.id);
  if (tab === "mine") return live.filter((d) => d.author === me);
  if (tab === "shared") return live.filter((d) => d.author !== me);
  return live;
}

const MONTH_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Documents grouped by the month they were created in, newest first. */
export function groupDocumentsByMonth(docs: Document[]): { label: string; docs: Document[] }[] {
  const groups = new Map<string, Document[]>();
  for (const d of docs.slice().sort((a, b) => b.created - a.created || b.id - a.id)) {
    const label = MONTH_YEAR.format(new Date(d.created * 86400000));
    const list = groups.get(label) ?? [];
    list.push(d);
    groups.set(label, list);
  }
  return [...groups.entries()].map(([label, list]) => ({ label, docs: list }));
}

export type ReviewGroup = "Ready to merge" | "Draft" | "Merged";
export const REVIEW_GROUPS: ReviewGroup[] = ["Ready to merge", "Draft", "Merged"];

export interface ReviewEntry {
  issue: Issue;
  link: IssueLink;
  group: ReviewGroup;
}

/** Pull-request links read as reviews. Open requests on an issue in review
 *  are ready to merge; other open requests are drafts; merged ones are done.
 *  A closed pull request is neither merged nor waiting, so it is left out. */
export function reviewEntries(
  issues: Issue[],
  tab: "review" | "created",
  me: string,
  /** The workspace's workflow states, so a renamed review state still counts. */
  states?: readonly WorkflowState[],
): ReviewEntry[] {
  const out: ReviewEntry[] = [];
  for (const issue of issues) {
    if (issue.deleted) continue;
    if (tab === "created" && issue.creator !== me) continue;
    for (const link of issue.links) {
      if (link.kind !== "PullRequest") continue;
      const group: ReviewGroup | null =
        link.state === "Merged"
          ? "Merged"
          : link.state === "Open"
            ? flavorOf(states, issue.status) === "InReview"
              ? "Ready to merge"
              : "Draft"
            : null;
      if (group) out.push({ issue, link, group });
    }
  }
  return out;
}

/** The cycles a repeating schedule still has to add: one covering today once
 *  the last has ended, and `ahead` of them that have not started. */
export function cyclesToSchedule(
  cycles: readonly { name: string; start: number; end: number }[],
  weeks: number,
  today: number,
  ahead = 2,
): { name: string; start: number; end: number }[] {
  if (weeks <= 0) return [];
  const all = [...cycles];
  const added: { name: string; start: number; end: number }[] = [];
  let lastEnd = all.reduce((top, c) => Math.max(top, c.end), today - 1);
  let number = all.length + 1;
  while (lastEnd < today || all.filter((c) => c.start > today).length < ahead) {
    while (all.some((c) => c.name === `Cycle ${number}`)) number += 1;
    const next = { name: `Cycle ${number}`, start: lastEnd + 1, end: lastEnd + weeks * 7 };
    all.push(next);
    added.push(next);
    lastEnd = next.end;
  }
  return added;
}

/** Whether a notification is still put off past today. */
export function isSnoozed(
  n: { snoozed_until?: number | null },
  today = Math.floor(Date.now() / 86400000),
): boolean {
  return (n.snoozed_until ?? today) > today;
}

/** Issues waiting in triage, newest first. A snoozed one is away until its day. */
export function triageIssues(issues: Issue[], today = Math.floor(Date.now() / 86400000)): Issue[] {
  return issues
    .filter((i) => i.triage && !i.deleted && (i.snoozed_until ?? today) <= today)
    .sort((a, b) => b.number - a.number);
}

/** The people a team's home counts: everyone assigned work in it, plus its
 *  projects' leads and members. */
export function teamMembers(store: Store, team: string): string[] {
  const names = new Set<string>();
  for (const i of store.issues) {
    if (i.team === team && !i.deleted && i.assignee) names.add(i.assignee);
  }
  for (const p of store.projects) {
    if (p.team !== team) continue;
    if (p.lead) names.add(p.lead);
    for (const m of p.members) names.add(m);
  }
  return [...names].sort();
}

/** A draft's one-line description for the drafts list. */
export function draftPreview(draft: Draft): string {
  const text = draft.description.trim().replace(/\s+/g, " ");
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
}
