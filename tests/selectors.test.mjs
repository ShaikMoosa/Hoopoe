// Selectors that the list leans on: filtering and the one-pass progress map.
// Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFilter,
  childProgress,
  childProgressMap,
  emptyFilter,
  filterActive,
  documentsForTab,
  draftPreview,
  filterFromView,
  groupDocumentsByMonth,
  issuesForSavedView,
  reviewEntries,
  sameFilter,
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
    team: "Design",
    creator: over.creator ?? "Avery Quinn",
    triage: over.triage ?? false,
    links: over.links ?? [],
    subscribers: [],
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
