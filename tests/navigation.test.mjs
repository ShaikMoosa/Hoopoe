// The list order previous/next walks, and the tabs breadcrumbs open.
// Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import {
  listOrderFor,
  projectTab,
  projectsTab,
  rememberListOrder,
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
