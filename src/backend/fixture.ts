import seed from "../../seed/workspace.json";
import type { Command, Issue, Project, SavedView, Snapshot } from "./types";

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
  store.favourites ??= [];
  store.inbox_seen ??= 0;
  store.views ??= [];
  for (const m of store.members) m.handle ??= "";
  for (const l of store.labels) {
    l.description ??= "";
    l.group ??= null;
    l.created ??= 0;
  }
  for (const v of store.views) {
    v.project ??= null;
    v.mine ??= false;
  }
  for (const c of store.cycles) c.closed ??= false;
  for (const p of store.projects) {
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
  ui.display ??= {};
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

export function fixtureBackend() {
  const state = structuredClone(seed) as unknown as Snapshot;
  normalise(state);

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
          if (patch.display !== undefined) ui.display = patch.display;
          break;
        }

        case "UpdateIssue": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            const p = command.patch;
            if (p.title != null) issue.title = p.title;
            if (p.description != null) issue.description = p.description;
            if (p.status != null && issue.status !== p.status) {
              issue.status = p.status;
              issue.status_since = now;
            }
            if (p.priority != null) issue.priority = p.priority;
            if (p.assignee !== undefined) issue.assignee = p.assignee;
            if (p.labels != null) issue.labels = p.labels;
            if (p.project != null) issue.project = p.project;
            if (p.due !== undefined) issue.due = p.due;
            if (p.estimate !== undefined) issue.estimate = p.estimate;
            // A parent that is not there, the issue itself, or one of its own
            // sub-issues would make a dangling or looping tree.
            if (p.parent !== undefined) {
              const parent = p.parent;
              const loop =
                parent !== null &&
                (parent === issue.number ||
                  !store.issues.some((i) => i.number === parent) ||
                  under(store, parent, issue.number));
              if (!loop) issue.parent = parent;
            }
            if (p.cycle !== undefined) issue.cycle = p.cycle;
            if (p.milestone !== undefined) issue.milestone = p.milestone;
            if (p.team != null) issue.team = p.team;
            issue.updated = now;
          }
          break;
        }

        case "UpdateIssues": {
          for (const number of command.numbers) {
            const issue = store.issues.find((i) => i.number === number);
            if (!issue) continue;
            const p = command.patch;
            if (p.title != null) issue.title = p.title;
            if (p.description != null) issue.description = p.description;
            if (p.status != null && issue.status !== p.status) {
              issue.status = p.status;
              issue.status_since = now;
            }
            if (p.priority != null) issue.priority = p.priority;
            if (p.assignee !== undefined) issue.assignee = p.assignee;
            if (p.labels != null) issue.labels = p.labels;
            if (p.project != null) issue.project = p.project;
            if (p.due !== undefined) issue.due = p.due;
            if (p.estimate !== undefined) issue.estimate = p.estimate;
            if (p.parent !== undefined) {
              const parent = p.parent;
              const loop =
                parent !== null &&
                (parent === issue.number ||
                  !store.issues.some((i) => i.number === parent) ||
                  under(store, parent, issue.number));
              if (!loop) issue.parent = parent;
            }
            if (p.cycle !== undefined) issue.cycle = p.cycle;
            if (p.milestone !== undefined) issue.milestone = p.milestone;
            if (p.team != null) issue.team = p.team;
            for (const label of command.labels_add ?? []) {
              if (!issue.labels.includes(label)) issue.labels.push(label);
            }
            issue.updated = now;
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
            creator: store.me,
            links: [],
            subscribers: [store.me],
            relations: [],
            status_since: now,
          };
          store.issues.unshift(issue);
          break;
        }

        case "DeleteIssue": {
          const doomed = new Set<number>([command.number]);
          let grew = true;
          while (grew) {
            grew = false;
            for (const i of store.issues) {
              if (i.parent !== null && doomed.has(i.parent) && !doomed.has(i.number)) {
                doomed.add(i.number);
                grew = true;
              }
            }
          }
          store.issues = store.issues.filter((i) => !doomed.has(i.number));
          // A starred issue that is gone cannot stay starred.
          store.favourites = store.favourites.filter((n) => store.issues.some((i) => i.number === n));
          break;
        }

        case "AddComment": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            issue.comments.push({ author: store.me, body: command.body, day: now });
            issue.updated = now;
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
          if (command.favourite && store.issues.some((i) => i.number === command.number)) {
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
          store.views = store.views.filter((v) => v.project !== command.name);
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

        case "DeleteLabel": {
          store.labels = store.labels.filter((l) => l.name !== command.name);
          for (const i of store.issues) i.labels = i.labels.filter((n) => n !== command.name);
          for (const v of store.views) if (v.filter_label === command.name) v.filter_label = null;
          break;
        }

        case "CreateView": {
          addView(store, { ...command.view, name: command.name });
          break;
        }

        case "DeleteView": {
          store.views = store.views.filter((v) => v.name !== command.name);
          break;
        }

        case "RenameView": {
          const next = command.new_name.trim();
          const view = store.views.find((v) => v.name === command.name);
          if (view && next && !store.views.some((v) => v.name === next)) view.name = next;
          break;
        }

        case "CreateCycle": {
          const name = command.name.trim();
          if (name && !store.cycles.some((c) => c.name === name)) {
            store.cycles.push({ name, start: command.start, end: command.end, closed: false });
          }
          break;
        }

        case "DeleteCycle": {
          store.cycles = store.cycles.filter((c) => c.name !== command.name);
          for (const i of store.issues) if (i.cycle === command.name) i.cycle = null;
          break;
        }

        case "SetNotificationRead": {
          const n = store.notifications.find((x) => x.id === command.id);
          if (n) n.read = true;
          break;
        }

        case "MarkNotificationsRead": {
          for (const n of store.notifications) n.read = true;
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
