import seed from "../../seed/workspace.json";
import type { Command, Issue, Snapshot } from "./types";

/**
 * The browser stand-in for the Rust core. It exists so a screen can be drawn
 * and measured without building the app; the real store lives in Rust and this
 * only covers the changes a screen makes while someone is looking at it.
 */
export function fixtureBackend() {
  let state = structuredClone(seed) as unknown as Snapshot;
  // A seed written before these fields existed still has to open.
  state.store.label_groups = state.store.label_groups ?? [];
  for (const l of state.store.labels) {
    l.description = l.description ?? "";
    l.group = l.group ?? null;
    l.created = l.created ?? 0;
  }
  for (const i of state.store.issues) i.status_since = i.status_since ?? i.updated;

  const clone = () => structuredClone(state) as Snapshot;

  return {
    async snapshot(): Promise<Snapshot> {
      return clone();
    },

    async mutate(command: Command): Promise<Snapshot> {
      const { store, ui } = state;
      switch (command.type) {
        case "SetUi":
          Object.assign(ui, command.patch);
          break;

        case "UpdateIssue": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) Object.assign(issue, command.patch);
          break;
        }

        case "CreateIssue": {
          const number = store.next_number++;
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
            created: Math.floor(Date.now() / 86400000),
            updated: Math.floor(Date.now() / 86400000),
            comments: [],
            parent: command.parent,
            cycle: null,
            milestone: null,
            team: command.team,
            creator: store.me,
            links: [],
            subscribers: [store.me],
            relations: [],
            status_since: Math.floor(Date.now() / 86400000),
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
          break;
        }

        case "AddComment": {
          const issue = store.issues.find((i) => i.number === command.number);
          if (issue) {
            issue.comments.push({
              author: store.me,
              body: command.body,
              day: Math.floor(Date.now() / 86400000),
            });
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
          const issue = store.issues.find((i) => i.number === command.number);
          store.favourites = store.favourites.filter((n) => n !== command.number);
          if (command.favourite && issue) store.favourites.push(command.number);
          break;
        }

        case "AddProjectUpdate": {
          const project = store.projects.find((p) => p.name === command.project);
          if (project) {
            project.updates.push({
              author: store.me,
              body: command.body,
              day: Math.floor(Date.now() / 86400000),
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

        case "SetNotificationRead": {
          const n = store.notifications.find((x) => x.id === command.id);
          if (n) n.read = true;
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
              created: Math.floor(Date.now() / 86400000),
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
            if (command.patch.name) {
              const next = command.patch.name.trim();
              for (const i of store.issues) {
                i.labels = i.labels.map((n) => (n === command.name ? next : n));
              }
              label.name = next;
            }
          }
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
          break;
        }

        case "CreateProject": {
          const name = command.name.trim();
          if (name && !store.projects.some((p) => p.name === name)) {
            store.projects.push({
              name,
              key: command.key.trim().toUpperCase() || name.slice(0, 3).toUpperCase(),
              description: command.description,
              rgb: [124, 108, 255],
              lead: command.lead,
              target: command.target,
              start: command.start,
              team: command.team,
              status: "Planned",
              health: null,
              priority: "None",
              members: command.lead ? [command.lead] : [],
              resources: [],
              updates: [],
              archived: false,
            });
          }
          break;
        }

        case "RenameView": {
          const next = command.new_name.trim();
          const view = store.views.find((v) => v.name === command.name);
          if (view && next && !store.views.some((v) => v.name === next)) view.name = next;
          break;
        }

        case "MarkNotificationsRead":
          for (const n of store.notifications) n.read = true;
          store.inbox_seen = Math.floor(Date.now() / 86400000);
          break;

        default:
          throw new Error(`The preview cannot apply ${command.type}`);
      }
      return clone();
    },
  };
}
