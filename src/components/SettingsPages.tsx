import { useEffect, useState } from "react";
import { useApp } from "../store";
import { PALETTE } from "../palette";
import type { Priority, ProjectStatus, Status, Template } from "../backend/types";
import {
  IconAutomations,
  IconClose,
  IconComment,
  IconCube,
  IconDocuments,
  IconPlus,
  IconTarget,
  StatusIcon,
} from "./Icons";

const STATUS_LABEL: Record<Status, string> = {
  Backlog: "Backlog",
  Todo: "Todo",
  InProgress: "In Progress",
  InReview: "In Review",
  Done: "Done",
  Canceled: "Canceled",
  Duplicate: "Duplicate",
};
const PRIORITY_LABEL: Record<Priority, string> = {
  None: "No priority",
  Urgent: "Urgent",
  High: "High",
  Medium: "Medium",
  Low: "Low",
};
const PROJECT_ICON: Record<ProjectStatus, Status> = {
  Backlog: "Backlog",
  Planned: "Todo",
  InProgress: "InProgress",
  Completed: "Done",
  Canceled: "Canceled",
};
const GROUPS: ProjectStatus[] = ["Backlog", "Planned", "InProgress", "Completed", "Canceled"];
const GROUP_LABEL: Record<ProjectStatus, string> = {
  Backlog: "Backlog",
  Planned: "Planned",
  InProgress: "In Progress",
  Completed: "Completed",
  Canceled: "Canceled",
};
const SWATCHES: [number, number, number][] = [
  [255, 91, 99],
  [248, 154, 67],
  [242, 201, 76],
  [73, 179, 130],
  [49, 182, 201],
  [92, 106, 211],
  [182, 134, 255],
  [232, 82, 152],
  [148, 163, 182],
];

/* ---------- overview ---------- */

const CHANGELOG = [
  {
    title: "Documents",
    summary: "Long-form pages that live beside the work and link to issues.",
  },
  {
    title: "Cycles and milestones",
    summary: "Time boxes with dates, progress and a home for committed issues.",
  },
  {
    title: "Views, filters and search",
    summary: "Save a filtered look at your issues and find anything with Ctrl K.",
  },
  {
    title: "Triage and drafts",
    summary: "New issues wait for a decision, and closed composers keep their text.",
  },
  {
    title: "Reviews",
    summary: "Pull-request links grouped as ready to merge, draft and merged.",
  },
  {
    title: "A measured design system",
    summary: "Colours, type and metrics taken from the reference and checked by screenshots.",
  },
];

const INTEGRATIONS = [
  {
    name: "GitHub",
    summary: "Connect GitHub to link pull requests and branches to issues.",
  },
  {
    name: "Slack",
    summary: "Create issues from Slack messages and keep threads in step.",
  },
  {
    name: "Sentry",
    summary: "Create and link issues from Sentry errors.",
  },
  {
    name: "Figma",
    summary: "Attach design files to issues and projects.",
  },
  {
    name: "Google Sheets",
    summary: "Keep a project's data in a spreadsheet.",
  },
  {
    name: "Zapier",
    summary: "Send issues to other tools when something changes.",
  },
];

export function SettingsOverview() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const openInNewTab = useApp((s) => s.openInNewTab);
  const { store } = snap;
  const [name, setName] = useState(store.workspace);
  const [description, setDescription] = useState(store.workspace_description ?? "");
  useEffect(() => {
    setName(store.workspace);
    setDescription(store.workspace_description ?? "");
  }, [store.workspace, store.workspace_description]);
  const saveWorkspace = (nextName: string, nextDescription: string) => {
    void run({ type: "UpdateWorkspace", name: nextName, description: nextDescription });
  };
  const openScreen = (kind: "members" | "teams" | "customize", title: string) =>
    openInNewTab({ id: `${kind}::all`, kind, team: null, target: null, view: "all", title });
  const [showCompleted, setShowCompleted] = useState(false);
  const [allChanges, setAllChanges] = useState(false);
  const [allIntegrations, setAllIntegrations] = useState(false);
  const done = (id: string) => store.setup_done.includes(id);
  const mark = (id: string) => void run({ type: "SetSetupDone", id, done: true });

  const setup = [
    {
      id: "triage",
      icon: <IconTarget size={15} color={PALETTE.icon} />,
      title: "Triage",
      blurb: "Review and prioritize incoming issues",
      action: "Open triage",
      run: () => {
        mark("triage");
        openInNewTab({
          id: "triage::",
          kind: "triage",
          team: null,
          target: null,
          view: "all",
          title: "Triage",
        });
      },
    },
    {
      id: "chat",
      icon: <IconComment size={15} color={PALETTE.icon} />,
      title: "Slack / Microsoft Teams",
      blurb: "Create issues and work with the agent from chat",
      action: "Connect",
      run: undefined,
    },
    {
      id: "automations",
      icon: <IconAutomations size={15} color={PALETTE.icon} />,
      title: "Automations",
      blurb: "Automate recurring work",
      action: "Create automation",
      run: () => {
        mark("automations");
        openInNewTab({
          id: "settings:automations",
          kind: "settings",
          team: null,
          target: "automations",
          view: null,
          title: "Settings › Automations",
        });
      },
    },
  ];
  const shown = setup.filter((s) => showCompleted || !done(s.id));

  return (
    <div className="set-page">
      <h1>Overview</h1>
      <p className="set-blurb">Manage your workspace and make the most of it</p>

      <section className="set-section">
        <div className="set-section-head">
          <h2>Workspace</h2>
        </div>
        <div className="set-card set-rows">
          <div className="set-row is-column">
            <input
              className="set-input"
              aria-label="Workspace name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => saveWorkspace(name, description)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveWorkspace(name, description);
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
            <input
              className="set-input"
              aria-label="Workspace description"
              placeholder="Add a description..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => saveWorkspace(name, description)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveWorkspace(name, description);
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
          </div>
          <div className="set-row set-workspace-links">
            <button className="set-link" onClick={() => openScreen("members", "Members")}>
              Members
            </button>
            <button className="set-link" onClick={() => openScreen("teams", "Teams")}>
              Teams
            </button>
            <button className="set-link" onClick={() => openScreen("customize", "Customize sidebar")}>
              Customize sidebar
            </button>
            <button
              className="set-link"
              onClick={() =>
                openInNewTab({
                  id: "settings:issue-labels",
                  kind: "settings",
                  team: null,
                  target: "issue-labels",
                  view: null,
                  title: "Settings › Labels",
                })
              }
            >
              Issue labels
            </button>
          </div>
        </div>
      </section>

      <section className="set-section">
        <div className="set-section-head">
          <h2>Complete setup</h2>
          <button className="set-link" onClick={() => setShowCompleted((v) => !v)}>
            {showCompleted ? "Hide completed" : "Show completed"}
          </button>
        </div>
        <div className="set-card set-rows">
          {shown.length === 0 ? <p className="set-note">Everything here is done.</p> : null}
          {shown.map((s) => (
            <div className="set-row" key={s.id}>
              <span className="set-row-icon">{s.icon}</span>
              <span className="set-row-text">
                <span className="set-row-title">
                  {s.title}
                  {done(s.id) ? <span className="set-done">Done</span> : null}
                </span>
                <span className="set-row-blurb">{s.blurb}</span>
              </span>
              <button
                className="set-action"
                disabled={!s.run}
                title={s.run ? undefined : "Integrations are not part of Hoopoe yet"}
                onClick={s.run}
              >
                {s.action}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="set-section">
        <div className="set-section-head">
          <h2>Changelog</h2>
          <button className="set-link" onClick={() => setAllChanges((v) => !v)}>
            {allChanges ? "Show less" : "View all"}
          </button>
        </div>
        <div className="set-grid">
          {(allChanges ? CHANGELOG : CHANGELOG.slice(0, 3)).map((c) => (
            <article className="set-tile" key={c.title}>
              <span className="set-tile-art" />
              <h3>{c.title}</h3>
              <p>{c.summary}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="set-section">
        <div className="set-section-head">
          <h2>Integrations</h2>
          <button className="set-link" onClick={() => setAllIntegrations((v) => !v)}>
            {allIntegrations ? "Show less" : "View all"}
          </button>
        </div>
        <div className="set-grid">
          {(allIntegrations ? INTEGRATIONS : INTEGRATIONS.slice(0, 3)).map((i) => (
            <article className="set-tile is-integration" key={i.name}>
              <span className="set-integration-head">
                <span className="set-integration-icon">
                  <IconCube size={15} color={PALETTE.icon} />
                </span>
                <span>
                  <span className="set-tile-title">{i.name}</span>
                  <span className="set-state">Unavailable</span>
                </span>
              </span>
              <p>{i.summary}</p>
            </article>
          ))}
        </div>
        <p className="set-note">Integrations are not part of Hoopoe yet; everything stays on this machine.</p>
      </section>
    </div>
  );
}

/* ---------- project statuses ---------- */

export function SettingsStatuses() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [adding, setAdding] = useState<ProjectStatus | null>(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const count = (name: string) => store.projects.filter((p) => p.status === name).length;

  const add = (group: ProjectStatus) => {
    const name = newName.trim();
    // A taken name is refused by the core; keep the form open.
    if (!name || store.project_statuses.some((s) => s.name === name)) return;
    void run({ type: "AddProjectStatus", group, name });
    setAdding(null);
    setNewName("");
  };

  return (
    <div className="set-page">
      <h1>Project statuses</h1>
      <p className="set-blurb">
        Project statuses define the workflow that projects go through from start to completion
      </p>
      <div className="set-card set-rows">
        {GROUPS.map((group) => {
          const statuses = store.project_statuses.filter((s) => s.group === group);
          return (
            <div key={group}>
              <div className="set-status-group">
                <span>{GROUP_LABEL[group]}</span>
                <button
                  className="set-plus"
                  title={`Add a status to ${GROUP_LABEL[group]}`}
                  onClick={() => {
                    setAdding(adding === group ? null : group);
                    setNewName("");
                  }}
                >
                  <IconPlus size={13} color={PALETTE.icon} />
                </button>
              </div>
              {adding === group ? (
                <div className="set-add-row">
                  <input
                    autoFocus
                    aria-label="New status name"
                    placeholder="Status name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        add(group);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setAdding(null);
                      }
                    }}
                  />
                  <button className="set-action" disabled={!newName.trim()} onClick={() => add(group)}>
                    Add
                  </button>
                </div>
              ) : null}
              {statuses.map((s) => (
                <div className="set-status-row" key={s.name}>
                  <span className="set-status-tile" style={{ background: `rgb(${s.rgb.join(",")})` }}>
                    <StatusIcon status={PROJECT_ICON[s.group]} size={13} />
                  </span>
                  {editing === s.name ? (
                    <input
                      className="set-inline-input"
                      aria-label={`Rename ${s.name}`}
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const next = editName.trim();
                          const taken =
                            next !== s.name && store.project_statuses.some((x) => x.name === next);
                          if (next && !taken) {
                            if (next !== s.name) {
                              void run({
                                type: "UpdateProjectStatus",
                                name: s.name,
                                patch: { name: next },
                              });
                            }
                            setEditing(null);
                          }
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setEditing(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      className="set-status-name"
                      title="Rename this status"
                      onClick={() => {
                        setEditing(s.name);
                        setEditName(s.name);
                      }}
                    >
                      {s.name}
                    </button>
                  )}
                  <span className="set-status-count">
                    {count(s.name)} {count(s.name) === 1 ? "project" : "projects"}
                  </span>
                  <span className="set-swatches">
                    {SWATCHES.slice(0, 6).map((rgb) => {
                      const on = s.rgb.join(",") === rgb.join(",");
                      return (
                        <button
                          key={rgb.join(",")}
                          className={`set-swatch${on ? " on" : ""}`}
                          style={{ background: `rgb(${rgb.join(",")})` }}
                          aria-label={`Recolour ${s.name}`}
                          aria-pressed={on}
                          title="Recolour this status"
                          onClick={() =>
                            void run({
                              type: "UpdateProjectStatus",
                              name: s.name,
                              patch: { rgb },
                            })
                          }
                        />
                      );
                    })}
                  </span>
                  <button
                    className="set-remove"
                    title={
                      statuses.length <= 1
                        ? "A group keeps at least one status"
                        : `Remove ${s.name}`
                    }
                    disabled={statuses.length <= 1}
                    onClick={() => void run({ type: "DeleteProjectStatus", name: s.name })}
                  >
                    <IconClose size={12} color={PALETTE.icon} />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- initiatives ---------- */

const SCHEDULES = ["Daily", "Weekly on Monday", "Every two weeks", "Monthly"];

export function SettingsInitiatives({ onPage }: { onPage: (id: string) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const labels = store.labels.filter((l) => l.group === "Initiative").length;

  return (
    <div className="set-page">
      <h1>Initiatives</h1>
      <p className="set-blurb">
        Group projects under a larger outcome and keep everyone updated on the way.
      </p>

      <div className="set-card set-rows">
        <div className="set-row">
          <span className="set-row-icon">
            <IconTarget size={15} color={PALETTE.icon} />
          </span>
          <span className="set-row-text">
            <span className="set-row-title">Enable Initiatives</span>
            <span className="set-row-blurb">
              Show initiatives in the sidebar and let projects join them.
            </span>
          </span>
          <button
            className={`set-toggle${store.initiatives_enabled ? " on" : ""}`}
            aria-pressed={store.initiatives_enabled}
            aria-label="Enable Initiatives"
            onClick={() =>
              void run({ type: "UpdateFeatures", initiatives_enabled: !store.initiatives_enabled })
            }
          >
            <span className="set-toggle-knob" />
          </button>
        </div>

        <div className="set-row">
          <span className="set-row-icon">
            <IconDocuments size={15} color={PALETTE.icon} />
          </span>
          <span className="set-row-text">
            <span className="set-row-title">Initiative updates</span>
            <span className="set-row-blurb">How often a reminder asks for an update.</span>
          </span>
          <select
            className="set-select"
            aria-label="Initiative update schedule"
            value={store.initiative_update_schedule}
            onChange={(e) =>
              void run({ type: "UpdateFeatures", initiative_update_schedule: e.target.value })
            }
          >
            {SCHEDULES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="set-row">
          <span className="set-row-icon">
            <IconComment size={15} color={PALETTE.icon} />
          </span>
          <span className="set-row-text">
            <span className="set-row-title">Slack notifications</span>
            <span className="set-row-blurb">Post updates to a channel.</span>
          </span>
          <span className="set-state">Unavailable</span>
        </div>

        <div className="set-row">
          <span className="set-row-icon">
            <IconCube size={15} color={PALETTE.icon} />
          </span>
          <span className="set-row-text">
            <span className="set-row-title">Initiative labels</span>
            <span className="set-row-blurb">
              {labels} {labels === 1 ? "label" : "labels"} in the Initiative group.
            </span>
          </span>
          <button className="set-action" onClick={() => onPage("issue-labels")}>
            View labels
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- templates ---------- */

type TemplateDraft = {
  name: string;
  title: string;
  description: string;
  status: Status | "";
  priority: Priority | "";
};

const EMPTY_TEMPLATE: TemplateDraft = {
  name: "",
  title: "",
  description: "",
  status: "",
  priority: "",
};

export function SettingsTemplates() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [editing, setEditing] = useState<Template | "new" | null>(null);
  const [draft, setDraft] = useState<TemplateDraft>(EMPTY_TEMPLATE);

  const open = (t: Template | "new") => {
    setEditing(t);
    setDraft(
      t === "new"
        ? EMPTY_TEMPLATE
        : {
            name: t.name,
            title: t.title,
            description: t.description,
            status: t.status ?? "",
            priority: t.priority ?? "",
          },
    );
  };
  const save = () => {
    const name = draft.name.trim();
    if (!name || editing === null) return;
    // A taken name is refused by the core; keep the form open.
    const taken = store.templates.some(
      (t) => t.name === name && (editing === "new" || t.id !== editing.id),
    );
    if (taken) return;
    void run({
      type: "SaveTemplate",
      id: editing === "new" ? null : editing.id,
      name,
      title: draft.title,
      description: draft.description,
      status: draft.status || null,
      priority: draft.priority || null,
      team: editing === "new" ? (store.teams[0]?.name ?? null) : editing.team,
      labels: editing === "new" ? [] : editing.labels,
      project: editing === "new" ? null : editing.project,
      assignee: editing === "new" ? null : editing.assignee,
    });
    setEditing(null);
  };

  return (
    <div className="set-page">
      <h1>Templates</h1>
      <p className="set-blurb">
        Reusable issue bodies and properties, ready from the composer or the command menu.
      </p>
      <div className="set-section-head">
        <span />
        <button className="set-action" onClick={() => open("new")}>
          <IconPlus size={12} color={PALETTE.icon} />
          New template
        </button>
      </div>

      {editing !== null ? (
        <div className="set-card set-form">
          <input
            aria-label="Template name"
            placeholder="Template name"
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(null);
              }
            }}
          />
          <input
            aria-label="Issue title prefix"
            placeholder="Issue title (optional prefix)"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <textarea
            aria-label="Template body"
            placeholder="Body"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
          <div className="set-form-row">
            <select
              aria-label="Template status"
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value as Status | "" })}
            >
              <option value="">Any status</option>
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <select
              aria-label="Template priority"
              value={draft.priority}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value as Priority | "" })}
            >
              <option value="">Any priority</option>
              {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </div>
          <div className="set-form-row set-form-foot">
            <button className="set-link" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button className="set-action" disabled={!draft.name.trim()} onClick={save}>
              Save template
            </button>
          </div>
        </div>
      ) : null}

      <div className="set-card set-rows">
        {store.templates.length === 0 ? (
          <p className="set-note">No templates yet.</p>
        ) : (
          store.templates.map((t) => (
            <div className="set-row" key={t.id}>
              <span className="set-row-icon">
                <IconDocuments size={15} color={PALETTE.icon} />
              </span>
              <span className="set-row-text">
                <span className="set-row-title">{t.name}</span>
                <span className="set-row-blurb">
                  {t.description || "No body"}
                  {t.status ? ` · ${STATUS_LABEL[t.status]}` : ""}
                  {t.priority ? ` · ${PRIORITY_LABEL[t.priority]}` : ""}
                </span>
              </span>
              <button className="set-link" onClick={() => open(t)}>
                Edit
              </button>
              <button
                className="set-remove"
                title={`Delete ${t.name}`}
                onClick={() => void run({ type: "DeleteTemplate", id: t.id })}
              >
                <IconClose size={12} color={PALETTE.icon} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Custom emoji: a name and the character it stands for, offered by the
 *  reaction picker. */
export function SettingsEmojis() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [name, setName] = useState("");
  const [glyph, setGlyph] = useState("");
  const emojis = [...store.custom_emojis].sort((a, b) => a.name.localeCompare(b.name));

  const add = () => {
    const n = name.trim();
    const g = glyph.trim();
    if (!n || !g) return;
    void run({ type: "AddCustomEmoji", name: n, glyph: g });
    setName("");
    setGlyph("");
  };

  return (
    <div className="set-page">
      <h1>Emojis</h1>
      <p className="set-blurb">Custom emoji your team can react with.</p>
      <div className="set-section">
        <div className="set-section-head">
          <span className="set-row-title">Add an emoji</span>
        </div>
        <div className="emoji-form">
          <input
            className="set-input"
            aria-label="Emoji name"
            placeholder="Name, e.g. ship-it"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="set-input emoji-glyph-input"
            aria-label="Emoji character"
            placeholder="🙂"
            value={glyph}
            onChange={(e) => setGlyph(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <button className="set-action" disabled={!name.trim() || !glyph.trim()} onClick={add}>
            <IconPlus size={12} color={PALETTE.icon} />
            Add
          </button>
        </div>
      </div>
      <div className="set-section">
        <div className="set-section-head">
          <span className="set-row-title">Your emoji</span>
        </div>
        {emojis.length === 0 ? (
          <p className="set-none">No custom emoji yet.</p>
        ) : (
          emojis.map((e) => (
            <div className="set-row" key={e.name}>
              <span className="emoji-glyph">{e.glyph}</span>
              <span className="set-row-title">{e.name}</span>
              <button
                className="set-action"
                onClick={() => void run({ type: "DeleteCustomEmoji", name: e.name })}
              >
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
