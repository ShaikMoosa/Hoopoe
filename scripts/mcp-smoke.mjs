// Drives the real hoopoe-mcp binary over stdio, the way an MCP client would:
// initialize, list tools, create an issue, update it, comment, read it back,
// and check the store on disk. Runs against a throwaway workspace folder, so
// the person's own workspace is never touched.
import { spawn } from "node:child_process";
import readline from "node:readline";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(import.meta.dirname, "..");
const exe = path.join(
  root,
  "target",
  "debug",
  process.platform === "win32" ? "hoopoe-mcp.exe" : "hoopoe-mcp",
);
if (!fs.existsSync(exe)) {
  console.error(`Build the server first: cargo build -p hoopoe-mcp (missing ${exe})`);
  process.exit(1);
}

const local = fs.mkdtempSync(path.join(os.tmpdir(), "hoopoe-mcp-smoke-"));
const child = spawn(exe, [], {
  env: { ...process.env, LOCALAPPDATA: local, APPDATA: local },
  stdio: ["pipe", "pipe", "pipe"],
});
let stderr = "";
child.stderr.on("data", (chunk) => {
  stderr += chunk;
});

const pending = new Map();
let nextId = 1;
const lines = readline.createInterface({ input: child.stdout });
lines.on("line", (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    console.error("Server wrote something that is not JSON:", line);
    return;
  }
  if (message.id !== undefined && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});

function send(message) {
  child.stdin.write(`${JSON.stringify(message)}\n`);
}

function request(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for ${method}`));
    }, 15000);
    pending.set(id, (message) => {
      clearTimeout(timer);
      resolve(message);
    });
    send({ jsonrpc: "2.0", id, method, params });
  });
}

function notify(method, params) {
  send({ jsonrpc: "2.0", method, params });
}

async function call(name, args = {}) {
  const response = await request("tools/call", { name, arguments: args });
  if (response.error) {
    throw new Error(`${name}: protocol error ${JSON.stringify(response.error)}`);
  }
  const result = response.result;
  if (result.isError) {
    throw new Error(`${name}: ${result.content?.[0]?.text ?? "tool error"}`);
  }
  return result.structuredContent ?? JSON.parse(result.content[0].text);
}

async function toolError(name, args) {
  const response = await request("tools/call", { name, arguments: args });
  if (response.error) {
    return JSON.stringify(response.error);
  }
  if (!response.result.isError) {
    throw new Error(`${name}: expected a tool error`);
  }
  return response.result.content?.[0]?.text ?? "";
}

const pass = (line) => console.log(`PASS ${line}`);

try {
  const init = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "hoopoe-mcp-smoke", version: "1.0.0" },
  });
  assert.ok(init.result, `initialize failed: ${JSON.stringify(init.error ?? init)}`);
  notify("notifications/initialized");
  pass(`initialize (protocol ${init.result.protocolVersion})`);

  const tools = await request("tools/list", {});
  const names = tools.result.tools.map((tool) => tool.name).sort();
  for (const expected of [
    "workspace_info",
    "list_teams",
    "list_issues",
    "get_issue",
    "list_comments",
    "list_projects",
    "get_project",
    "list_cycles",
    "list_documents",
    "get_document",
    "search",
    "create_issue",
    "update_issue",
    "delete_issue",
    "restore_issue",
    "add_comment",
    "create_project",
    "update_project",
    "delete_project",
    "create_cycle",
    "update_cycle",
    "delete_cycle",
    "create_document",
    "update_document",
    "delete_document",
    "link_document",
    "unlink_document",
    "create_milestone",
    "update_milestone",
    "delete_milestone",
    "add_project_update",
    "add_project_resource",
    "remove_project_resource",
    "add_issue_relation",
    "remove_issue_relation",
    "add_issue_link",
    "remove_issue_link",
    "edit_comment",
    "delete_comment",
    "toggle_reaction",
    "list_project_labels",
    "save_project_label",
    "list_workflow_states",
    "add_workflow_state",
    "update_workflow_state",
    "delete_workflow_state",
    "list_initiatives",
    "create_initiative",
    "update_initiative",
    "delete_initiative",
    "add_project_to_initiative",
    "remove_project_from_initiative",
    "add_initiative_update",
  ]) {
    assert.ok(names.includes(expected), `tools/list is missing ${expected}`);
  }
  pass(`tools/list (${names.length} tools)`);

  const workspace = await call("workspace_info");
  assert.equal(workspace.workspace.length > 0, true);
  const team = workspace.teams[0];
  const projects = await call("list_projects");
  const project = projects.projects[0];
  pass(`reads (workspace ${workspace.workspace}, ${team.name}, ${project.name})`);

  const created = await call("create_issue", {
    title: "MCP smoke issue",
    description: "Created by the smoke test.",
    project: project.name,
    team: team.name,
  });
  assert.match(created.key, /^[A-Z]+-\d+$/, `unexpected key ${created.key}`);
  assert.equal(created.title, "MCP smoke issue");
  assert.equal(created.status, "Todo");
  assert.equal(created.priority, "No priority");
  pass(`create_issue (${created.key})`);

  const updated = await call("update_issue", {
    key: created.key,
    status: "In Progress",
    priority: "High",
    due: "2026-12-31",
    estimate: 3,
    assignee: "me",
  });
  assert.equal(updated.status, "In Progress");
  assert.equal(updated.priority, "High");
  assert.equal(updated.due, "2026-12-31");
  assert.equal(updated.estimate, 3);
  assert.ok(updated.assignee, "assignee was not set");
  pass(`update_issue (status, priority, due, estimate, assignee)`);

  const comment = await call("add_comment", {
    key: created.key,
    body: "Checked by the smoke test.",
  });
  assert.equal(comment.body, "Checked by the smoke test.");
  pass("add_comment");

  const readBack = await call("get_issue", { key: created.key });
  assert.equal(readBack.description, "Created by the smoke test.");
  assert.equal(readBack.comments.length, 1);
  assert.equal(readBack.comments[0].body, "Checked by the smoke test.");
  pass("get_issue (description and comment round-trip)");

  const filtered = await call("list_issues", { status: "In Progress" });
  assert.ok(filtered.issues.some((issue) => issue.key === created.key), "filter missed the issue");
  pass("list_issues (status filter)");

  const byPriority = await call("list_issues", { priority: "High" });
  assert.ok(byPriority.issues.some((issue) => issue.key === created.key), "priority filter missed it");
  pass("list_issues (priority filter)");

  const found = await call("search", { query: "smoke" });
  assert.ok(found.issues.some((issue) => issue.key === created.key), "search missed the issue");
  pass("search");

  const dummy = await call("create_project", {
    name: "Smoke project",
    key: "SMK",
    team: team.name,
    description: "Created by the smoke test.",
  });
  assert.equal(dummy.key, "SMK");
  assert.equal(dummy.issues, 0);
  pass(`create_project (${dummy.name})`);

  const renamedProject = await call("update_project", {
    name: "Smoke project",
    rename: "Smoke project renamed",
    status: "In Progress",
    lead: "me",
  });
  assert.equal(renamedProject.name, "Smoke project renamed");
  assert.equal(renamedProject.status, "In Progress");
  assert.ok(renamedProject.lead, "lead was not set");
  pass("update_project (rename, status, lead)");

  const deleted = await call("delete_project", { name: "Smoke project renamed" });
  assert.equal(deleted.name, "Smoke project renamed");
  pass(`delete_project (issues moved to ${deleted.issues_moved_to})`);

  const unknown = await toolError("get_issue", { key: "DSN-99999" });
  assert.ok(unknown.includes("99999"), `unexpected error text: ${unknown}`);
  const badStatus = await toolError("update_issue", {
    key: created.key,
    status: "Almost done",
  });
  assert.ok(badStatus.includes("Unknown status"), `unexpected error text: ${badStatus}`);
  pass("tool errors (unknown issue, unknown status)");

  const triaged = await call("create_issue", {
    title: "MCP smoke triaged issue",
    project: project.name,
    team: team.name,
    triage: true,
  });
  assert.equal(triaged.triage, true);
  const waiting = await call("list_issues", { triage: true });
  assert.ok(waiting.issues.some((issue) => issue.key === triaged.key), "triage: true missed it");
  const notWaiting = await call("list_issues", { triage: false });
  assert.ok(!notWaiting.issues.some((issue) => issue.key === triaged.key), "triage: false kept it");
  const accepted = await call("update_issue", { key: triaged.key, triage: false, status: "Todo" });
  assert.equal(accepted.triage, false);
  pass("triage (create, filter, leave)");

  const labeled = await call("update_issue", { key: created.key, labels: ["Bug"] });
  assert.deepEqual(labeled.labels, ["Bug"]);
  const unlabeled = await call("update_issue", { key: created.key, clear: ["labels"] });
  assert.deepEqual(unlabeled.labels, []);
  pass("update_issue (clear labels)");

  const child = await call("create_issue", {
    title: "MCP smoke child issue",
    project: project.name,
    team: team.name,
    parent: created.key,
  });
  const trash = await call("delete_issue", { key: created.key });
  assert.equal(trash.issues_deleted, 2, "the child should go with the parent");
  const hidden = await call("list_issues", { project: project.name });
  assert.ok(
    !hidden.issues.some((issue) => issue.key === created.key || issue.key === child.key),
    "deleted issues are out of the normal list",
  );
  const withDeleted = await call("list_issues", { project: project.name, include_deleted: true });
  const trashed = withDeleted.issues.filter(
    (issue) => issue.key === created.key || issue.key === child.key,
  );
  assert.equal(trashed.length, 2, "include_deleted should show the whole tree");
  assert.ok(trashed.every((issue) => issue.deleted), "the tree should be marked deleted");
  const commentErr = await toolError("add_comment", { key: created.key, body: "Too late" });
  assert.ok(commentErr.includes("is deleted"), `unexpected error text: ${commentErr}`);
  const restored = await call("restore_issue", { key: created.key });
  assert.equal(restored.deleted, false);
  const back = await call("list_issues", { project: project.name });
  assert.ok(back.issues.some((issue) => issue.key === child.key), "the child should come back");
  pass("delete_issue and restore_issue (with a sub-issue)");

  const unhealthy = await call("update_project", { name: project.name, health: "On track" });
  assert.ok(unhealthy.health, "health was not set");
  const healthy = await call("update_project", { name: project.name, health: null });
  assert.equal(healthy.health, null, "a null health should clear it");
  pass("update_project (null health clears it)");

  const cycle = await call("create_cycle", {
    name: "Smoke cycle",
    start: "2026-12-01",
    end: "2026-12-14",
  });
  assert.equal(cycle.name, "Smoke cycle");
  const scheduled = await call("update_issue", { key: created.key, cycle: "Smoke cycle" });
  assert.equal(scheduled.cycle, "Smoke cycle");
  const cycleEdited = await call("update_cycle", {
    name: "Smoke cycle",
    rename: "Smoke cycle renamed",
    closed: true,
  });
  assert.equal(cycleEdited.name, "Smoke cycle renamed");
  assert.equal(cycleEdited.closed, true);
  assert.equal(cycleEdited.issues, 1, "the issue should follow the rename");
  const cycleDeleted = await call("delete_cycle", { name: "Smoke cycle renamed" });
  assert.equal(cycleDeleted.issues_cleared, 1);
  const unscheduled = await call("get_issue", { key: created.key });
  assert.equal(unscheduled.cycle, null);
  pass("cycles (create, assign, rename, close, delete)");

  const document = await call("create_document", {
    title: "Smoke doc",
    body: "# Smoke doc",
    team: team.name,
  });
  assert.equal(document.title, "Smoke doc");
  const linkedDoc = await call("link_document", { document: document.id, key: created.key });
  assert.ok(linkedDoc.issues.includes(created.key), "the document should list the issue");
  const editedDoc = await call("update_document", {
    id: document.id,
    title: "Smoke doc v2",
    pinned: true,
    team: null,
  });
  assert.equal(editedDoc.title, "Smoke doc v2");
  assert.equal(editedDoc.team, null);
  const unlinkedDoc = await call("unlink_document", { document: document.id, key: created.key });
  assert.equal(unlinkedDoc.issues.length, 0);
  await call("delete_document", { id: document.id });
  const docErr = await toolError("get_document", { id: document.id });
  assert.ok(docErr.includes("no document"), `unexpected error text: ${docErr}`);
  pass("documents (create, link, edit, unlink, delete)");

  const milestone = await call("create_milestone", {
    project: project.name,
    name: "Smoke milestone",
    target: "2027-01-15",
  });
  assert.equal(milestone.target, "2027-01-15");
  const movedMilestone = await call("update_milestone", {
    project: project.name,
    name: "Smoke milestone",
    target: "2027-02-01",
  });
  assert.equal(movedMilestone.target, "2027-02-01");
  const withMilestone = await call("update_issue", {
    key: created.key,
    milestone: "Smoke milestone",
  });
  assert.equal(withMilestone.milestone, "Smoke milestone");
  await call("delete_milestone", { project: project.name, name: "Smoke milestone" });
  const stripped = await call("get_issue", { key: created.key });
  assert.equal(stripped.milestone, null, "a deleted milestone should leave the issue");
  pass("milestones (create, move, assign, delete)");

  const related = await call("add_issue_relation", {
    key: created.key,
    kind: "blocks",
    other: child.key,
  });
  assert.ok(
    related.relations.some((r) => r.kind === "Blocks" && r.issue === child.key),
    "the relation should be on the issue",
  );
  const backRelated = await call("get_issue", { key: child.key });
  assert.ok(
    backRelated.relations.some((r) => r.kind === "BlockedBy" && r.issue === created.key),
    "the other issue should say it back",
  );
  const unlinked = await call("remove_issue_relation", {
    key: created.key,
    kind: "blocks",
    other: child.key,
  });
  assert.equal(unlinked.relations.length, 0);
  pass("relations (blocks, reverse, remove)");

  const linked = await call("add_issue_link", {
    key: child.key,
    label: "PR #99",
    url: "https://example.com/pr/99",
    kind: "pull_request",
    state: "merged",
  });
  assert.ok(linked.links.some((l) => l.label === "PR #99"), "the link should be on the issue");
  assert.equal(linked.status, "Done", "a merged pull request should close the issue");
  const linkless = await call("remove_issue_link", { key: child.key, label: "PR #99" });
  assert.equal(linkless.links.length, 0);
  pass("issue links (add merged PR, remove)");

  const projectUpdate = await call("add_project_update", {
    project: project.name,
    body: "Smoke update",
    via: "smoke test",
  });
  assert.equal(projectUpdate.updates.at(-1).body, "Smoke update");
  const withResource = await call("add_project_resource", {
    project: project.name,
    label: "Smoke resource",
    url: "https://example.com",
  });
  assert.ok(withResource.resources.some((r) => r.label === "Smoke resource"));
  const withoutResource = await call("remove_project_resource", {
    project: project.name,
    label: "Smoke resource",
  });
  assert.ok(!withoutResource.resources.some((r) => r.label === "Smoke resource"));
  pass("project updates and resources");

  const toEdit = await call("add_comment", { key: child.key, body: "Draft comment" });
  assert.equal(toEdit.index, 0);
  const edited = await call("edit_comment", { key: child.key, index: 0, body: "Edited comment" });
  assert.equal(edited.body, "Edited comment");
  const comments = await call("list_comments", { key: child.key });
  assert.equal(comments.comments[0].body, "Edited comment");
  await call("delete_comment", { key: child.key, index: 0 });
  const after = await call("list_comments", { key: child.key });
  assert.equal(after.comments.length, 0);
  pass("comments (edit, delete)");

  const label = await call("save_project_label", { name: "Smoke label", rgb: [10, 20, 30] });
  assert.equal(label.name, "Smoke label");
  const labels = await call("list_project_labels");
  assert.ok(labels.labels.some((l) => l.name === "Smoke label"), "the label should be listed");
  const labelled = await call("create_project", {
    name: "Smoke labelled project",
    key: "SLP",
    team: team.name,
    labels: ["Smoke label"],
  });
  assert.deepEqual(labelled.labels, ["Smoke label"]);
  await call("delete_project", { name: "Smoke labelled project" });
  pass("project labels (create, list, apply)");

  const states = await call("list_workflow_states");
  assert.ok(states.workflow_states.some((w) => w.name === "Todo" && w.default), "Todo defaults");
  const qa = await call("add_workflow_state", { name: "QA", group: "started" });
  assert.equal(qa.group, "Started");
  const qaIssue = await call("create_issue", {
    title: "QA-state issue",
    project: project.name,
    team: team.name,
    status: "QA",
  });
  assert.equal(qaIssue.status, "QA");
  const renamed = await call("update_workflow_state", { name: "QA", rename: "Quality" });
  assert.equal(renamed.name, "Quality");
  await call("delete_workflow_state", { name: "Quality" });
  pass("workflow states (create, use on an issue, rename, delete)");

  const ini = await call("create_initiative", { name: "Smoke initiative", description: "d" });
  assert.equal(ini.name, "Smoke initiative");
  const withProject = await call("add_project_to_initiative", {
    initiative: "Smoke initiative",
    project: project.name,
  });
  assert.ok(withProject.projects.includes(project.name));
  const upd = await call("add_initiative_update", { initiative: "Smoke initiative", body: "hi" });
  assert.equal(upd.updates.at(-1).body, "hi");
  await call("delete_initiative", { initiative: "Smoke initiative" });
  pass("initiatives (create, add project, update, delete)");

  await call("add_comment", { key: child.key, body: "React to me" });
  const reacted = await call("toggle_reaction", { key: child.key, index: 0, emoji: "👍" });
  assert.equal(reacted.reactions[0].emoji, "👍");
  assert.equal(reacted.reactions[0].people.length, 1);
  const unreacted = await call("toggle_reaction", { key: child.key, index: 0, emoji: "👍" });
  assert.equal(unreacted.reactions.length, 0, "toggling the same emoji removes it");
  pass("comment reactions (toggle on and off)");

  const storeFile = path.join(local, "Hoopoe Workspace", "store.json");
  const store = JSON.parse(fs.readFileSync(storeFile, "utf8"));
  const stored = store.issues.find((issue) => issue.number === created.number);
  assert.ok(stored, "the issue is not in store.json");
  assert.equal(stored.status, "In Progress");
  assert.equal(stored.priority, "High");
  assert.equal(stored.comments.length, 1);
  pass("store.json on disk matches");

  console.log("mcp smoke: all checks passed");
} catch (error) {
  console.error("mcp smoke failed:", error.message);
  if (stderr.trim()) console.error("server stderr:\n" + stderr.trim());
  process.exitCode = 1;
} finally {
  child.kill();
  try {
    fs.rmSync(local, { recursive: true, force: true });
  } catch {}
}
