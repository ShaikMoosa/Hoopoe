import { useEffect, useMemo, useState } from "react";
import { useApp, displayFor } from "../store";
import { childProgress, PRIORITY_LABEL } from "../selectors";
import "../styles/project.css";
import type { Issue, Project, ProjectStatus, Status } from "../backend/types";
import {
  Avatar,
  IconArrowRight,
  IconCalendar,
  IconChevronDown,
  IconClose,
  IconCompose,
  IconCube,
  IconDisplay,
  IconFilter,
  IconTarget,
  IconMore,
  IconPerson,
  IconPlus,
  IconSliders,
  IconStar,
  IconTag,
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
        <IconChevronDown size={12} color="#8a8f98" />
        {action ? <span className="rail-card-action">{action}</span> : null}
      </div>
      {children}
    </section>
  );
}

function PropRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="pprop">
      <span className="pprop-label">{label}</span>
      <span className="pprop-value">{children}</span>
    </div>
  );
}

export function ProjectRail({
  project,
  onSeeAll,
}: {
  project: Project;
  onSeeAll: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const [by, setBy] = useState<"assignees" | "labels">("assignees");
  const issues = store.issues.filter((i) => i.project === project.name);
  const done = issues.filter((i) => i.status === "Done").length;
  const lead = store.members.find((m) => m.name === project.lead);
  const members = project.members
    .map((n) => store.members.find((m) => m.name === n))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  const milestones = store.milestones.filter((m) => m.project === project.name);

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

  if (!snap.ui.railOpen) return null;

  return (
    <aside className="project-rail">
      <RailCard title="Properties" action={<IconPlus size={13} color="#8a8f98" />}>
        <PropRow label="Status">
          <StatusIcon status={PROJECT_STATUS_ICON[project.status]} size={14} />
          {project.status}
        </PropRow>
        <PropRow label="Priority">
          <PriorityIcon priority={project.priority} size={14} />
          {project.priority}
        </PropRow>
        <PropRow label="Lead">
          {lead ? <Avatar initials={lead.initials} rgb={lead.rgb} size={14} /> : <IconPerson size={14} color="#6b6b6b" />}
          <span className={lead ? "" : "dim"}>{lead ? lead.name : "Add lead"}</span>
        </PropRow>
        <PropRow label="Members">
          {members.length ? (
            <span className="chip-avatars">
              {members.slice(0, 3).map((m) => (
                <Avatar key={m.name} initials={m.initials} rgb={m.rgb} size={14} />
              ))}
            </span>
          ) : (
            <IconPerson size={14} color="#6b6b6b" />
          )}
          <span className={members.length ? "" : "dim"}>
            {members.length ? `${members.length}` : "Add members"}
          </span>
        </PropRow>
        <PropRow label="Dates">
          <IconCalendar size={14} color="#8a8f98" />
          <span className={project.start === null ? "dim" : ""}>{fmt(project.start)}</span>
          <IconArrowRight size={12} color="#6b6b6b" />
          <IconCalendar size={14} color="#8a8f98" />
          <span className={project.target === null ? "dim" : ""}>{fmt(project.target)}</span>
        </PropRow>
        <PropRow label="Labels">
          <IconTag size={14} color="#6b6b6b" />
          <span className="dim">No labels</span>
        </PropRow>
      </RailCard>

      <RailCard title="Milestones" action={<IconPlus size={13} color="#8a8f98" />}>
        {milestones.length ? (
          <div className="progress-list">
            {milestones.map((m) => (
              <div className="progress-row" key={m.name}>
                <IconTarget size={14} color="#8a8f98" />
                <span>{m.name}</span>
                <span className="count">{fmt(m.target)}</span>
              </div>
            ))}
          </div>
        ) : (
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
                  <IconPerson size={16} color="#6b6b6b" />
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
        <IconCube size={18} color="#8a8f98" />
      </span>
      <h1>{project.name}</h1>
      <p className="project-summary">{project.description}</p>
      <div className="project-chips">
        <span className="chip">
          <StatusIcon status={PROJECT_STATUS_ICON[project.status]} size={13} />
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
            <IconPerson size={13} color="#8a8f98" />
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
              <IconPerson size={13} color="#8a8f98" />
              <span className="dim">Members</span>
            </>
          )}
        </span>
        <span className="chip">
          <IconCalendar size={13} color="#8a8f98" />
          <span className={project.start !== null || project.target !== null ? "" : "dim"}>
            {datesText(project)}
          </span>
        </span>
        <IconPlus size={14} color="#8a8f98" />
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
          Resources <IconChevronDown size={12} color="#8a8f98" />
          <button
            className="section-add"
            title="Add resource"
            onClick={() => setAdding((v) => !v)}
          >
            <IconPlus size={13} color="#8a8f98" />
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
                <IconCube size={13} color="#8a8f98" />
                {r.label}
                <IconArrowRight size={11} color="#6b6b6b" />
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
                  <IconClose size={12} color="#8a8f98" />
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
          <IconCompose size={14} color="#8a8f98" />
          {newest.length > 0 ? "Write project update" : "Write first project update"}
        </button>
      )}

      <section className="project-section">
        <h3>
          Description <IconChevronDown size={12} color="#8a8f98" />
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

function Activity({ project }: { project: Project }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const [body, setBody] = useState("");
  const [tab, setTab] = useState<"comment" | "update">("comment");
  const me = snap.store.members.find((m) => m.name === snap.store.me);

  const send = () => {
    const text = body.trim();
    if (!text) return;
    setBody("");
    void run({ type: "AddProjectUpdate", project: project.name, body: text, via: null });
  };

  return (
    <div className="project-activity">
      <div className="composer">
        <div className="composer-tabs">
          <span className={tab === "comment" ? "on" : ""} onClick={() => setTab("comment")}>
            Comment
          </span>
          <span className={tab === "update" ? "on" : ""} onClick={() => setTab("update")}>
            Update
          </span>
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

      <h3 className="month">November</h3>
      <div className="timeline">
        {project.updates.map((u, i) => (
          <article className="timeline-card" key={i}>
            <header>
              {me ? <Avatar initials={me.initials} rgb={me.rgb} size={18} /> : null}
              <b>{u.author}</b>
              {u.via ? <span className="via">via {u.via}</span> : null}
              <span className="when">22d ago</span>
            </header>
            <p>{u.body}</p>
          </article>
        ))}
        <p className="created-line">
          <IconCube size={13} color="#8a8f98" />
          <b>{snap.store.me}</b> created the project · Nov 21
        </p>
      </div>
    </div>
  );
}

function IconPaperclip() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M13 7.5l-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.6-5.6a2.2 2.2 0 0 1 3.1 3.1L7.4 8.3a1.1 1.1 0 0 1-1.6-1.6l4.5-4.5"
        stroke="#8a8f98"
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
          <IconSliders size={16} color="#8a8f98" />
        </button>
      </div>
      <div className="viewtabs-right">
        <button className="round-btn" title="Filter">
          <IconFilter size={15} color="#8a8f98" />
        </button>
        <button className="round-btn" title="Group">
          <IconSliders size={15} color="#8a8f98" />
        </button>
        <button
          className={`round-btn${displayOpen ? " on" : ""}`}
          title="Display options"
          data-dop-trigger
          onClick={onDisplay}
        >
          <IconDisplay size={15} color="#c9c9c9" />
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
}: {
  project: Project;
  view: string | null;
  onView: (v: string) => void;
  onOpenIssue: (issue: Issue) => void;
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
          <Activity project={project} />
        ) : (
          <IssueList
            team={project.team}
            view="all"
            project={project.name}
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
  const team = snap.store.teams.find((t) => t.name === project.team);
  return (
    <header className="header">
      <div className="header-left">
        <span
          className="header-team-glyph"
          style={team ? { background: `rgb(${team.rgb.join(",")})` } : undefined}
        >
          <IconPerson size={11} color="#fff" />
        </span>
        <span className="header-sep">
          <IconArrowRight size={13} color="#6b6b6b" />
        </span>
        <IconCube size={15} color="#8a8f98" />
        <span className="header-title">{project.name}</span>
        <button className="header-icon">
          <IconStar size={15} color="#8a8f98" />
        </button>
        <button className="header-icon">
          <IconMore size={15} color="#8a8f98" />
        </button>
      </div>
      <div className="header-right">
        <span className="round-btn">
          <IconArrowRight size={15} color="#8a8f98" />
        </span>
        <span className="round-btn">
          <IconCube size={15} color="#8a8f98" />
        </span>
      </div>
    </header>
  );
}

export { childProgress, ProgressRing };
