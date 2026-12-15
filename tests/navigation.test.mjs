// The list order previous/next walks, and the tabs breadcrumbs open.
// Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import {
  listOrderFor,
  openInSplitPatch,
  projectTab,
  projectsTab,
  rememberListOrder,
  startSplitPatch,
  teamIssuesTab,
} from "../src/navigation.ts";

test("each opened issue keeps the order of the list it came from", () => {
  // Split view: the left pane opened 101 from one list, the right pane 202
  // from another. Each walks its own list.
  rememberListOrder(101, [100, 101, 102, 101]);
  rememberListOrder(202, [202, 201]);
  assert.deepEqual(listOrderFor(101), [100, 101, 102], "duplicates are dropped");
  assert.deepEqual(listOrderFor(202), [202, 201]);
  assert.equal(listOrderFor(303), null, "an issue opened some other way has none");
});

test("only the most recent orders are kept", () => {
  for (let n = 1000; n < 1060; n += 1) rememberListOrder(n, [n]);
  assert.equal(listOrderFor(1000), null, "the oldest are forgotten");
  assert.deepEqual(listOrderFor(1059), [1059]);
});

test("crumb tabs share the sidebar's ids", () => {
  assert.equal(teamIssuesTab("Design").id, "issues:Design:all");
  assert.equal(projectsTab("Design").id, "projects:Design:");
  assert.equal(projectsTab(null).id, "projects::");
  const tab = projectTab({ name: "Font preview", team: "Design" });
  assert.equal(tab.id, "project:Font preview");
  assert.equal(tab.view, "overview");
});

const tab = (id) => ({ id, kind: "issues", team: "Design", target: null, view: "all", title: id });

test("the right pane opens things in its own tab, not the active one", () => {
  const ui = { tabs: [tab("list"), tab("projects")], active: 1, splitTab: "list" };
  const patch = openInSplitPatch(ui, tab("issue:8"));
  assert.deepEqual(
    patch.tabs.map((t) => t.id),
    ["issue:8", "projects"],
    "the pane's tab changes; the active tab stays",
  );
  assert.equal(patch.splitTab, "issue:8");
  assert.equal(patch.active, undefined, "the active tab is left alone");
});

test("the right pane shows a tab that is already open rather than opening it twice", () => {
  const ui = { tabs: [tab("a"), tab("b"), tab("c")], active: 0, splitTab: "b" };
  assert.deepEqual(openInSplitPatch(ui, tab("c")), { splitTab: "c" });
  assert.deepEqual(openInSplitPatch(ui, tab("a")), { splitTab: null }, "the left pane's tab closes the split");
  assert.equal(openInSplitPatch(ui, tab("b")), null, "its own tab changes nothing");
  assert.equal(openInSplitPatch({ ...ui, splitTab: null }, tab("c")), null, "no split, no change");
});

test("starting split view with one tab gives the right pane a copy of it", () => {
  const one = { tabs: [tab("list")], active: 0, splitTab: null };
  const patch = startSplitPatch(one);
  assert.deepEqual(patch.tabs.map((t) => t.id), ["list", "list:2"]);
  assert.equal(patch.splitTab, "list:2");
  assert.equal(patch.tabs[1].view, "all", "the copy shows the same screen");
  const again = startSplitPatch({ tabs: [tab("list"), tab("list:2")], active: 0, splitTab: null });
  assert.deepEqual(again, { splitTab: "list:2" }, "a second tab is used as it is");
  const taken = startSplitPatch({ tabs: [tab("x:2"), tab("x")], active: 1, splitTab: null });
  assert.deepEqual(taken, { splitTab: "x:2" }, "any other tab will do");
});
