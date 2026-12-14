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

  const storeFile = path.join(local, "Hoopoe Workspace", "store.json");
  const store = JSON.parse(fs.readFileSync(storeFile, "utf8"));
  const stored = store.issues.find((issue) => issue.number === created.number);
  assert.ok(stored, "the issue is not in store.json");
  assert.equal(stored.status, "InProgress");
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
