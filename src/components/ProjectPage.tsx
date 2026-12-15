import { Fragment, useEffect, useMemo, useState } from "react";
import { PALETTE } from "../palette";
import { useApp, displayFor } from "../store";
import { childProgress, PRIORITY_LABEL } from "../selectors";
import { projectsTab, teamIssuesTab } from "../navigation";
import "../styles/project.css";
import type { Issue, Priority, Project, ProjectStatus, Status, Store } from "../backend/types";
import {
  Avatar,
  IconArrowRight,
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCompose,
  IconCube,
  IconDisplay,
  IconFilter,
  IconIssues,
  IconMore,
  IconPerson,
  IconPlus,
  IconSliders,
  IconStar,
  IconStarFilled,
  IconTag,
  IconTarget,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
} from "./Icons";
import { IssueList } from "./IssueList";
import { DisplayOptionsPopover } from "./DisplayOptions";

const PROJECT_STATUS_ICON: Record<ProjectStatus, Status> = {
  Backlog: "Backlog",
  Planned: "Todo",
  InProgress: "InProgress",
  Completed: "Done",
  Canceled: "Canceled",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatDay(day: number): string {
  const d = new Date(day * 86400000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function datesText(project: Project): string {
  if (project.start !== null && project.target !== null) {
    return `${formatDay(project.start)} → ${formatDay(project.target)}`;
  }
  if (project.target !== null) return formatDay(project.target);
  if (project.start !== null) return `${formatDay(project.start)} →`;
  return "Target date";
}

function RailCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rail-card">
      <div className="rail-card-head">
        <span className="rail-card-title">{title}</span>
        <IconChevronDown size={12} color={PALETTE.icon} />
        {action ? <span className="rail-card-action">{action}</span> : null}
      </div>
      {children}
    </section>
  );
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function PropRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="pprop">
      <span className="pprop-label">{label}</span>
      <span className="pprop-value">{children}</span>
    </div>
  );
}

/** A project's status name belongs to one of the five groups, which is what
 *  carries the icon. */
function statusGroup(store: Store, name: string): ProjectStatus {
  return store.project_statuses.find((s) => s.name === name)?.group ?? "Backlog";
}

const PRIORITIES: Priority[] = ["None", "Urgent", "High", "Medium", "Low"];

type RailField = "status" | "priority" | "lead" | "dates" | "labels" | "initiative";

export function ProjectRail({
  project,
  onSeeAll,
}: {
  project: Project;
  onSeeAll: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [by, setBy] = useState<"assignees" | "labels">("assignees");
  const [menu, setMenu] = useState<RailField | null>(null);
  const [msForm, setMsForm] = useState<{ name: string; target: string } | null>(null);
  const [msEdit, setMsEdit] = useState<string | null>(null);
  /** The target being typed; committed on Enter or blur, so the row does not
   *  jump to its new place under the pointer while it is being edited. */
  const [msDraft, setMsDraft] = useState("");

  const patch = (next: Record<string, unknown>) =>
    void run({ type: "UpdateProject", name: project.name, patch: next });

  const row = (field: RailField, label: string, children: React.ReactNode) => (
    <div className="pprop-wrap" key={field}>
      <button className="pprop is-button" onClick={() => setMenu(menu === field ? null : field)}>
        <span className="pprop-label">{label}</span>
        <span className="pprop-value">{children}</span>
      </button>
      {menu === field ? (
        <div className="prail-menu">
          {field === "status"
            ? store.project_statuses.map((st) => (
                <button
                  key={st.name}
                  className={st.name === project.status ? "prail-option on" : "prail-option"}
                  onClick={() => {
                    patch({ status: st.name });
                    setMenu(null);
                  }}
                >
                  <i className="status-dot" style={{ background: `rgb(${st.rgb.join(",")})` }} />
                  <StatusIcon status={PROJECT_STATUS_ICON[st.group]} size={14} />
                  {st.name}
                </button>
              ))
            : null}
          {field === "priority"
            ? PRIORITIES.map((pr) => (
                <button
                  key={pr}
                  className={pr === project.priority ? "prail-option on" : "prail-option"}
                  onClick={() => {
                    patch({ priority: pr });
                    setMenu(null);
                  }}
                >
                  <PriorityIcon priority={pr} size={14} />
                  {pr === "None" ? "No priority" : pr}
                </button>
              ))
            : null}
          {field === "lead" ? (
            <>
              <button
                className={project.lead ? "prail-option" : "prail-option on"}
                onClick={() => {
                  patch({ lead: null });
                  setMenu(null);
                }}
              >
                No lead
              </button>
              {store.members.map((m) => (
                <button
                  key={m.name}
                  className={m.name === project.lead ? "prail-option on" : "prail-option"}
                  onClick={() => {
                    patch({ lead: m.name });
                    setMenu(null);
                  }}
                >
                  <Avatar initials={m.initials} rgb={m.rgb} size={14} />
                  {m.name}
                </button>
              ))}
            </>
          ) : null}
          {field === "initiative" ? (
            <>
              <button
                className={project.initiative ? "prail-option" : "prail-option on"}
                onClick={() => {
                  if (project.initiative) {
                    void run({
                      type: "RemoveProjectFromInitiative",
                      initiative: project.initiative,
                      project: project.name,
                    });
                  }
                  setMenu(null);
                }}
              >
                No initiative
              </button>
              {store.initiatives.map((ini) => (
                <button
                  key={ini.name}
                  className={project.initiative === ini.name ? "prail-option on" : "prail-option"}
                  onClick={() => {
                    void run({
                      type: "AddProjectToInitiative",
                      initiative: ini.name,
                      project: project.name,
                    });
                    setMenu(null);
                  }}
                >
                  {ini.name}
                </button>
              ))}
            </>
          ) : null}
          {field === "labels" ? (
            <>
              {store.project_labels.length === 0 ? (
                <span className="prail-empty">No project labels yet</span>
              ) : null}
              {store.project_labels.map((l) => {
                const on = project.labels.includes(l.name);
                return (
                  <button
                    key={l.name}
                    className={on ? "prail-option on" : "prail-option"}
                    onClick={() =>
                      patch({
                        labels: on
                          ? project.labels.filter((name) => name !== l.name)
                          : [...project.labels, l.name],
                      })
                    }
                  >
                    <i className="status-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                    {l.name}
                    {on ? <IconCheck size={13} color={PALETTE.icon} /> : null}
                  </button>
                );
              })}
            </>
          ) : null}
          {field === "dates" ? (
            <div className="prail-dates">
              <label>
                Start
                <input
                  type="date"
                  value={
                    project.start === null
                      ? ""
                      : new Date(project.start * 86400000).toISOString().slice(0, 10)
                  }
                  onChange={(e) =>
                    patch({ start: e.target.value ? dayNumber(e.target.value) : null })
                  }
                />
              </label>
              <label>
                Target
                <input
                  type="date"
                  value={
                    project.target === null
                      ? ""
                      : new Date(project.target * 86400000).toISOString().slice(0, 10)
                  }
                  onChange={(e) =>
                    patch({ target: e.target.value ? dayNumber(e.target.value) : null })
                  }
                />
              </label>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
  const issues = store.issues.filter((i) => i.project === project.name && !i.deleted);
  const done = issues.filter((i) => i.status === "Done").length;
  const lead = store.members.find((m) => m.name === project.lead);
  const members = project.members
    .map((n) => store.members.find((m) => m.name === n))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  // A milestone's target orders the list, undated ones after the rest.
  const milestones = store.milestones
    .filter((m) => m.project === project.name)
    .sort(
      (a, b) =>
        (a.target ?? Number.MAX_SAFE_INTEGER) - (b.target ?? Number.MAX_SAFE_INTEGER),
    );

  const breakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of issues) {
      const keys = by === "assignees" ? [i.assignee ?? "No assignee"] : i.labels.length ? i.labels : ["No label"];
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [issues, by]);

  const fmt = (day: number | null) =>
    day === null ? "—" : new Date(day * 86400000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const iso = (day: number | null) =>
    day === null ? "" : new Date(day * 86400000).toISOString().slice(0, 10);
  const milestoneProgress = (name: string) => {
    const inIt = issues.filter((i) => i.milestone === name);
    return { done: inIt.filter((i) => i.status === "Done").length, total: inIt.length };
  };
  const createMilestone = () => {
    if (!msForm) return;
    const name = msForm.name.trim();
    if (!name) return;
    // The core refuses a second milestone with the same name; keep the form
    // open rather than closing it as if it had worked.
    if (store.milestones.some((m) => m.project === project.name && m.name === name)) return;
    const target = msForm.target ? dayNumber(msForm.target) : null;
    setMsForm(null);
    void run({ type: "CreateMilestone", project: project.name, name, target });
  };
  const commitMsTarget = (name: string, value: string) => {
    setMsEdit(null);
    void run({
      type: "UpdateMilestone",
      project: project.name,
      name,
      target: value ? dayNumber(value) : null,
    });
  };

  if (!snap.ui.railOpen) return null;

  return (
    <aside className="project-rail">
      <RailCard title="Properties" action={<IconPlus size={13} color={PALETTE.icon} />}>
        {row(
          "status",
          "Status",
          <>
            <StatusIcon status={PROJECT_STATUS_ICON[statusGroup(store, project.status)]} size={14} />
            {project.status}
          </>,
        )}
        {row(
          "priority",
          "Priority",
          <>
            <PriorityIcon priority={project.priority} size={14} />
            {project.priority === "None" ? "No priority" : project.priority}
          </>,
        )}
        {row(
          "lead",
          "Lead",
          <>
            {lead ? <Avatar initials={lead.initials} rgb={lead.rgb} size={14} /> : <IconPerson size={14} color={PALETTE.dim} />}
            <span className={lead ? "" : "dim"}>{lead ? lead.name : "Add lead"}</span>
          </>,
        )}
        <PropRow label="Members">
          {members.length ? (
            <span className="chip-avatars">
              {members.slice(0, 3).map((m) => (
                <Avatar key={m.name} initials={m.initials} rgb={m.rgb} size={14} />
              ))}
            </span>
          ) : (
            <IconPerson size={14} color={PALETTE.dim} />
          )}
          <span className={members.length ? "" : "dim"}>
            {members.length ? `${members.length}` : "Add members"}
          </span>
        </PropRow>
        {row(
          "dates",
          "Dates",
          <>
            <IconCalendar size={14} color={PALETTE.icon} />
            <span className={project.start === null ? "dim" : ""}>{fmt(project.start)}</span>
            <IconArrowRight size={12} color={PALETTE.dim} />
            <IconCalendar size={14} color={PALETTE.icon} />
            <span className={project.target === null ? "dim" : ""}>{fmt(project.target)}</span>
          </>,
        )}
        {row(
          "initiative",
          "Initiative",
          <>
            <IconTarget size={14} color={PALETTE.dim} />
            <span className={project.initiative ? "" : "dim"}>
              {project.initiative ?? "No initiative"}
            </span>
          </>,
        )}
        {row(
          "labels",
          "Labels",
          <>
            <IconTag size={14} color={PALETTE.dim} />
            {project.labels.length === 0 ? (
              <span className="dim">No labels</span>
            ) : (
              <span className="prail-label-chips">
                {project.labels.map((name) => {
                  const l = store.project_labels.find((x) => x.name === name);
                  return (
                    <span
                      className="chip"
                      key={name}
                      style={l ? { borderColor: `rgb(${l.rgb.join(",")})` } : undefined}
                    >
                      {name}
                    </span>
                  );
                })}
              </span>
            )}
          </>,
        )}
        <button className="prail-archive" onClick={() => patch({ archived: !project.archived })}>
          {project.archived ? "Restore project" : "Archive project"}
        </button>
      </RailCard>

      <RailCard
        title="Milestones"
        action={
          <button
            className="rail-add"
            title="New milestone"
            onClick={() => {
              setMsEdit(null);
              setMsForm({ name: "", target: "" });
            }}
          >
            <IconPlus size={13} color={PALETTE.icon} />
          </button>
        }
      >
        {msForm ? (
          <div className="ms-form">
            <input
              className="ms-input"
              aria-label="Milestone name"
              autoFocus
              placeholder="Milestone name"
              value={msForm.name}
              onChange={(e) => setMsForm({ ...msForm, name: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  createMilestone();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setMsForm(null);
                }
              }}
            />
            <input
              className="ms-input"
              aria-label="Milestone target date"
              type="date"
              value={msForm.target}
              onChange={(e) => setMsForm({ ...msForm, target: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  createMilestone();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setMsForm(null);
                }
              }}
            />
            <div className="ms-form-foot">
              <button className="ms-cancel" onClick={() => setMsForm(null)}>
                Cancel
              </button>
              <button
                className="ms-create"
                disabled={!msForm.name.trim()}
                onClick={createMilestone}
              >
                Create
              </button>
            </div>
          </div>
        ) : null}
        {milestones.length ? (
          <div className="progress-list">
            {milestones.map((m) => {
              const progress = milestoneProgress(m.name);
              return (
                <div className="ms-item" key={m.name}>
                  <div className="progress-row ms-row">
                    <ProgressRing done={progress.done} total={progress.total} />
                    <span className="ms-name">{m.name}</span>
                    <span className="ms-count">
                      {progress.done}/{progress.total}
                    </span>
                    <button
                      className="count ms-date"
                      title="Change the target date"
                      onClick={() => {
                        if (msEdit === m.name) {
                          setMsEdit(null);
                        } else {
                          setMsDraft(iso(m.target));
                          setMsEdit(m.name);
                        }
                      }}
                    >
                      {fmt(m.target)}
                    </button>
                  </div>
                  {msEdit === m.name ? (
                    <div className="ms-edit">
                      <input
                        className="ms-input"
                        aria-label={`Target date for ${m.name}`}
                        type="date"
                        autoFocus
                        value={msDraft}
                        onChange={(e) => setMsDraft(e.target.value)}
                        onBlur={() => {
                          if (msEdit === m.name) commitMsTarget(m.name, msDraft);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitMsTarget(m.name, msDraft);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setMsEdit(null);
                          }
                        }}
                      />
                      <button
                        className="ms-delete"
                        title="Delete this milestone"
                        onClick={() => {
                          setMsEdit(null);
                          void run({
                            type: "DeleteMilestone",
                            project: project.name,
                            name: m.name,
                          });
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : msForm ? null : (
          <p className="rail-note">
            Add milestones to organize work within your project and break it into more granular
            stages.
          </p>
        )}
      </RailCard>

      <RailCard title="Progress">
        <div className="progress-stats">
          <div>
            <span className="stat-label">Scope</span>
            <span className="stat-value">{issues.length}</span>
          </div>
          <div>
            <span className="stat-label">Completed</span>
            <span className="stat-value">{done}</span>
          </div>
        </div>
        <div className="segmented">
          <button className={by === "assignees" ? "on" : ""} onClick={() => setBy("assignees")}>
            Assignees
          </button>
          <button className={by === "labels" ? "on" : ""} onClick={() => setBy("labels")}>
            Labels
          </button>
        </div>
        <div className="progress-list">
          {breakdown.slice(0, 4).map(([name, count]) => {
            const member = by === "assignees" ? store.members.find((m) => m.name === name) : null;
            const label = by === "labels" ? store.labels.find((l) => l.name === name) : null;
            return (
              <div className="progress-row" key={name}>
                {member ? (
                  <Avatar initials={member.initials} rgb={member.rgb} size={16} />
                ) : label ? (
                  <i className="chip-dot" style={{ background: `rgb(${label.rgb.join(",")})` }} />
                ) : (
                  <IconPerson size={16} color={PALETTE.dim} />
                )}
                <span className={member || label ? "" : "dim"}>{name}</span>
                <span className="count">{count}</span>
              </div>
            );
          })}
          {breakdown.length === 0 ? <p className="rail-note">No issues in this project yet</p> : null}
        </div>
      </RailCard>

      <RailCard
        title="Activity"
        action={
          <button className="see-all" onClick={onSeeAll}>
            See all
          </button>
        }
      >
        <div className="rail-activity">
          {project.updates.slice(-2).map((u, i) => (
            <p key={i}>
              <b>{u.author}</b> commented &ldquo;{u.body}&rdquo;
            </p>
          ))}
          {project.updates.length === 0 ? <p>No updates yet</p> : null}
        </div>
      </RailCard>
    </aside>
  );
}

function Overview({ project }: { project: Project }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const lead = store.members.find((m) => m.name === project.lead);
  const members = project.members
    .map((n) => store.members.find((m) => m.name === n))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  const newest = useMemo(() => [...project.updates].reverse(), [project.updates]);

  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [writing, setWriting] = useState(false);
  const [update, setUpdate] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(project.description);

  // Opening another project starts the drafts again.
  useEffect(() => {
    setEditing(false);
    setDraft(project.description);
    setAdding(false);
    setWriting(false);
  }, [project.name, project.description]);

  const commitDescription = () => {
    setEditing(false);
    if (draft === project.description) return;
    void run({ type: "UpdateProject", name: project.name, patch: { description: draft } });
  };

  const addResource = () => {
    const name = label.trim();
    if (!name) return;
    void run({
      type: "AddProjectResource",
      project: project.name,
      label: name,
      url: url.trim(),
    });
    setLabel("");
    setUrl("");
    setAdding(false);
  };

  const postUpdate = () => {
    const body = update.trim();
    if (!body) return;
    setUpdate("");
    setWriting(false);
    void run({ type: "AddProjectUpdate", project: project.name, body, via: null });
  };

  const author = (name: string) => store.members.find((m) => m.name === name);

  return (
    <div className="project-overview">
      <span className="project-icon">
        <IconCube size={18} color={PALETTE.icon} />
      </span>
      <h1>{project.name}</h1>
      <p className="project-summary">{project.description}</p>
      <div className="project-chips">
        <span className="chip">
          <StatusIcon status={PROJECT_STATUS_ICON[statusGroup(snap.store, project.status)]} size={13} />
          {project.status}
        </span>
        <span className="chip">
          <PriorityIcon priority={project.priority} size={13} />
          {PRIORITY_LABEL[project.priority]}
        </span>
        <span className="chip">
          {lead ? (
            <Avatar initials={lead.initials} rgb={lead.rgb} size={14} />
          ) : (
            <IconPerson size={13} color={PALETTE.icon} />
          )}
          <span className={lead ? "" : "dim"}>{lead ? lead.name : "Lead"}</span>
        </span>
        <span className="chip">
          {members.length > 0 ? (
            <span className="chip-avatars">
              {members.slice(0, 3).map((m) => (
                <Avatar key={m.name} initials={m.initials} rgb={m.rgb} size={14} />
              ))}
            </span>
          ) : (
            <>
              <IconPerson size={13} color={PALETTE.icon} />
              <span className="dim">Members</span>
            </>
          )}
        </span>
        <span className="chip">
          <IconCalendar size={13} color={PALETTE.icon} />
          <span className={project.start !== null || project.target !== null ? "" : "dim"}>
            {datesText(project)}
          </span>
        </span>
        <IconPlus size={14} color={PALETTE.icon} />
      </div>

      {newest.length > 0 ? (
        <section className="project-section project-updates">
          {newest.map((u, i) => (
            <article className="update-card" key={i}>
              <header>
                {author(u.author) ? (
                  <Avatar
                    initials={author(u.author)!.initials}
                    rgb={author(u.author)!.rgb}
                    size={16}
                  />
                ) : null}
                <b>{u.author}</b>
                <span className="when">{formatDay(u.day)}</span>
              </header>
              <p>{u.body}</p>
            </article>
          ))}
        </section>
      ) : null}

      <section className="project-section">
        <h3>
          Resources <IconChevronDown size={12} color={PALETTE.icon} />
          <button
            className="section-add"
            title="Add resource"
            onClick={() => setAdding((v) => !v)}
          >
            <IconPlus size={13} color={PALETTE.icon} />
          </button>
        </h3>
        {adding ? (
          <div className="resource-form">
            <input
              value={label}
              placeholder="Name"
              autoFocus
              onChange={(e) => setLabel(e.target.value)}
            />
            <input
              value={url}
              placeholder="URL"
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addResource();
                }
              }}
            />
            <button className="btn-primary" disabled={!label.trim()} onClick={addResource}>
              Add
            </button>
          </div>
        ) : null}
        {project.resources.length > 0 ? (
          <div className="resources">
            {project.resources.map((r) => (
              <span className="resource" key={r.label}>
                <IconCube size={13} color={PALETTE.icon} />
                {r.label}
                <IconArrowRight size={11} color={PALETTE.dim} />
                <button
                  className="resource-remove"
                  title="Remove resource"
                  onClick={() =>
                    void run({
                      type: "RemoveProjectResource",
                      project: project.name,
                      label: r.label,
                    })
                  }
                >
                  <IconClose size={12} color={PALETTE.icon} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {writing ? (
        <div className="update-composer">
          <textarea
            autoFocus
            value={update}
            placeholder="Write a project update..."
            onChange={(e) => setUpdate(e.target.value)}
          />
          <div className="update-actions">
            <button
              className="btn-ghost"
              onClick={() => {
                setWriting(false);
                setUpdate("");
              }}
            >
              Cancel
            </button>
            <button className="btn-primary" disabled={!update.trim()} onClick={postUpdate}>
              Post update
            </button>
          </div>
        </div>
      ) : (
        <button className="write-update" onClick={() => setWriting(true)}>
          <IconCompose size={14} color={PALETTE.icon} />
          {newest.length > 0 ? "Write project update" : "Write first project update"}
        </button>
      )}

      <section className="project-section">
        <h3>
          Description <IconChevronDown size={12} color={PALETTE.icon} />
        </h3>
        {editing ? (
          <textarea
            className="project-body-input"
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDescription}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setDraft(project.description);
                setEditing(false);
              }
            }}
          />
        ) : (
          <div
            className={project.description.trim() ? "project-body" : "project-body empty"}
            onClick={() => {
              setDraft(project.description);
              setEditing(true);
            }}
          >
            {project.description.trim()
              ? project.description.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)
              : "Add description..."}
          </div>
        )}
      </section>
    </div>
  );
}

type Entry = {
  key: string;
  author: string;
  body: string;
  day: number;
  via: string | null;
  kind: "update" | "comment";
  issue: number | null;
};

/** Splits a body into text and the issue keys it names, so they can be chips. */
function withIssueChips(
  body: string,
  keyOf: (n: number) => string,
  onOpen: (n: number) => void,
): React.ReactNode {
  const parts = body.split(/(\b[A-Z][A-Z0-9]*-\d+\b)/g);
  return parts.map((part, i) => {
    const m = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(part);
    if (!m) return <Fragment key={i}>{part}</Fragment>;
    const number = Number(m[2]);
    return (
      <button className="activity-chip" key={i} onClick={() => onOpen(number)}>
        {keyOf(number)}
      </button>
    );
  });
}

function Activity({
  project,
  onOpenIssue,
}: {
  project: Project;
  onOpenIssue: (issue: Issue) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const [body, setBody] = useState("");
  const [tab, setTab] = useState<"comment" | "update">("comment");
  const { store } = snap;
  const teamKey = store.teams.find((t) => t.name === project.team)?.key ?? "ISS";

  const send = () => {
    const text = body.trim();
    if (!text) return;
    setBody("");
    void run({ type: "AddProjectUpdate", project: project.name, body: text, via: null });
  };

  const entries: Entry[] = [
    ...project.updates.map((u, i) => ({
      key: `update:${i}`,
      author: u.author,
      body: u.body,
      day: u.day,
      via: u.via,
      kind: "update" as const,
      issue: null,
    })),
    ...store.issues
      .filter((i) => i.project === project.name && !i.deleted)
      .flatMap((issue) =>
        issue.comments.map((c, n) => ({
          key: `comment:${issue.number}:${n}`,
          author: c.author,
          body: c.body,
          day: c.day,
          via: null,
          kind: "comment" as const,
          issue: issue.number,
        })),
      ),
  ].sort((a, b) => b.day - a.day);

  const months = new Map<string, Entry[]>();
  for (const entry of entries) {
    const d = new Date(entry.day * 86400000);
    const name = `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    months.set(name, [...(months.get(name) ?? []), entry]);
  }

  const open = (n: number) => {
    const issue = store.issues.find((i) => i.number === n);
    if (issue) onOpenIssue(issue);
  };
  const keyOf = (n: number) => `${teamKey}-${n}`;

  return (
    <div className="project-activity">
      <div className="composer">
        <div className="composer-tabs">
          <button className={tab === "comment" ? "on" : ""} onClick={() => setTab("comment")}>
            Comment
          </button>
          <button className={tab === "update" ? "on" : ""} onClick={() => setTab("update")}>
            Update
          </button>
        </div>
        <textarea
          value={body}
          placeholder="Leave a comment..."
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="composer-actions">
          <IconPaperclip />
          <button className="post" onClick={send}>
            {tab === "comment" ? "Comment" : "Post update"}
          </button>
        </div>
      </div>

      {[...months.entries()].map(([name, list]) => (
        <Fragment key={name}>
          <h3 className="month">{name}</h3>
          <div className="timeline">
            {list.map((entry) => {
              const author = store.members.find((m) => m.name === entry.author);
              return (
                <article className="timeline-card" key={entry.key}>
                  <header>
                    {author ? <Avatar initials={author.initials} rgb={author.rgb} size={18} /> : null}
                    <b>{entry.author}</b>
                    <span className="what">
                      {entry.kind === "update" ? "posted an update" : "commented"}
                    </span>
                    {entry.issue !== null ? (
                      <button className="activity-chip" onClick={() => open(entry.issue!)}>
                        {keyOf(entry.issue)}
                      </button>
                    ) : null}
                    {entry.via ? <span className="via">via {entry.via}</span> : null}
                    <span className="when">{formatDay(entry.day)}</span>
                  </header>
                  <p>{withIssueChips(entry.body, keyOf, open)}</p>
                </article>
              );
            })}
          </div>
        </Fragment>
      ))}
      {entries.length === 0 ? <p className="created-line">No activity yet</p> : null}
      <p className="created-line">
        <IconCube size={13} color={PALETTE.icon} />
        <b>{store.me}</b> created the project
      </p>
    </div>
  );
}

function IconPaperclip() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M13 7.5l-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.6-5.6a2.2 2.2 0 0 1 3.1 3.1L7.4 8.3a1.1 1.1 0 0 1-1.6-1.6l4.5-4.5"
        stroke={PALETTE.icon}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const PROJECT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "activity", label: "Activity" },
  { id: "issues", label: "Issues" },
];

export function ProjectTabs({
  view,
  onView,
  onDisplay,
  displayOpen,
}: {
  view: string | null;
  onView: (v: string) => void;
  onDisplay: () => void;
  displayOpen: boolean;
}) {
  return (
    <div className="viewtabs">
      <div className="viewtabs-left">
        {PROJECT_TABS.map((t) => (
          <button
            key={t.id}
            className={`viewtab${(view ?? "issues") === t.id ? " on" : ""}`}
            onClick={() => onView(t.id)}
          >
            {t.label}
          </button>
        ))}
        <button className="viewtab-gear" title="View settings">
          <IconSliders size={16} color={PALETTE.icon} />
        </button>
      </div>
      <div className="viewtabs-right">
        <button className="round-btn" title="Filter">
          <IconFilter size={15} color={PALETTE.icon} />
        </button>
        <button className="round-btn" title="Group">
          <IconSliders size={15} color={PALETTE.icon} />
        </button>
        <button
          className={`round-btn${displayOpen ? " on" : ""}`}
          title="Display options"
          data-dop-trigger
          onClick={onDisplay}
        >
          <IconDisplay size={15} color={PALETTE.body} />
        </button>
      </div>
    </div>
  );
}

export function ProjectPage({
  project,
  view,
  onView,
  onOpenIssue,
  onNewIssue,
}: {
  project: Project;
  view: string | null;
  onView: (v: string) => void;
  onOpenIssue: (issue: Issue) => void;
  onNewIssue?: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const setDisplay = useApp((s) => s.setDisplay);
  const [displayOpen, setDisplayOpen] = useState(false);
  const options = displayFor(snap, `project:${project.name}:${view ?? "issues"}`);

  return (
    <div className="project-page">
      <div className="project-main">
        <div className="viewtabs-wrap">
          <ProjectTabs
            view={view}
            onView={onView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
          />
          <DisplayOptionsPopover
            open={displayOpen}
            viewKey={`project:${project.name}:${view ?? "issues"}`}
            onClose={() => setDisplayOpen(false)}
            onChange={(next) =>
              setDisplay(`project:${project.name}:${view ?? "issues"}`, next)
            }
          />
        </div>
        {view === "overview" ? (
          <Overview project={project} />
        ) : view === "activity" ? (
          <Activity project={project} onOpenIssue={onOpenIssue} />
        ) : (
          <IssueList
            team={project.team}
            view="all"
            project={project.name}
            onNewIssue={onNewIssue}
            viewKey={`project:${project.name}:issues`}
            onView={onView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={onOpenIssue}
            options={options}
            hideTabs
            onDisplayChange={(next) => setDisplay(`project:${project.name}:issues`, next)}
          />
        )}
      </div>
      <ProjectRail project={project} onSeeAll={() => onView("activity")} />
    </div>
  );
}

export function ProjectHeader({ project }: { project: Project }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const openTab = useApp((s) => s.openTab);
  const team = snap.store.teams.find((t) => t.name === project.team);
  const favourite = snap.store.favourite_projects.includes(project.name);
  return (
    <header className="header">
      <div className="header-left">
        <span
          className="header-team-glyph"
          style={team ? { background: `rgb(${team.rgb.join(",")})` } : undefined}
        >
          <IconIssues size={11} color={PALETTE.white} />
        </span>
        {team ? (
          <>
            <button
              className="header-crumb"
              title={`Open ${team.name} issues`}
              onClick={() => openTab(teamIssuesTab(team.name))}
            >
              {team.name}
            </button>
            <span className="header-sep">
              <IconArrowRight size={13} color={PALETTE.dim} />
            </span>
          </>
        ) : null}
        <button
          className="header-crumb"
          title="Open projects"
          onClick={() => openTab(projectsTab(team ? team.name : null))}
        >
          Projects
        </button>
        <span className="header-sep">
          <IconArrowRight size={13} color={PALETTE.dim} />
        </span>
        <IconCube size={15} color={PALETTE.icon} />
        <span className="header-title">{project.name}</span>
        <button
          className="header-icon"
          title={favourite ? "Remove from favourites" : "Add to favourites"}
          onClick={() =>
            void run({
              type: "SetProjectFavourite",
              name: project.name,
              favourite: !favourite,
            })
          }
        >
          {favourite ? <IconStarFilled size={15} /> : <IconStar size={15} color={PALETTE.icon} />}
        </button>
        <button className="header-icon">
          <IconMore size={15} color={PALETTE.icon} />
        </button>
      </div>
      <div className="header-right">
        <span className="round-btn">
          <IconArrowRight size={15} color={PALETTE.icon} />
        </span>
        <span className="round-btn">
          <IconCube size={15} color={PALETTE.icon} />
        </span>
      </div>
    </header>
  );
}

export { childProgress, ProgressRing };
