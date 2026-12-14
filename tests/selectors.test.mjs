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
  filterFromView,
  issuesForSavedView,
  sameFilter,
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
    creator: "Avery Quinn",
    links: [],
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
