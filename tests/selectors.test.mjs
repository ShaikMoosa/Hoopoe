// Selectors that the list leans on: filtering and the one-pass progress map.
// Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFilter,
  builtinStatus,
  buildRows,
  childProgress,
  childProgressMap,
  emptyFilter,
  filterActive,
  documentsForTab,
  draftPreview,
  filterFromView,
  groupDocumentsByMonth,
  groupIssues,
  isClosedStatus,
  groupDropPatch,
  reordered,
  sortIssues,
  listedIssues,
  issuesForView,
  issuesForSavedView,
  issueMarkdown,
  issueNeighbours,
  issuePrompt,
  reviewEntries,
  sameFilter,
  sameStatus,
  statusName,
  teamMembers,
  triageIssues,
} from "../src/selectors.ts";

let seq = 0;
function issue(over = {}) {
  seq += 1;
  return {
    number: over.number ?? seq,
    title: over.title ?? `Issue ${seq}`,
    description: over.description ?? "",
    status: over.status ?? "Todo",
    priority: over.priority ?? "Medium",
    assignee: over.assignee ?? null,
    labels: over.labels ?? [],
    project: over.project ?? "Font preview",
    due: over.due ?? null,
    estimate: over.estimate ?? null,
    created: 20000,
    updated: 20000,
    comments: [],
    parent: over.parent ?? null,
    cycle: null,
    milestone: null,
    team: over.team ?? "Design",
    creator: over.creator ?? "Avery Quinn",
    triage: over.triage ?? false,
    links: over.links ?? [],
    subscribers: over.subscribers ?? [],
    relations: [],
    status_since: 20000,
    events: [],
    deleted: over.deleted ?? false,
  };
}

test("a filter narrows by status, label, assignee, project and text", () => {
  const a = issue({ status: "Todo", labels: ["Bug"], assignee: "Sam Rivera", title: "Glyph grid" });
  const b = issue({ status: "Done", labels: ["Design"], assignee: null, project: "Docs" });
  const all = [a, b];

  assert.deepEqual(applyFilter(all, { ...emptyFilter(), statuses: ["Todo"] }), [a]);
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), label: "Design" }), [b]);
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), assignee: "Sam Rivera" }), [a]);
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), assignee: "Unassigned" }), [b]);
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), project: "Docs" }), [b]);
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), text: "glyph" }), [a]);
  // Filters combine.
  assert.deepEqual(
    applyFilter(all, { ...emptyFilter(), statuses: ["Done"], label: "Bug" }),
    [],
  );
});

test("an empty filter shows everything and reads as inactive", () => {
  const all = [issue(), issue()];
  assert.equal(applyFilter(all, emptyFilter()).length, 2);
  assert.equal(filterActive(emptyFilter()), false);
  assert.equal(filterActive({ ...emptyFilter(), text: "  " }), false);
  assert.equal(filterActive({ ...emptyFilter(), text: "x" }), true);
});

test("a saved view becomes the filter it stands for", () => {
  const view = {
    name: "Mine",
    filter_label: "Bug",
    filter_status: ["Todo"],
    project: "Docs",
    mine: true,
    filter_assignee: null,
    filter_text: "glyph",
  };
  const f = filterFromView(view, "Avery Quinn");
  assert.equal(f.label, "Bug");
  assert.deepEqual(f.statuses, ["Todo"]);
  assert.equal(f.assignee, "Avery Quinn");
  assert.equal(f.project, "Docs");
  assert.equal(f.text, "glyph");
  assert.ok(sameFilter(f, filterFromView(view, "Avery Quinn")));
  assert.ok(!sameFilter(f, { ...f, text: "other" }));
});

test("the one-pass progress map agrees with the per-issue walk", () => {
  const root = issue({ number: 1 });
  const childA = issue({ number: 2, parent: 1, status: "Done" });
  const childB = issue({ number: 3, parent: 1, status: "Todo" });
  const grandchild = issue({ number: 4, parent: 2, status: "Done" });
  const lonely = issue({ number: 5 });
  const gone = issue({ number: 6, parent: 1, deleted: true });
  const all = [root, childA, childB, grandchild, lonely, gone];

  const map = childProgressMap(all);
  for (const i of all) {
    const one = childProgress(i, all);
    const many = map.get(i.number) ?? { done: 0, total: 0 };
    assert.deepEqual(many, one, `issue ${i.number}`);
  }
  assert.deepEqual(map.get(1), { done: 2, total: 3 });
  assert.deepEqual(map.get(2), { done: 1, total: 1 });
  assert.deepEqual(map.get(5), { done: 0, total: 0 });
});

test("a parent cycle cannot make the progress map loop", () => {
  const a = issue({ number: 10, parent: 11 });
  const b = issue({ number: 11, parent: 10 });
  const map = childProgressMap([a, b]);
  assert.ok(map.has(10) && map.has(11));
});

test("a saved view keeps an Unassigned filter", () => {
  const unassigned = issue({ assignee: null });
  const assigned = issue({ assignee: "Sam Rivera" });
  const view = {
    name: "Nobody",
    filter_label: null,
    filter_status: [],
    project: null,
    mine: false,
    filter_assignee: "Unassigned",
    filter_text: "",
  };
  assert.deepEqual(issuesForSavedView([unassigned, assigned], view, "Avery Quinn"), [unassigned]);
});

let docSeq = 0;
function doc(over = {}) {
  docSeq += 1;
  return {
    id: over.id ?? docSeq,
    title: over.title ?? `Document ${docSeq}`,
    body: "",
    author: over.author ?? "Avery Quinn",
    created: over.created ?? 20790,
    updated: over.updated ?? over.created ?? 20790,
    pinned: false,
    team: over.team ?? null,
    issues: [],
  };
}

test("documents split into recent, mine and shared", () => {
  const a = doc({ author: "Avery Quinn", updated: 20795 });
  const b = doc({ author: "Sam Rivera", updated: 20799 });
  const all = [a, b];
  assert.deepEqual(documentsForTab(all, "Avery Quinn", "recent"), [b, a]);
  assert.deepEqual(documentsForTab(all, "Avery Quinn", "mine"), [a]);
  assert.deepEqual(documentsForTab(all, "Avery Quinn", "shared"), [b]);
});

test("documents group by the month they were created", () => {
  // 20799 is 2026-12-12; 20760 is 2026-11-03.
  const december = doc({ created: 20799 });
  const november = doc({ created: 20760 });
  const groups = groupDocumentsByMonth([november, december]);
  assert.deepEqual(
    groups.map((g) => g.label),
    ["December 2026", "November 2026"],
  );
  assert.deepEqual(groups[0].docs, [december]);
});

test("pull-request links read as reviews, grouped by state", () => {
  const inReview = issue({
    status: "InReview",
    links: [{ kind: "PullRequest", label: "#1", url: "u1", state: "Open" }],
  });
  const todo = issue({
    status: "Todo",
    links: [{ kind: "PullRequest", label: "#2", url: "u2", state: "Open" }],
  });
  const done = issue({
    status: "Done",
    links: [{ kind: "PullRequest", label: "#3", url: "u3", state: "Merged" }],
  });
  const closed = issue({
    status: "Todo",
    links: [{ kind: "PullRequest", label: "#4", url: "u4", state: "Closed" }],
  });
  const entries = reviewEntries([inReview, todo, done, closed], "review", "Avery Quinn");
  assert.deepEqual(
    entries.map((e) => [e.link.label, e.group]),
    [
      ["#1", "Ready to merge"],
      ["#2", "Draft"],
      ["#3", "Merged"],
    ],
  );
  // Created only counts issues this person made.
  const mine = issue({
    creator: "Avery Quinn",
    links: [{ kind: "PullRequest", label: "#5", url: "u5", state: "Open" }],
  });
  const theirs = issue({
    creator: "Sam Rivera",
    links: [{ kind: "PullRequest", label: "#6", url: "u6", state: "Open" }],
  });
  assert.deepEqual(
    reviewEntries([mine, theirs], "created", "Avery Quinn").map((e) => e.link.label),
    ["#5"],
  );
});

test("triage lists only waiting issues, newest first", () => {
  const a = issue({ number: 3, triage: true });
  const b = issue({ number: 9, triage: true });
  const c = issue({ number: 12, triage: false });
  assert.deepEqual(
    triageIssues([a, b, c]).map((i) => i.number),
    [9, 3],
  );
});

test("a team's members come from its issues and projects", () => {
  const store = {
    issues: [
      issue({ team: "Design", assignee: "Sam Rivera" }),
      issue({ team: "Design", assignee: null }),
      issue({ team: "Ops", assignee: "Jo Okafor" }),
    ],
    projects: [
      { team: "Design", lead: "Avery Quinn", members: ["Jo Okafor"] },
      { team: "Ops", lead: null, members: [] },
    ],
  };
  assert.deepEqual(teamMembers(store, "Design"), ["Avery Quinn", "Jo Okafor", "Sam Rivera"]);
});

test("a draft preview is one trimmed line", () => {
  assert.equal(
    draftPreview({ description: ["  one", "two   three "].join(String.fromCharCode(10)) }),
    "one two three",
  );
  const long = "x".repeat(120);
  assert.ok(draftPreview({ description: long }).endsWith("…"));
  assert.equal(draftPreview({ description: long }).length, 91);
});

/* ---------- grouping, rows and views ---------- */

const baseOptions = {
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
  properties: [],
  collapsed: [],
  hidden: [],
};
const options = (over = {}) => ({ ...baseOptions, ...over });

test("grouping by status keeps the workflow order", () => {
  const todo = issue({ status: "Todo" });
  const done = issue({ status: "Done" });
  const doing = issue({ status: "InProgress" });
  const all = [todo, done, doing];
  const groups = groupIssues(all, { all, options: options(), team: "Design" });
  assert.deepEqual(
    groups.map((g) => g.key),
    ["In Progress", "Todo", "Done"],
  );
  assert.deepEqual(
    groups.map((g) => g.count),
    [1, 1, 1],
  );
});

/* ---------- statuses stored by name ---------- */

// The core stores a state's name ("In Progress"); older data and parts of the
// UI spell the built-ins by id ("InProgress"). Both must mean the same state.

test("status helpers read a built-in state by id or by name", () => {
  assert.equal(statusName("InProgress"), "In Progress");
  assert.equal(statusName("In Progress"), "In Progress");
  assert.equal(statusName("Needs QA"), "Needs QA", "a custom state is its own name");
  assert.equal(builtinStatus("In Review"), "InReview");
  assert.equal(builtinStatus("InReview"), "InReview");
  assert.equal(builtinStatus("Needs QA"), null);
  assert.ok(sameStatus("InProgress", "In Progress"));
  assert.ok(!sameStatus("In Progress", "In Review"));
});

test("a stored name groups, ranks and merges with its old id", () => {
  const byName = issue({ status: "In Progress" });
  const byId = issue({ status: "InProgress" });
  const done = issue({ status: "Done" });
  const all = [done, byName, byId];
  const groups = groupIssues(all, { all, options: options(), team: "Design" });
  assert.deepEqual(groups.map((g) => [g.key, g.count]), [["In Progress", 2], ["Done", 1]]);

  // An empty "In Progress" group is not added beside a real one.
  const withEmpty = groupIssues(all, { all, options: options({ showEmptyGroups: true }), team: "Design" });
  assert.equal(withEmpty.filter((g) => g.label === "In Progress").length, 1);

  const byType = groupIssues([byName], { all: [byName], options: options({ group: "Status type" }), team: "Design" });
  assert.equal(byType[0].key, "Started");
});

test("filters, views and tabs match a stored name against either spelling", () => {
  const doing = issue({ status: "In Progress" });
  const review = issue({ status: "In Review" });
  const backlog = issue({ status: "Backlog" });
  const all = [doing, review, backlog];
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), statuses: ["In Progress"] }), [doing]);
  assert.deepEqual(applyFilter(all, { ...emptyFilter(), statuses: ["InProgress"] }), [doing]);
  const view = { name: "v", filter_status: ["InReview"], filter_label: null, project: null, mine: false };
  assert.deepEqual(issuesForSavedView(all, view, "Avery Quinn"), [review]);
  assert.deepEqual(issuesForView(all, "active", "Design"), [doing, review]);
  assert.deepEqual(issuesForView(all, "backlog", "Design"), [backlog]);
});

test("an open pull request on an issue in review by name is ready to merge", () => {
  const ready = issue({
    status: "In Review",
    links: [{ kind: "PullRequest", label: "#9", url: "u9", state: "Open" }],
  });
  assert.equal(reviewEntries([ready], "review", "Avery Quinn")[0].group, "Ready to merge");
});

// Settings › Workflow can rename a state (every issue follows the new name) or
// add one. What a status means then comes from its state's group and position.
const workflow = [
  { name: "Backlog", group: "Backlog", rgb: [0, 0, 0], position: 0, default: false },
  { name: "Todo", group: "Unstarted", rgb: [0, 0, 0], position: 1, default: true },
  { name: "Doing", group: "Started", rgb: [0, 0, 0], position: 2, default: false },
  { name: "Needs QA", group: "Started", rgb: [0, 0, 0], position: 3, default: false },
  { name: "Shipped", group: "Completed", rgb: [0, 0, 0], position: 4, default: false },
  { name: "Canceled", group: "Canceled", rgb: [0, 0, 0], position: 5, default: false },
];

test("renamed and custom states group and order by their workflow group", () => {
  const doing = issue({ status: "Doing" });
  const qa = issue({ status: "Needs QA" });
  const todo = issue({ status: "Todo" });
  const shipped = issue({ status: "Shipped" });
  const all = [shipped, todo, qa, doing];
  const ctx = (over = {}) => ({ all, options: options(over), team: "Design", states: workflow });

  assert.deepEqual(groupIssues(all, ctx()).map((g) => g.key), ["Doing", "Needs QA", "Todo", "Shipped"]);
  assert.deepEqual(
    groupIssues(all, ctx({ group: "Status type" })).map((g) => g.key),
    ["Started", "Unstarted", "Completed"],
  );
  // A renamed done state still counts as completed.
  assert.equal(groupIssues(all, ctx({ completed: "Hidden" })).some((g) => g.key === "Shipped"), false);
  // Empty groups come from the workspace's states, not the built-in seven.
  const keys = groupIssues(all, ctx({ showEmptyGroups: true })).map((g) => g.key);
  assert.deepEqual(keys, ["Doing", "Needs QA", "Todo", "Backlog", "Shipped", "Canceled"]);
});

test("Active, Backlog and Reviews read renamed and custom states by group", () => {
  const doing = issue({ status: "Doing" });
  const qa = issue({
    status: "Needs QA",
    links: [{ kind: "PullRequest", label: "#10", url: "u10", state: "Open" }],
  });
  const shipped = issue({ status: "Shipped" });
  const all = [doing, qa, shipped];
  assert.deepEqual(issuesForView(all, "active", "Design", undefined, workflow), [doing, qa]);
  assert.deepEqual(issuesForView(all, "backlog", "Design", undefined, workflow), []);
  assert.equal(reviewEntries([qa], "review", "Avery Quinn", workflow)[0].group, "Ready to merge");
});

test("the Markdown and prompt copies name the state, not undefined", () => {
  const store = {
    teams: [{ name: "Design", key: "DSN" }],
    workflow_states: [{ name: "In Progress", group: "Started", rgb: [0, 0, 0], position: 2, default: false }],
    members: [],
  };
  const doing = issue({ number: 7, status: "In Progress" });
  const custom = issue({ number: 8, status: "Needs QA" });
  assert.match(issueMarkdown(doing, store), /^- Status: In Progress$/m);
  assert.match(issueMarkdown(custom, store), /^- Status: Needs QA$/m);
  assert.match(issuePrompt(doing, store), /^Status: In Progress · /m);
  assert.doesNotMatch(issueMarkdown(doing, store), /undefined/);
});

test("no grouping is one group, and the other groupings bucket correctly", () => {
  const a = issue({ priority: "Urgent", assignee: "Sam Rivera", project: "Docs", labels: ["Bug"] });
  const b = issue({ priority: "Low", assignee: null, project: "Docs", labels: [] });
  const all = [a, b];
  const none = groupIssues(all, { all, options: options({ group: "No grouping" }), team: "Design" });
  assert.equal(none.length, 1);
  assert.equal(none[0].key, "all");

  const byPriority = groupIssues(all, { all, options: options({ group: "Priority" }), team: "Design" });
  assert.deepEqual(byPriority.map((g) => g.key), ["Urgent", "Low"]);

  const byAssignee = groupIssues(all, { all, options: options({ group: "Assignee" }), team: "Design" });
  assert.deepEqual(byAssignee.map((g) => g.key), ["Sam Rivera", "Unassigned"]);

  const byLabel = groupIssues(all, { all, options: options({ group: "Label" }), team: "Design" });
  assert.deepEqual(byLabel.map((g) => g.key).sort(), ["Bug", "No label"]);
});

test("empty groups show only when asked", () => {
  const all = [issue({ status: "Todo" })];
  const off = groupIssues(all, { all, options: options(), team: "Design" });
  assert.equal(off.length, 1);
  const on = groupIssues(all, { all, options: options({ showEmptyGroups: true }), team: "Design" });
  assert.ok(on.length > 1);
  assert.ok(on.some((g) => g.count === 0));
});

test("ordering and completed options narrow the list", () => {
  const now = Math.floor(Date.now() / 86400000);
  const alpha = issue({ title: "Alpha", status: "Todo", updated: now });
  const beta = issue({ title: "Beta", status: "Todo", updated: now - 1 });
  const old = issue({ title: "Old", status: "Done", updated: now - 40 });
  const all = [beta, alpha, old];

  const byTitle = groupIssues(all, { all, options: options({ order: "Title" }), team: "Design" });
  assert.deepEqual(byTitle[0].rows.map((r) => r.issue.title), ["Alpha", "Beta"]);

  const hidden = groupIssues(all, { all, options: options({ completed: "Hidden" }), team: "Design" });
  assert.ok(hidden.every((g) => g.rows.every((r) => r.issue.status !== "Done")));

  const recent = groupIssues(all, { all, options: options({ completed: "Past week" }), team: "Design" });
  assert.ok(recent.every((g) => g.rows.every((r) => r.issue.number !== old.number)));
});

test("showSubIssues false leaves children out of the groups", () => {
  const parent = issue({ number: 1 });
  const child = issue({ number: 2, parent: 1 });
  const all = [parent, child];
  const shown = groupIssues(all, { all, options: options(), team: "Design" });
  const total = shown.reduce((n, g) => n + g.count, 0);
  assert.equal(total, 2);
  const hidden = groupIssues(all, { all, options: options({ showSubIssues: false }), team: "Design" });
  const kept = hidden.reduce((n, g) => n + g.count, 0);
  assert.equal(kept, 1);
});

test("rows nest children, dim the ancestors outside the group and lift orphans", () => {
  const parent = issue({ number: 1, status: "Todo" });
  const child = issue({ number: 2, parent: 1, status: "InProgress" });
  const orphan = issue({ number: 3, parent: 99, status: "Todo" });
  const all = [parent, child, orphan];

  const group = [child];
  const matching = buildRows(group, all, "Show matching");
  assert.deepEqual(
    matching.map((r) => [r.issue.number, r.depth, r.ancestor]),
    [
      [1, 0, true],
      [2, 1, false],
    ],
  );
  const hiddenAncestors = buildRows(group, all, "Hide");
  assert.deepEqual(
    hiddenAncestors.map((r) => [r.issue.number, r.depth, r.ancestor]),
    [[2, 0, false]],
  );

  const orphanRows = buildRows([orphan], all, "Show matching");
  assert.deepEqual(
    orphanRows.map((r) => [r.issue.number, r.depth]),
    [[3, 0]],
  );

  // A parent and child in the same group keep their indent.
  const together = buildRows([parent, child], all, "Show matching");
  assert.deepEqual(
    together.map((r) => [r.issue.number, r.depth]),
    [
      [1, 0],
      [2, 1],
    ],
  );
});

test("each view tab scopes the issues the way its name says", () => {
  const active = issue({
    status: "InProgress",
    team: "Design",
    assignee: "Avery Quinn",
    creator: "Sam Rivera",
    subscribers: ["Avery Quinn"],
  });
  const review = issue({ status: "InReview", team: "Design", creator: "Avery Quinn" });
  const backlog = issue({
    status: "Backlog",
    team: "Design",
    creator: "Sam Rivera",
    subscribers: ["Avery Quinn"],
  });
  const done = issue({ status: "Done", team: "Ops", assignee: "Sam Rivera" });
  const all = [active, review, backlog, done];

  const ids = (list) => list.map((i) => i.number).sort((a, b) => a - b);
  assert.deepEqual(ids(issuesForView(all, "active", "Design")), ids([active, review]));
  assert.deepEqual(ids(issuesForView(all, "backlog", "Design")), [backlog.number]);
  assert.deepEqual(ids(issuesForView(all, "all", "Design")), ids([active, review, backlog]));
  assert.deepEqual(ids(issuesForView(all, "assigned", "Design", "Avery Quinn")), [active.number]);
  assert.deepEqual(ids(issuesForView(all, "created", "Design", "Avery Quinn")), [review.number]);
  assert.deepEqual(
    ids(issuesForView(all, "subscribed", "Design", "Avery Quinn")),
    ids([active, backlog]),
  );
});

test("child progress counts direct and deep descendants and ignores deleted ones", () => {
  const root = issue({ number: 1 });
  const child = issue({ number: 2, parent: 1, status: "Done" });
  const grandchild = issue({ number: 3, parent: 2, status: "Done" });
  const gone = issue({ number: 4, parent: 1, deleted: true });
  const all = [root, child, grandchild, gone];
  assert.deepEqual(childProgress(root, all), { done: 2, total: 2 });
  assert.deepEqual(childProgress(child, all), { done: 1, total: 1 });
  assert.deepEqual(childProgress(grandchild, all), { done: 0, total: 0 });
});

test("issue neighbours step newest first and skip deleted issues", () => {
  const a = issue({ number: 1 });
  const b = issue({ number: 2 });
  const gone = issue({ number: 3, deleted: true });
  const d = issue({ number: 4 });
  const other = issue({ number: 5, team: "Other" });
  const store = { issues: [a, b, gone, d, other], projects: [] };

  const of = (n) => issueNeighbours(store, store.issues.find((i) => i.number === n));
  const middle = of(2);
  assert.equal(middle.total, 3, "only the three live Design issues count");
  assert.equal(middle.index, 1);
  assert.equal(middle.prev.number, 4, "previous is the newer issue");
  assert.equal(middle.next.number, 1, "next is the older issue, skipping the deleted 3");

  const newest = of(4);
  assert.equal(newest.prev, null);
  assert.equal(newest.next.number, 2);
  const oldest = of(1);
  assert.equal(oldest.next, null);
  assert.equal(oldest.prev.number, 2);

  const lonely = of(5);
  assert.equal(lonely.total, 1);
  assert.equal(lonely.prev, null);
  assert.equal(lonely.next, null);
});

test("issue neighbours follow the list the issue was opened from", () => {
  const a = issue({ number: 1 });
  const b = issue({ number: 2 });
  const gone = issue({ number: 3, deleted: true });
  const d = issue({ number: 4 });
  const other = issue({ number: 5, team: "Other" });
  const store = { issues: [a, b, gone, d, other], projects: [] };
  const of = (n, order) => issueNeighbours(store, store.issues.find((i) => i.number === n), order);

  // The list showed 2, 5, 3, 1, with 2 repeated as a parent's context row.
  const order = [2, 5, 3, 2, 1];
  const middle = of(5, order);
  assert.equal(middle.total, 3, "duplicates and deleted rows are dropped");
  assert.equal(middle.index, 1);
  assert.equal(middle.prev.number, 2);
  assert.equal(middle.next.number, 1, "next is the next row, across teams, skipping deleted 3");

  // An issue the list does not hold falls back to the team order.
  const outside = of(4, order);
  assert.equal(outside.total, 3);
  assert.equal(outside.next.number, 2);
});

test("isClosedStatus counts Done, Canceled, Duplicate and custom closed states", () => {
  assert.equal(isClosedStatus(undefined, "Done"), true);
  assert.equal(isClosedStatus(undefined, "Canceled"), true);
  assert.equal(isClosedStatus(undefined, "Duplicate"), true);
  assert.equal(isClosedStatus(undefined, "In Progress"), false);
  assert.equal(isClosedStatus(undefined, "Todo"), false);
  const states = [
    { name: "Shipped", group: "Completed", position: 0, rgb: [0, 0, 0], default: false },
    { name: "Parked", group: "Canceled", position: 1, rgb: [0, 0, 0], default: false },
    { name: "Doing", group: "Started", position: 2, rgb: [0, 0, 0], default: false },
  ];
  assert.equal(isClosedStatus(states, "Shipped"), true);
  assert.equal(isClosedStatus(states, "Parked"), true);
  assert.equal(isClosedStatus(states, "Doing"), false);
});

test("listedIssues leaves out triage, trashed and archived-project issues", () => {
  const issue = (number, extra) => ({ number, project: "A", deleted: false, triage: false, ...extra });
  const store = {
    projects: [{ name: "A", archived: false }, { name: "Old", archived: true }],
    issues: [issue(1), issue(2, { triage: true }), issue(3, { deleted: true }), issue(4, { project: "Old" })],
  };
  assert.deepEqual(listedIssues(store).map((i) => i.number), [1]);
});

test("a snoozed triage issue is away until its day", async () => {
  const { triageIssues } = await import("../src/selectors.ts");
  const issues = [
    { number: 1, triage: true, deleted: false },
    { number: 2, triage: true, deleted: false, snoozed_until: 11 },
    { number: 3, triage: true, deleted: false, snoozed_until: 10 },
  ];
  assert.deepEqual(triageIssues(issues, 10).map((i) => i.number), [3, 1]);
});

test("cyclesToSchedule keeps a current cycle and two upcoming", async () => {
  const { cyclesToSchedule } = await import("../src/selectors.ts");
  assert.deepEqual(cyclesToSchedule([], 0, 100), []);
  const first = cyclesToSchedule([], 2, 100);
  assert.deepEqual(first.map((c) => [c.start, c.end]), [[100, 113], [114, 127], [128, 141]]);
  assert.deepEqual(cyclesToSchedule(first, 2, 105), []);
  assert.deepEqual(cyclesToSchedule(first, 2, 114).map((c) => c.start), [142]);
});

test("a drop changes the grouped property and Manual keeps the dropped order", () => {
  const issue = { priority: "Low", status: "Todo", labels: ["a"], assignee: null, project: "P" };
  assert.deepEqual(groupDropPatch(undefined, "Priority", issue, { key: "High", status: null }), { priority: "High" });
  assert.equal(groupDropPatch(undefined, "Priority", issue, { key: "Low", status: null }), null);
  assert.deepEqual(groupDropPatch(undefined, "Label", issue, { key: "b", status: null }, "a"), { labels: ["b"] });
  assert.deepEqual(reordered([1, 2, 3], 3, 1), [3, 1, 2]);
  assert.deepEqual(reordered([1, 2, 3], 1, null), [2, 3, 1]);
  const list = [
    { number: 1, priority: "Urgent" },
    { number: 2, priority: "Low", sort_order: 0 },
    { number: 3, priority: "High" },
  ];
  assert.deepEqual(sortIssues(list, "Manual").map((i) => i.number), [2, 1, 3]);
  assert.deepEqual(sortIssues(list, "Priority").map((i) => i.number), [1, 3, 2]);
});
