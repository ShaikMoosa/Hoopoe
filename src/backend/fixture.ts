import seed from "../../seed/workspace.json";
// Statuses are workflow state names; an old built-in id ("InProgress") from a
// file written before states were data reads as its name.
import { statusName } from "../selectors";
import type {
  Command,
  Issue,
  IssueEvent,
  IssueRelation,
  Notification,
  Project,
  SavedView,
  Snapshot,
} from "./types";

/**
 * The browser stand-in for the Rust core. It exists so a screen can be drawn
 * and measured without building the app. It applies the same commands, with
 * the same effect, as `crates/core/src/commands.rs`; the one difference is
 * that it keeps the workspace in memory rather than on disk.
 */

/** A seed written before some field existed still has to open, with the same
 *  defaults the core's serde defaults give it. */
function normalise(state: Snapshot): void {
  const { store, ui } = state;
  store.teams ??= [];
  store.cycles ??= [];
  store.milestones ??= [];
  store.notifications ??= [];
  store.label_groups ??= [];
  for (const t of store.teams) t.estimate_scale ??= "fibonacci";
  store.favourites ??= [];
  store.favourite_projects ??= [];
  store.favourite_views ??= [];
  store.inbox_seen ??= 0;
  store.views ??= [];
  store.last_deleted ??= null;
  store.workspace_description ??= "";
  store.documents ??= [];
  store.next_document ??= 1;
  store.drafts ??= [];
  store.next_draft ??= 1;
  store.templates ??= [];
  store.next_template = Math.max(
    store.next_template ?? 1,
    ...store.templates.map((t) => t.id + 1),
    1,
  );
  store.initiatives_enabled ??= false;
  store.initiative_update_schedule ??= "Weekly on Monday";
  store.setup_done ??= [];
  if (!store.project_statuses || store.project_statuses.length === 0) {
    store.project_statuses = [
      { name: "Backlog", group: "Backlog", rgb: [138, 143, 152] },
      { name: "Planned", group: "Planned", rgb: [94, 106, 210] },
      { name: "In Progress", group: "InProgress", rgb: [242, 201, 76] },
      { name: "Completed", group: "Completed", rgb: [94, 106, 210] },
      { name: "Canceled", group: "Canceled", rgb: [107, 107, 107] },
    ];
  }
  const legacyStatus: Record<string, string> = {
    InProgress: "In Progress",
    Planned: "Planned",
    Backlog: "Backlog",
    Completed: "Completed",
    Canceled: "Canceled",
  };
  for (const p of store.projects) {
    if (!store.project_statuses.some((s) => s.name === p.status)) {
      p.status = legacyStatus[p.status] ?? "Backlog";
    }
  }
  if (!store.workflow_states || store.workflow_states.length === 0) {
    store.workflow_states = defaultWorkflowStates();
  }
  for (const i of store.issues) {
    i.triage ??= false;
    i.remind ??= null;
    if (!store.workflow_states.some((w) => w.name === i.status)) {
      i.status = store.workflow_states.find((w) => w.default)?.name ?? "Todo";
    }
  }
  for (const n of store.notifications) n.to ??= "";
  for (const m of store.members) m.handle ??= "";
  for (const l of store.labels) {
    l.description ??= "";
    l.group ??= null;
    l.created ??= 0;
  }
  for (const v of store.views) {
    v.project ??= null;
    v.filter_assignee ??= null;
    v.filter_text ??= "";
    v.mine ??= false;
  }
  for (const c of store.cycles) c.closed ??= false;
  for (const n of store.notifications) {
    n.to ??= "";
    n.read ??= false;
    n.archived ??= false;
  }
  store.project_labels ??= [];
  store.custom_emojis ??= [];
  store.initiatives ??= [];
  for (const p of store.projects) {
    p.labels ??= [];
    p.initiative ??= null;
    p.team ??= "";
    p.status ??= "Backlog";
    p.health ??= null;
    p.priority ??= "None";
    p.members ??= [];
    p.resources ??= [];
    p.updates ??= [];
    p.archived ??= false;
  }
  for (const i of store.issues) {
    i.events ??= [];
    i.deleted ??= false;
    for (const c of i.comments) {
      c.attachment ??= null;
      c.reactions ??= [];
    }
    i.parent ??= null;
    i.cycle ??= null;
    i.milestone ??= null;
    i.team ??= "";
    i.creator ??= "";
    i.links ??= [];
    i.subscribers ??= [];
    i.relations ??= [];
    i.status_since ||= i.updated;
  }
  ui.sidebarOpen ??= true;
  ui.railOpen ??= true;
  ui.viewsTab ??= "issues";
  ui.foldedSubIssues ??= [];
  ui.sidebarHidden ??= [];
  ui.display ??= {};
  ui.displayDefaults ??= {};
  ui.filters ??= {};
  ui.defaultView ??= {};
  ui.inboxFilter ??= "all";
  ui.splitTab ??= null;
  // The window always has somewhere to go, as it does in the core.
  if (!ui.tabs || ui.tabs.length === 0) ui.tabs = defaultTabs(state);
  ui.active = Math.min(Math.max(ui.active ?? 0, 0), ui.tabs.length - 1);
}

/** One issues tab on the workspace's own first team. */
function defaultTabs(state: Snapshot) {
  const team = state.store.teams[0]?.name ?? null;
  const view = team ? "all" : "assigned";
  return [
    {
      id: `issues:${team ?? ""}:${view}`,
      kind: "issues" as const,
      team,
      target: null,
      view,
      title: team ? "All issues" : "Assigned",
    },
  ];
}

const today = () => Math.floor(Date.now() / 86400000);

/** The key the core would give a project, unique among the projects there. */
function projectKey(store: Snapshot["store"], name: string, raw: string): string {
  let key = raw.trim().toUpperCase();
  if (!key) {
    key = [...name]
      .filter((c) => /[\p{L}\p{N}]/u.test(c))
      .slice(0, 3)
      .join("")
      .toUpperCase();
    if (key.length < 2) key = "PRJ";
  }
  let bump = 2;
  while (store.projects.some((p) => p.key === key)) {
    key = [...key].slice(0, 2).join("") + bump;
    bump += 1;
  }
  return key;
}

/** True when `candidate` sits under `of` at any depth, guarded against a loop. */
function under(store: Snapshot["store"], candidate: number, of: number): boolean {
  const seen = new Set<number>();
  let current: number | null = candidate;
  while (current !== null) {
    if (current === of) return true;
    if (seen.has(current)) return false;
    seen.add(current);
    current = store.issues.find((i) => i.number === current)?.parent ?? null;
  }
  return false;
}


/** The seed workflow states, mirroring the core's built-in seven. */
function defaultWorkflowStates() {
  const builtins: [string, "Backlog" | "Unstarted" | "Started" | "Completed" | "Canceled", [number, number, number], boolean][] = [
    ["Backlog", "Backlog", [120, 122, 128], false],
    ["Todo", "Unstarted", [150, 152, 158], true],
    ["In Progress", "Started", [240, 186, 64], false],
    ["In Review", "Started", [90, 168, 230], false],
    ["Done", "Completed", [120, 110, 235], false],
    ["Canceled", "Canceled", [110, 112, 118], false],
    ["Duplicate", "Canceled", [110, 112, 118], false],
  ];
  return builtins.map(([name, group, rgb, isDefault], at) => ({
    name,
    group,
    rgb,
    position: at,
    default: isDefault,
  }));
}

const PRIORITY_LABEL: Record<string, string> = {
  None: "No priority",
  Urgent: "Urgent",
  High: "High",
  Medium: "Medium",
  Low: "Low",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayText(day: number): string {
  const d = new Date(day * 86400000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** The members a piece of text mentions, by `@handle` or `@Name`. A mention
 *  ends at a word boundary, so `@jo` does not match `x@johnson.com`. */
function mentions(store: Snapshot["store"], text: string): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  const hit = (token: string) => {
    if (token === "@") return false;
    let from = 0;
    while (true) {
      const at = lower.indexOf(token, from);
      if (at < 0) return false;
      const after = lower.slice(at + token.length);
      if (after === "" || !/^[\p{L}\p{N}]/u.test(after)) return true;
      from = at + token.length;
    }
  };
  for (const member of store.members) {
    const byHandle = member.handle !== "" && hit(`@${member.handle.toLowerCase()}`);
    const byName = hit(`@${member.name.toLowerCase()}`);
    if ((byHandle || byName) && !out.includes(member.name)) out.push(member.name);
  }
  return out;
}

/** Writes one notification for each recipient other than the actor. */
function notify(
  store: Snapshot["store"],
  kind: Notification["kind"],
  issue: number,
  actor: string,
  body: string,
  day: number,
  to: string[],
): void {
  for (const person of to) {
    if (person === actor) continue;
    const id = Math.max(0, ...store.notifications.map((n) => n.id)) + 1;
    store.notifications.push({ id, kind, issue, actor, body, day, to: person, read: false, archived: false });
  }
}

/** Records what an edit changed, so the activity block can say who did what. */
function recordEvents(
  store: Snapshot["store"],
  number: number,
  before: Issue,
  day: number,
  actor: string,
): void {
  const after = store.issues.find((i) => i.number === number);
  if (!after) return;
  const events: IssueEvent[] = [];
  const value = (v: string | null) => v ?? "No value";
  if (after.status !== before.status) {
    events.push({ kind: "Status", actor, day, from: statusName(before.status), to: statusName(after.status) });
  }
  if (after.assignee !== before.assignee) {
    events.push({ kind: "Assigned", actor, day, from: before.assignee ?? "No assignee", to: after.assignee ?? "No assignee" });
  }
  if (after.priority !== before.priority) {
    events.push({ kind: "Priority", actor, day, from: PRIORITY_LABEL[before.priority], to: PRIORITY_LABEL[after.priority] });
  }
  if (after.title !== before.title) {
    events.push({ kind: "Title", actor, day, from: before.title, to: after.title });
  }
  if (after.project !== before.project) {
    events.push({ kind: "Project", actor, day, from: before.project, to: after.project });
  }
  if (after.due !== before.due) {
    events.push({ kind: "Due", actor, day, from: before.due === null ? "No due date" : dayText(before.due), to: after.due === null ? "No due date" : dayText(after.due) });
  }
  if (after.estimate !== before.estimate) {
    events.push({ kind: "Estimate", actor, day, from: before.estimate === null ? "No estimate" : String(before.estimate), to: after.estimate === null ? "No estimate" : String(after.estimate) });
  }
  if (after.cycle !== before.cycle) {
    events.push({ kind: "Cycle", actor, day, from: value(before.cycle), to: value(after.cycle) });
  }
  if (after.milestone !== before.milestone) {
    events.push({ kind: "Milestone", actor, day, from: value(before.milestone), to: value(after.milestone) });
  }
  if (after.labels.join(",") !== before.labels.join(",")) {
    events.push({
      kind: "Labels",
      actor,
      day,
      from: before.labels.length === 0 ? "No labels" : before.labels.join(", "),
      to: after.labels.length === 0 ? "No labels" : after.labels.join(", "),
    });
  }
  after.events.push(...events.map((e) => ({ ...e, seq: takeSeq(store) })));
}

/** The next event or comment sequence number, as `Store::take_seq` in the
 *  core: later things get larger numbers, so a day's activity has an order. */
function takeSeq(store: Snapshot["store"]): number {
  store.seq = (store.seq ?? 0) + 1;
  return store.seq;
}

/** Applies one patch to one issue: guards the parent, records the change and
 *  tells whoever follows the issue. */
/** Changes a document's body, keeping the last 20 it replaced. */
function replaceBody(
  doc: Snapshot["store"]["documents"][number],
  body: string,
  me: string,
  day: number,
): void {
  if (body === doc.body) return;
  if (doc.body.trim()) {
    doc.versions = [...(doc.versions ?? []), { body: doc.body, author: me, day }].slice(-20);
  }
  doc.body = body;
}

function applyPatchTo(
  store: Snapshot["store"],
  number: number,
  patch: Partial<Issue>,
  actor: string,
  day: number,
): void {
  const issue = store.issues.find((i) => i.number === number);
  if (!issue) return;
  const before = structuredClone(issue) as Issue;
  if (patch.title != null) issue.title = patch.title;
  if (patch.description != null) issue.description = patch.description;
  if (patch.status != null && issue.status !== patch.status) {
    issue.status = patch.status;
    issue.status_since = day;
  }
  if (patch.priority != null) issue.priority = patch.priority;
  if (patch.assignee !== undefined) issue.assignee = patch.assignee;
  if (patch.labels != null) issue.labels = patch.labels;
  if (patch.project != null) issue.project = patch.project;
  if (patch.due !== undefined) issue.due = patch.due;
  if (patch.estimate !== undefined) issue.estimate = patch.estimate;
  if (patch.parent !== undefined) {
    const parent = patch.parent;
    const loop =
      parent !== null &&
      (parent === issue.number ||
        !store.issues.some((i) => i.number === parent) ||
        under(store, parent, issue.number));
    if (!loop) issue.parent = parent;
  }
  if (patch.cycle !== undefined) issue.cycle = patch.cycle;
  if (patch.milestone !== undefined) issue.milestone = patch.milestone;
  if (patch.team != null) issue.team = patch.team;
  if (patch.triage !== undefined) issue.triage = patch.triage;
  if (patch.remind !== undefined) issue.remind = patch.remind;
  if (patch.snoozed_until !== undefined) issue.snoozed_until = patch.snoozed_until;
  issue.updated = day;
  recordEvents(store, number, before, day, actor);
  if (issue.status !== before.status) {
    notify(store, "StatusChange", number, actor, `from ${statusName(before.status)} to ${statusName(issue.status)}`, day, issue.subscribers);
  }
  if (issue.assignee !== before.assignee && issue.assignee) {
    notify(store, "Assigned", number, actor, "", day, [issue.assignee]);
  }
  if (issue.description !== before.description) {
    const already = mentions(store, before.description);
    const fresh = mentions(store, issue.description).filter((m) => !already.includes(m));
    notify(store, "Mention", number, actor, "mentioned you in the description", day, fresh);
  }
}

/** Renames a project, moving its issues, milestones and pinned views. */
function renameProject(store: Snapshot["store"], old: string, next: string): void {
  const name = next.trim();
  if (!name || name === old || store.projects.some((p) => p.name === name)) return;
  const project = store.projects.find((p) => p.name === old);
  if (!project) return;
  project.name = name;
  for (const i of store.issues) if (i.project === old) i.project = name;
  for (const v of store.views) if (v.project === old) v.project = name;
  for (const m of store.milestones) if (m.project === old) m.project = name;
  store.favourite_projects = store.favourite_projects.map((p) => (p === old ? name : p));
}

/** Renames a label, moving it on the issues and views that use it. */
function renameLabel(store: Snapshot["store"], old: string, next: string): void {
  const name = next.trim();
  if (!name || name === old || store.labels.some((l) => l.name === name)) return;
  const label = store.labels.find((l) => l.name === old);
  if (!label) return;
  label.name = name;
  for (const i of store.issues) i.labels = i.labels.map((n) => (n === old ? name : n));
  for (const v of store.views) if (v.filter_label === old) v.filter_label = name;
}

/** Adds a view, rejecting an empty or already used name. */
function addView(store: Snapshot["store"], view: SavedView): void {
  const name = view.name.trim();
  if (!name || store.views.some((v) => v.name === name)) return;
  store.views.push({ ...view, name });
}

/** `?issues=1000` fills the browser stand-in with a large workspace, so the
 *  list can be measured against the size a real one reaches. */
function growWorkspace(state: Snapshot, count: number): void {
  const base = state.store.issues.filter((i) => !i.deleted);
  if (base.length === 0) return;
  let number = state.store.next_number;
  let k = 0;
  while (state.store.issues.length < count) {
    const source = base[k % base.length];
    state.store.issues.push({
      ...structuredClone(source),
      number,
      title: `${source.title} #${k + 1}`,
      parent: null,
      comments: [],
      events: [],
      relations: [],
    });
    number += 1;
    k += 1;
  }
  state.store.next_number = number;
}

export function fixtureBackend() {
  const state = structuredClone(seed) as unknown as Snapshot;
  normalise(state);
  if (typeof window !== "undefined") {
    const wanted = Number(new URLSearchParams(window.location.search).get("issues") ?? "0");
    if (Number.isFinite(wanted) && wanted > state.store.issues.length) {
      growWorkspace(state, wanted);
    }
  }

  const clone = () => structuredClone(state) as Snapshot;

  return {
    async snapshot(): Promise<Snapshot> {
      return clone();
    },

    async mutate(command: Command): Promise<Snapshot> {
      const { store, ui } = state;
      const now = today();
      switch (command.type) {
        case "SetUi": {
          const patch = command.patch;
          if (patch.tabs !== undefined) ui.tabs = patch.tabs;
          if (patch.active !== undefined) ui.active = patch.active;
          if (patch.sidebarOpen !== undefined) ui.sidebarOpen = patch.sidebarOpen;
          if (patch.railOpen !== undefined) ui.railOpen = patch.railOpen;
          if (patch.viewsTab !== undefined) ui.viewsTab = patch.viewsTab;
          if (patch.foldedSubIssues !== undefined) ui.foldedSubIssues = patch.foldedSubIssues;
          if (patch.sidebarHidden !== undefined) ui.sidebarHidden = patch.sidebarHidden;
          if (patch.display !== undefined) ui.display = patch.display;
          if (patch.displayDefaults !== undefined) ui.displayDefaults = patch.displayDefaults;
          if (patch.filters !== undefined) ui.filters = patch.filters;
          if (patch.defaultView !== undefined) ui.defaultView = patch.defaultView;
          if (patch.inboxFilter !== undefined) ui.inboxFilter = patch.inboxFilter;
          if (patch.splitTab !== undefined) ui.splitTab = patch.splitTab;
          break;
        }

        case "UpdateIssue": {
          applyPatchTo(store, command.number, command.patch, store.me, now);
          break;
        }

        case "UpdateIssues": {
          for (const number of command.numbers) {
            const patch: Partial<Issue> = { ...command.patch };
            if ((command.labels_add ?? []).length > 0) {
              const labels = [...(store.issues.find((i) => i.number === number)?.labels ?? [])];
              for (const label of command.labels_add ?? []) {
                if (!labels.includes(label)) labels.push(label);
              }
              patch.labels = labels;
            }
            applyPatchTo(store, number, patch, store.me, now);
          }
          break;
        }

        case "CreateIssue": {
          const number = store.next_number++;
          const parent =
            command.parent !== null && store.issues.some((i) => i.number === command.parent)
              ? command.parent
              : null;
          const issue: Issue = {
            number,
            title: command.title,
            description: command.description,
            status: command.status,
            priority: command.priority,
            assignee: command.assignee,
            labels: command.labels,
            project: command.project,
            due: null,
            estimate: null,
            created: now,
            updated: now,
            comments: [],
            parent,
            cycle: null,
            milestone: null,
            team: command.team,
            triage: command.triage ?? false,
            remind: null,
            creator: store.me,
            links: [],
            subscribers: [store.me],
            relations: [],
            status_since: now,
            events: [
              { kind: "Created", actor: store.me, day: now, seq: takeSeq(store), from: null, to: null },
            ],
            deleted: false,
          };
          if (command.attachment) {
            issue.comments.push({
              author: store.me,
              body: "",
              day: now,
              seq: takeSeq(store),
              attachment: command.attachment,
              reactions: [],
            });
          }
          store.issues.unshift(issue);
          break;
        }

        case "ReorderIssues": {
          command.numbers.forEach((n, position) => {
            const issue = store.issues.find((i) => i.number === n);
            if (issue) issue.sort_order = position;
          });
          break;
        }

        case "DeleteIssue": {
          const tree = new Set<number>([command.number]);
          let grew = true;
          while (grew) {
            grew = false;
            for (const i of store.issues) {
              if (i.parent !== null && tree.has(i.parent) && !tree.has(i.number)) {
                tree.add(i.number);
                grew = true;
              }
            }
          }
          let gone = 0;
          for (const i of store.issues) {
            if (tree.has(i.number) && !i.deleted) {
              i.deleted = true;
              gone += 1;
            }
          }
          if (gone > 0) store.last_deleted = command.number;
          break;
        }

        case "RestoreIssue": {
          const tree = new Set<number>([command.number]);
          let grew = true;
          while (grew) {
            grew = false;
            for (const i of store.issues) {
              if (i.parent !== null && tree.has(i.parent) && !tree.has(i.number)) {
                tree.add(i.number);
                grew = true;
              }
            }
          }
          let back = 0;
          for (const i of store.issues) {
            if (tree.has(i.number) && i.deleted) {
              i.deleted = false;
              back += 1;
            }
          }
          if (back > 0) {
            const issue = store.issues.find((i) => i.number === command.number);
            issue?.events.push({
              kind: "Restored",
              actor: store.me,
              day: now,
              seq: takeSeq(store),
              from: null,
              to: null,
            });
            if (store.last_deleted === command.number) store.last_deleted = null;
          }
          break;
        }

        case "SetIssueSubscribers": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) issue.subscribers = command.subscribers;
          break;
        }

        case "UpdateTeam": {
          const team = store.teams.find((t) => t.name === command.name);
          if (team && command.estimate_scale) team.estimate_scale = command.estimate_scale;
          break;
        }

        case "CreateTeam": {
          const name = command.name.trim();
          const key = command.key.trim().toUpperCase();
          const free =
            name !== "" &&
            key !== "" &&
            !store.teams.some((t) => t.name === name || t.key === key);
          if (free) {
            store.teams.push({
              name,
              key,
              rgb: command.rgb ?? [124, 108, 255],
              estimate_scale: "fibonacci",
            });
          }
          break;
        }

        case "AddRelation": {
          if (command.number === command.other) break;
          const a = store.issues.find((i) => i.number === command.number);
          const b = store.issues.find((i) => i.number === command.other);
          if (!a || !b) break;
          if (!a.relations.some((r) => r.kind === command.kind && r.other === command.other)) {
            a.relations.push({ kind: command.kind, other: command.other });
          }
          const reverse: IssueRelation["kind"] | null =
            command.kind === "Blocks"
              ? "BlockedBy"
              : command.kind === "BlockedBy"
                ? "Blocks"
                : command.kind === "Related"
                  ? "Related"
                  : null;
          if (reverse && !b.relations.some((r) => r.kind === reverse && r.other === command.number)) {
            b.relations.push({ kind: reverse, other: command.number });
          }
          if (command.kind === "DuplicateOf" && a.status !== "Duplicate") {
            applyPatchTo(store, command.number, { status: "Duplicate" }, store.me, now);
          }
          break;
        }

        case "RemoveRelation": {
          const a = store.issues.find((i) => i.number === command.number);
          if (a) {
            a.relations = a.relations.filter(
              (r) => !(r.kind === command.kind && r.other === command.other),
            );
          }
          const reverse: IssueRelation["kind"] | null =
            command.kind === "Blocks"
              ? "BlockedBy"
              : command.kind === "BlockedBy"
                ? "Blocks"
                : command.kind === "Related"
                  ? "Related"
                  : null;
          const b = reverse
            ? store.issues.find((i) => i.number === command.other)
            : undefined;
          if (reverse && b) {
            b.relations = b.relations.filter(
              (r) => !(r.kind === reverse && r.other === command.number),
            );
          }
          break;
        }

        case "AddIssueLink": {
          const issue = store.issues.find((i) => i.number === command.number);
          const label = command.link.label.trim();
          if (issue && label !== "" && !issue.links.some((l) => l.label === label)) {
            issue.links.push({ ...command.link, label, url: command.link.url.trim() });
            // A merged pull request closes its issue, unless it was already
            // finished another way.
            const merged = command.link.kind === "PullRequest" && command.link.state === "Merged";
            const finished = ["Done", "Canceled", "Duplicate"].includes(issue.status);
            if (merged && !finished) {
              applyPatchTo(store, command.number, { status: "Done" }, store.me, now);
            }
          }
          break;
        }

        case "RemoveIssueLink": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) issue.links = issue.links.filter((l) => l.label !== command.label);
          break;
        }

        case "CreateMilestone": {
          const name = command.name.trim();
          const free =
            name !== "" &&
            store.projects.some((p) => p.name === command.project) &&
            !store.milestones.some((m) => m.project === command.project && m.name === name);
          if (free) {
            store.milestones.push({ name, project: command.project, target: command.target ?? null });
          }
          break;
        }

        case "UpdateMilestone": {
          const m = store.milestones.find(
            (m) => m.project === command.project && m.name === command.name,
          );
          if (m) m.target = command.target ?? null;
          break;
        }

        case "DeleteMilestone": {
          store.milestones = store.milestones.filter(
            (m) => !(m.project === command.project && m.name === command.name),
          );
          for (const i of store.issues) {
            if (i.project === command.project && i.milestone === command.name) i.milestone = null;
          }
          break;
        }

        case "AddComment": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            issue.comments.push({
              author: store.me,
              body: command.body,
              day: now,
              seq: takeSeq(store),
              attachment: command.attachment ?? null,
              reactions: [],
            });
            issue.updated = now;
            issue.snoozed_until = null;
            const mentioned = mentions(store, command.body);
            const commentTo = issue.subscribers.filter((s) => !mentioned.includes(s));
            notify(store, "Comment", command.number, store.me, command.body, now, commentTo);
            notify(store, "Mention", command.number, store.me, command.body, now, mentioned);
          }
          break;
        }

        case "SetIssueSubscribed": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            const mine = issue.subscribers.filter((s) => s !== store.me);
            issue.subscribers = command.subscribed ? [...mine, store.me] : mine;
          }
          break;
        }

        case "SetIssueFavourite": {
          store.favourites = store.favourites.filter((n) => n !== command.number);
          if (
            command.favourite &&
            store.issues.some((i) => i.number === command.number && !i.deleted)
          ) {
            store.favourites.push(command.number);
          }
          break;
        }

        case "UpdateProject": {
          const project = store.projects.find((p) => p.name === command.name);
          if (project) {
            const p = command.patch;
            if (p.description !== undefined) project.description = p.description;
            if (p.lead !== undefined) project.lead = p.lead;
            if (p.target !== undefined) project.target = p.target;
            if (p.start !== undefined) project.start = p.start;
            if (p.status !== undefined) project.status = p.status;
            if (p.health !== undefined) project.health = p.health;
            if (p.priority !== undefined) project.priority = p.priority;
            if (p.members !== undefined) project.members = p.members;
            if (p.archived !== undefined) project.archived = p.archived;
          }
          if (command.patch.name) renameProject(store, command.name, command.patch.name);
          break;
        }

        case "AddProjectUpdate": {
          const project = store.projects.find((p) => p.name === command.project);
          if (project) {
            project.updates.push({
              author: store.me,
              body: command.body,
              day: now,
              via: command.via,
            });
          }
          break;
        }

        case "AddProjectResource": {
          const project = store.projects.find((p) => p.name === command.project);
          const label = command.label.trim();
          if (project && label && !project.resources.some((r) => r.label === label)) {
            project.resources.push({ label, url: command.url.trim() });
          }
          break;
        }

        case "RemoveProjectResource": {
          const project = store.projects.find((p) => p.name === command.project);
          if (project) {
            project.resources = project.resources.filter((r) => r.label !== command.label);
          }
          break;
        }

        case "CreateProject": {
          const name = command.name.trim();
          if (name && !store.projects.some((p) => p.name === name)) {
            const project: Project = {
              name,
              key: projectKey(store, name, command.key),
              description: command.description,
              rgb: [124, 108, 255],
              lead: command.lead ?? store.me,
              start: command.start ?? now,
              target: command.target ?? now + 30,
              team: command.team,
              status: "Planned",
              health: null,
              priority: "None",
              members: [store.me],
              resources: [],
              updates: [],
              archived: false,
              labels: [],
              initiative: null,
            };
            store.projects.push(project);
          }
          break;
        }

        case "DeleteProject": {
          const at = store.projects.findIndex((p) => p.name === command.name);
          if (at < 0 || store.projects.length <= 1) break;
          const fallback = store.projects.find((p) => p.name !== command.name)?.name ?? "";
          store.projects.splice(at, 1);
          // Milestones belong to a project, so they go with it, and an issue
          // that named one loses it rather than pointing at something gone.
          const gone = store.milestones.filter((m) => m.project === command.name).map((m) => m.name);
          store.milestones = store.milestones.filter((m) => m.project !== command.name);
          for (const i of store.issues) {
            if (i.project === command.name) i.project = fallback;
            if (i.milestone !== null && gone.includes(i.milestone)) i.milestone = null;
          }
          const goneViews = store.views
            .filter((v) => v.project === command.name)
            .map((v) => v.name);
          store.views = store.views.filter((v) => v.project !== command.name);
          store.favourite_views = store.favourite_views.filter((v) => !goneViews.includes(v));
          store.favourite_projects = store.favourite_projects.filter((p) => p !== command.name);
          break;
        }

        case "AddLabel": {
          const name = command.name.trim();
          if (name && !store.labels.some((l) => l.name === name)) {
            store.labels.push({
              name,
              rgb: command.rgb,
              description: command.description,
              group: command.group,
              created: now,
            });
          }
          break;
        }

        case "UpdateLabel": {
          const label = store.labels.find((l) => l.name === command.name);
          if (label) {
            if (command.patch.description !== undefined) label.description = command.patch.description;
            if (command.patch.group !== undefined) label.group = command.patch.group;
            if (command.patch.rgb) label.rgb = command.patch.rgb;
          }
          if (command.patch.name) renameLabel(store, command.name, command.patch.name);
          break;
        }

        case "AddLabelGroup": {
          const name = command.name.trim();
          if (name && !store.label_groups.includes(name)) store.label_groups.push(name);
          break;
        }

        case "RemoveLabelGroup": {
          store.label_groups = store.label_groups.filter((g) => g !== command.name);
          for (const l of store.labels) if (l.group === command.name) l.group = null;
          break;
        }

        case "AddProjectLabel": {
          const name = command.name.trim();
          if (name && !store.project_labels.some((l) => l.name === name)) {
            store.project_labels.push({
              name,
              rgb: command.rgb ?? [124, 108, 255],
              description: "",
              group: null,
              created: now,
            });
          }
          break;
        }

        case "AddCustomEmoji": {
          const name = command.name.trim();
          const glyph = command.glyph.trim();
          if (name && glyph && !store.custom_emojis.some((e) => e.name === name)) {
            store.custom_emojis.push({ name, glyph });
          }
          break;
        }

        case "DeleteCustomEmoji": {
          store.custom_emojis = store.custom_emojis.filter((e) => e.name !== command.name);
          break;
        }

        case "DeleteProjectLabel": {
          store.project_labels = store.project_labels.filter((l) => l.name !== command.name);
          for (const p of store.projects) p.labels = p.labels.filter((l) => l !== command.name);
          break;
        }

        case "DeleteLabel": {
          store.labels = store.labels.filter((l) => l.name !== command.name);
          for (const i of store.issues) i.labels = i.labels.filter((n) => n !== command.name);
          for (const v of store.views) if (v.filter_label === command.name) v.filter_label = null;
          break;
        }

        case "UpdateWorkspace": {
          const name = command.name.trim();
          if (name) store.workspace = name;
          store.workspace_description = command.description ?? "";
          break;
        }

        case "AddMember": {
          const name = command.name.trim();
          if (name && !store.members.some((m) => m.name === name)) {
            const initials = name
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => w[0])
              .slice(0, 2)
              .join("")
              .toUpperCase();
            const RGB: [number, number, number][] = [
              [94, 106, 210],
              [226, 62, 130],
              [76, 183, 130],
              [242, 201, 76],
              [163, 113, 247],
              [2, 184, 204],
            ];
            const handle =
              command.handle?.trim() ||
              (name.split(/\s+/)[0] ?? "member").toLowerCase();
            store.members.push({ name, initials, rgb: RGB[store.members.length % RGB.length], handle });
          }
          break;
        }

        case "RemoveMember": {
          if (command.name !== store.me && store.members.some((m) => m.name === command.name)) {
            store.members = store.members.filter((m) => m.name !== command.name);
            for (const i of store.issues) {
              if (i.assignee === command.name) i.assignee = null;
              i.subscribers = i.subscribers.filter((s) => s !== command.name);
            }
            for (const p of store.projects) {
              p.members = p.members.filter((m) => m !== command.name);
              if (p.lead === command.name) p.lead = null;
            }
          }
          break;
        }

        case "DeleteTeam": {
          if (store.teams.length > 1 && store.teams.some((t) => t.name === command.name)) {
            const fallback = store.teams.find((t) => t.name !== command.name)?.name ?? "";
            store.teams = store.teams.filter((t) => t.name !== command.name);
            for (const i of store.issues) if (i.team === command.name) i.team = fallback;
            for (const p of store.projects) if (p.team === command.name) p.team = fallback;
            for (const d of store.documents) if (d.team === command.name) d.team = fallback;
          }
          break;
        }

        case "AddDocumentComment": {
          const doc = store.documents.find((d) => d.id === command.id);
          const body = command.body.trim();
          if (doc && body) {
            (doc.comments ??= []).push({ author: store.me, body, quote: command.quote, day: now, resolved: false });
          }
          break;
        }

        case "ResolveDocumentComment": {
          const comment = store.documents.find((d) => d.id === command.id)?.comments?.[command.index];
          if (comment) comment.resolved = command.resolved;
          break;
        }

        case "RestoreDocumentVersion": {
          const doc = store.documents.find((d) => d.id === command.id);
          const old = doc?.versions?.[command.index];
          if (doc && old) {
            replaceBody(doc, old.body, store.me, now);
            doc.updated = now;
          }
          break;
        }

        case "CreateDocument": {
          const title = command.title.trim();
          if (title) {
            const id = store.next_document || 1;
            store.next_document = id + 1;
            store.documents.push({
              id,
              title,
              body: command.body ?? "",
              author: store.me,
              created: now,
              updated: now,
              pinned: false,
              team:
                command.team && store.teams.some((t) => t.name === command.team)
                  ? command.team
                  : null,
              issues: [],
            });
          }
          break;
        }

        case "UpdateDocument": {
          const doc = store.documents.find((d) => d.id === command.id);
          if (!doc) break;
          const patch = command.patch;
          if (patch.title != null && patch.title.trim() && patch.title.trim() !== doc.title) {
            const old = doc.title;
            doc.title = patch.title.trim();
            const url = `hoopoe://document/${command.id}`;
            for (const i of store.issues) {
              for (const l of i.links) {
                if (l.url === url && l.label === old) l.label = doc.title;
              }
            }
          }
          if (patch.body != null) replaceBody(doc, patch.body, store.me, now);
          if (patch.pinned != null) doc.pinned = patch.pinned;
          if (patch.team !== undefined) {
            doc.team =
              patch.team && store.teams.some((t) => t.name === patch.team) ? patch.team : null;
          }
          doc.updated = now;
          break;
        }

        case "DeleteDocument": {
          store.documents = store.documents.filter((d) => d.id !== command.id);
          const url = `hoopoe://document/${command.id}`;
          for (const i of store.issues) i.links = i.links.filter((l) => l.url !== url);
          break;
        }

        case "LinkDocument": {
          const doc = store.documents.find((d) => d.id === command.document);
          const issue = store.issues.find((i) => i.number === command.number);
          if (!doc || !issue) break;
          if (!doc.issues.includes(command.number)) doc.issues.push(command.number);
          const url = `hoopoe://document/${command.document}`;
          if (!issue.links.some((l) => l.url === url)) {
            issue.links.push({ kind: "Document", label: doc.title, url, state: null });
          }
          doc.updated = now;
          break;
        }

        case "UnlinkDocument": {
          const doc = store.documents.find((d) => d.id === command.document);
          if (doc) doc.issues = doc.issues.filter((n) => n !== command.number);
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            issue.links = issue.links.filter(
              (l) => l.url !== `hoopoe://document/${command.document}`,
            );
          }
          break;
        }

        case "SaveDraft": {
          const title = command.title.trim();
          if (title || (command.description ?? "").trim()) {
            const id = store.next_draft || 1;
            store.next_draft = id + 1;
            const parent =
              command.parent != null && store.issues.some((i) => i.number === command.parent)
                ? command.parent
                : null;
            store.drafts.push({
              id,
              title,
              description: command.description ?? "",
              project: command.project ?? "",
              team: command.team ?? "",
              labels: command.labels ?? [],
              parent,
              day: now,
            });
          }
          break;
        }

        case "DeleteDraft": {
          store.drafts = store.drafts.filter((d) => d.id !== command.id);
          break;
        }

        case "SaveTemplate": {
          const name = command.name.trim();
          const taken = store.templates.some((t) => t.name === name && t.id !== command.id);
          if (name && !taken) {
            const existing = command.id != null
              ? store.templates.find((t) => t.id === command.id)
              : undefined;
            if (existing) {
              // An update only changes the fields it names.
              existing.name = name;
              if (command.title !== undefined) existing.title = command.title ?? "";
              if (command.description !== undefined) {
                existing.description = command.description ?? "";
              }
              if (command.project !== undefined) existing.project = command.project ?? null;
              if (command.team !== undefined) existing.team = command.team ?? null;
              if (command.status !== undefined) existing.status = command.status ?? null;
              if (command.priority !== undefined) existing.priority = command.priority ?? null;
              if (command.labels !== undefined) existing.labels = command.labels;
              if (command.assignee !== undefined) existing.assignee = command.assignee ?? null;
            } else {
              const id = store.next_template || 1;
              store.next_template = id + 1;
              store.templates.push({
                id,
                name,
                title: command.title ?? "",
                description: command.description ?? "",
                project: command.project ?? null,
                team: command.team ?? null,
                status: command.status ?? null,
                priority: command.priority ?? null,
                labels: command.labels ?? [],
                assignee: command.assignee ?? null,
              });
            }
          }
          break;
        }

        case "DeleteTemplate": {
          store.templates = store.templates.filter((t) => t.id !== command.id);
          break;
        }

        case "AddProjectStatus": {
          const name = command.name.trim();
          if (name && !store.project_statuses.some((s) => s.name === name)) {
            const fallback: Record<string, [number, number, number]> = {
              Backlog: [138, 143, 152],
              Planned: [94, 106, 210],
              InProgress: [242, 201, 76],
              Completed: [94, 106, 210],
              Canceled: [107, 107, 107],
            };
            store.project_statuses.push({
              name,
              group: command.group,
              rgb: command.rgb ?? fallback[command.group] ?? [138, 143, 152],
            });
          }
          break;
        }

        case "UpdateProjectStatus": {
          const status = store.project_statuses.find((s) => s.name === command.name);
          if (!status) break;
          if (command.patch.rgb) status.rgb = command.patch.rgb;
          if (command.patch.name != null) {
            const next = command.patch.name.trim();
            const taken = store.project_statuses.some((s) => s.name === next && s !== status);
            if (next && !taken) {
              const old = status.name;
              status.name = next;
              for (const p of store.projects) if (p.status === old) p.status = next;
            }
          }
          break;
        }

        case "DeleteProjectStatus": {
          const at = store.project_statuses.findIndex((s) => s.name === command.name);
          if (at < 0) break;
          const group = store.project_statuses[at].group;
          const fallback = store.project_statuses.find(
            (s) => s.group === group && s.name !== command.name,
          );
          if (!fallback) break;
          store.project_statuses.splice(at, 1);
          for (const p of store.projects) {
            if (p.status === command.name) p.status = fallback.name;
          }
          break;
        }

        case "AddWorkflowState": {
          const name = command.name.trim();
          if (name && !store.workflow_states.some((w) => w.name === name)) {
            const inGroup = store.workflow_states.filter((w) => w.group === command.group);
            const position = inGroup.length
              ? Math.max(...inGroup.map((w) => w.position)) + 1
              : 0;
            const rgb =
              command.rgb ??
              ({ Backlog: [120, 122, 128], Unstarted: [150, 152, 158], Started: [240, 186, 64], Completed: [120, 110, 235], Canceled: [110, 112, 118] }[
                command.group
              ] as [number, number, number]);
            store.workflow_states.push({ name, group: command.group, rgb, position, default: false });
          }
          break;
        }

        case "UpdateWorkflowState": {
          const at = store.workflow_states.findIndex((w) => w.name === command.name);
          if (at < 0) break;
          const patch = command.patch;
          if (patch.rgb) store.workflow_states[at].rgb = patch.rgb;
          if (patch.group) store.workflow_states[at].group = patch.group;
          if (patch.position !== undefined) store.workflow_states[at].position = patch.position;
          if (patch.default !== undefined) {
            if (patch.default) for (const w of store.workflow_states) w.default = false;
            store.workflow_states[at].default = patch.default;
          }
          if (patch.name) {
            const next = patch.name.trim();
            const taken = store.workflow_states.some((w) => w.name === next && w.name !== command.name);
            if (next && !taken) {
              store.workflow_states[at].name = next;
              for (const i of store.issues) if (i.status === command.name) i.status = next;
              for (const v of store.views) {
                v.filter_status = v.filter_status.map((st) => (st === command.name ? next : st));
              }
            }
          }
          store.workflow_states.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
          break;
        }

        case "DeleteWorkflowState": {
          const at = store.workflow_states.findIndex((w) => w.name === command.name);
          if (at < 0) break;
          const group = store.workflow_states[at].group;
          const wasDefault = store.workflow_states[at].default;
          const fallback = store.workflow_states.find(
            (w) => w.group === group && w.name !== command.name,
          );
          if (!fallback) break;
          store.workflow_states.splice(at, 1);
          for (const i of store.issues) if (i.status === command.name) i.status = fallback.name;
          for (const v of store.views) {
            v.filter_status = v.filter_status.map((st) => (st === command.name ? fallback.name : st));
          }
          if (wasDefault) fallback.default = true;
          break;
        }

        case "CreateInitiative": {
          const name = command.name.trim();
          if (name && !store.initiatives.some((i) => i.name === name)) {
            store.initiatives.push({
              name,
              description: command.description ?? "",
              owner: command.owner ?? null,
              status: command.status ?? "Planned",
              target: command.target ?? null,
              projects: [],
              updates: [],
            });
          }
          break;
        }

        case "UpdateInitiative": {
          const ini = store.initiatives.find((i) => i.name === command.name);
          if (!ini) break;
          const patch = command.patch;
          if (patch.description !== undefined) ini.description = patch.description;
          if (patch.owner !== undefined) ini.owner = patch.owner;
          if (patch.status !== undefined) ini.status = patch.status;
          if (patch.target !== undefined) ini.target = patch.target;
          if (patch.name) {
            const next = patch.name.trim();
            const taken = store.initiatives.some((i) => i.name === next && i.name !== command.name);
            if (next && !taken) {
              ini.name = next;
              for (const p of store.projects) if (p.initiative === command.name) p.initiative = next;
            }
          }
          break;
        }

        case "DeleteInitiative": {
          store.initiatives = store.initiatives.filter((i) => i.name !== command.name);
          for (const p of store.projects) if (p.initiative === command.name) p.initiative = null;
          break;
        }

        case "AddProjectToInitiative": {
          const ini = store.initiatives.find((i) => i.name === command.initiative);
          const project = store.projects.find((p) => p.name === command.project);
          if (!ini || !project) break;
          if (project.initiative && project.initiative !== ini.name) {
            const prev = store.initiatives.find((i) => i.name === project.initiative);
            if (prev) prev.projects = prev.projects.filter((n) => n !== project.name);
          }
          project.initiative = ini.name;
          if (!ini.projects.includes(project.name)) ini.projects.push(project.name);
          break;
        }

        case "RemoveProjectFromInitiative": {
          const ini = store.initiatives.find((i) => i.name === command.initiative);
          if (ini) ini.projects = ini.projects.filter((n) => n !== command.project);
          const project = store.projects.find((p) => p.name === command.project);
          if (project && project.initiative === command.initiative) project.initiative = null;
          break;
        }

        case "AddInitiativeUpdate": {
          const ini = store.initiatives.find((i) => i.name === command.initiative);
          if (ini) ini.updates.push({ author: store.me, body: command.body, day: now, via: null });
          break;
        }

        case "UpdateFeatures": {
          if (command.cycle_weeks !== undefined) store.cycle_weeks = Math.min(command.cycle_weeks, 8);
          if (command.initiatives_enabled !== undefined) {
            store.initiatives_enabled = command.initiatives_enabled;
          }
          if (command.initiative_update_schedule != null && command.initiative_update_schedule.trim()) {
            store.initiative_update_schedule = command.initiative_update_schedule.trim();
          }
          break;
        }

        case "SetSetupDone": {
          store.setup_done = store.setup_done.filter((s) => s !== command.id);
          if (command.done) store.setup_done.push(command.id);
          break;
        }

        case "CreateView": {
          addView(store, { ...command.view, name: command.name });
          break;
        }

        case "DeleteView": {
          store.views = store.views.filter((v) => v.name !== command.name);
          store.favourite_views = store.favourite_views.filter((v) => v !== command.name);
          for (const [kind, name] of Object.entries(ui.defaultView)) {
            if (name === command.name) delete ui.defaultView[kind];
          }
          delete ui.filters[`view:${command.name}`];
          break;
        }

        case "RenameView": {
          const next = command.new_name.trim();
          const view = store.views.find((v) => v.name === command.name);
          if (view && next && !store.views.some((v) => v.name === next)) {
            view.name = next;
            store.favourite_views = store.favourite_views.map((v) =>
              v === command.name ? next : v,
            );
            for (const kind of Object.keys(ui.defaultView)) {
              if (ui.defaultView[kind] === command.name) ui.defaultView[kind] = next;
            }
            if (ui.filters[`view:${command.name}`]) {
              ui.filters[`view:${next}`] = ui.filters[`view:${command.name}`];
              delete ui.filters[`view:${command.name}`];
            }
          }
          break;
        }

        case "UpdateView": {
          const view = store.views.find((v) => v.name === command.name);
          if (view) store.views[store.views.indexOf(view)] = { ...command.view, name: command.name };
          break;
        }

        case "DuplicateView": {
          const source = store.views.find((v) => v.name === command.name);
          if (!source) break;
          let name = command.new_name?.trim() ?? "";
          if (!name) {
            const base = `Copy of ${source.name}`;
            name = base;
            let n = 2;
            while (store.views.some((v) => v.name === name)) {
              name = `${base} ${n}`;
              n += 1;
            }
          }
          if (!store.views.some((v) => v.name === name)) {
            store.views.push({ ...source, name });
          }
          break;
        }

        case "SetProjectFavourite": {
          store.favourite_projects = store.favourite_projects.filter(
            (p) => p !== command.name,
          );
          if (command.favourite) store.favourite_projects.push(command.name);
          break;
        }

        case "SetViewFavourite": {
          store.favourite_views = store.favourite_views.filter((v) => v !== command.name);
          if (command.favourite) store.favourite_views.push(command.name);
          break;
        }

        case "CreateCycle": {
          const name = command.name.trim();
          if (name && !store.cycles.some((c) => c.name === name)) {
            store.cycles.push({ name, start: command.start, end: command.end, closed: false });
          }
          break;
        }

        case "UpdateCycle": {
          const cycle = store.cycles.find((c) => c.name === command.name);
          if (!cycle) break;
          const patch = command.patch;
          if (patch.start != null) cycle.start = patch.start;
          if (patch.end != null) cycle.end = patch.end;
          if (patch.closed != null) cycle.closed = patch.closed;
          const rename = patch.name?.trim();
          if (rename && rename !== cycle.name && !store.cycles.some((c) => c.name === rename)) {
            for (const i of store.issues) if (i.cycle === cycle.name) i.cycle = rename;
            cycle.name = rename;
          }
          break;
        }

        case "CloseCycle": {
          const cycle = store.cycles.find((c) => c.name === command.name);
          if (cycle) cycle.closed = command.closed;
          break;
        }

        case "DeleteCycle": {
          store.cycles = store.cycles.filter((c) => c.name !== command.name);
          for (const i of store.issues) if (i.cycle === command.name) i.cycle = null;
          break;
        }

        case "SetReminder": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            issue.remind = command.day;
            issue.updated = now;
          }
          break;
        }

        case "SetNotificationRead": {
          const n = store.notifications.find((x) => x.id === command.id);
          if (n) n.read = true;
          break;
        }

        case "SnoozeNotification": {
          const n = store.notifications.find((x) => x.id === command.id);
          if (n) n.snoozed_until = command.until;
          break;
        }

        case "ArchiveNotification": {
          const n = store.notifications.find((x) => x.id === command.id);
          if (n) n.archived = command.archived;
          break;
        }

        case "ArchiveReadNotifications": {
          for (const n of store.notifications) {
            if ((n.to === "" || n.to === store.me) && n.read) n.archived = true;
          }
          break;
        }

        case "EditComment": {
          const issue = store.issues.find((i) => i.number === command.number);
          const comment = issue?.comments[command.index];
          if (comment && comment.author === store.me) {
            comment.body = command.body;
            if (issue) issue.updated = now;
          }
          break;
        }

        case "ToggleReaction": {
          const issue = store.issues.find((i) => i.number === command.number);
          const comment = issue?.comments[command.index];
          if (!comment) break;
          const emoji = command.emoji.trim();
          if (!emoji) break;
          const existing = comment.reactions.find((r) => r.emoji === emoji);
          if (existing) {
            const at = existing.people.indexOf(store.me);
            if (at >= 0) existing.people.splice(at, 1);
            else existing.people.push(store.me);
          } else {
            comment.reactions.push({ emoji, people: [store.me] });
          }
          comment.reactions = comment.reactions.filter((r) => r.people.length > 0);
          break;
        }

        case "DeleteComment": {
          const issue = store.issues.find((i) => i.number === command.number);
          const comment = issue?.comments[command.index];
          if (comment && comment.author === store.me) {
            issue!.comments.splice(command.index, 1);
            issue!.updated = now;
          }
          break;
        }

        case "MarkNotificationsRead": {
          for (const n of store.notifications) {
            if (n.to === "" || n.to === store.me) n.read = true;
          }
          store.inbox_seen = now;
          break;
        }

        default: {
          const unknown = command as { type: string };
          throw new Error(`The preview cannot apply ${unknown.type}`);
        }
      }
      return clone();
    },
  };
}
