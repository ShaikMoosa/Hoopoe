import { useMemo, useState } from "react";
import { useApp, displayFor } from "../store";
import { childProgress } from "../selectors";
import "../styles/project.css";
import type { Issue, Project } from "../backend/types";
import {
  Avatar,
  IconArrowRight,
  IconCalendar,
  IconChevronDown,
  IconCube,
  IconDisplay,
  IconFilter,
  IconHash,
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

export function ProjectRail({ project }: { project: Project }) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const issues = store.issues.filter((i) => i.project === project.name);
  const done = issues.filter((i) => i.status === "Done").length;
  const byAssignee = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of issues) {
      const k = i.assignee ?? "No assignee";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [issues]);

  return (
    <aside className="project-rail">
      <RailCard title="Properties" action={<IconPlus size={13} color="#8a8f98" />}>
        <PropRow label="Status">
          <StatusIcon status="Backlog" size={14} />
          {project.status}
        </PropRow>
        <PropRow label="Priority">
          <PriorityIcon priority={project.priority} size={14} />
          {project.priority}
        </PropRow>
        <PropRow label="Lead">
          <IconPerson size={14} color="#6b6b6b" />
          <span className="dim">{project.lead ?? "Add lead"}</span>
        </PropRow>
        <PropRow label="Members">
          <IconPerson size={14} color="#6b6b6b" />
          <span className="dim">{project.members.length ? `${project.members.length} members` : "Add members"}</span>
        </PropRow>
        <PropRow label="Dates">
          <IconCalendar size={14} color="#8a8f98" />
          <span className="dim">Start</span>
          <IconArrowRight size={12} color="#6b6b6b" />
          <IconCalendar size={14} color="#8a8f98" />
          <span className="dim">Target</span>
        </PropRow>
        <PropRow label="Slack">
          <IconHash size={14} color="#6b6b6b" />
          <span className="dim">Slack channel</span>
        </PropRow>
        <PropRow label="Labels">
          <IconTag size={14} color="#6b6b6b" />
          <span className="dim">Add label</span>
        </PropRow>
      </RailCard>

      <RailCard title="Milestones" action={<IconPlus size={13} color="#8a8f98" />}>
        <p className="rail-note">
          Add milestones to organize work within your project and break it into more granular
          stages. <span className="link">Learn more</span>
        </p>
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
          <span className="on">Assignees</span>
          <span>Labels</span>
        </div>
        <div className="progress-list">
          {byAssignee.slice(0, 4).map(([name, count]) => {
            const member = store.members.find((m) => m.name === name);
            return (
              <div className="progress-row" key={name}>
                {member ? (
                  <Avatar initials={member.initials} rgb={member.rgb} size={16} />
                ) : (
                  <IconPerson size={16} color="#6b6b6b" />
                )}
                <span className={member ? "" : "dim"}>{name}</span>
                <span className="count">{count}</span>
              </div>
            );
          })}
        </div>
      </RailCard>

      <RailCard title="Activity" action={<span className="see-all">See all</span>}>
        <div className="rail-activity">
          {project.updates.slice(0, 2).map((u, i) => (
            <p key={i}>
              <b>{u.author}</b> commented &ldquo;{u.body}&rdquo; · Nov 21
            </p>
          ))}
          <p>
            <b>{store.me}</b> created the project · Nov 21
          </p>
        </div>
      </RailCard>
    </aside>
  );
}

function Overview({ project }: { project: Project }) {
  return (
    <div className="project-overview">
      <span className="project-icon">
        <IconCube size={18} color="#8a8f98" />
      </span>
      <h1>{project.name}</h1>
      <p className="project-summary">{project.description}</p>
      <div className="project-chips">
        <span className="chip">
          <StatusIcon status="Backlog" size={13} />
          {project.status}
        </span>
        <span className="chip">
          <PriorityIcon priority={project.priority} size={13} />
          {project.priority}
        </span>
        <span className="chip">
          <IconPerson size={13} color="#8a8f98" />
          Lead
        </span>
        <span className="chip">
          <IconPerson size={13} color="#8a8f98" />
          Members
        </span>
        <span className="chip">
          <IconCalendar size={13} color="#8a8f98" />
          Target date
        </span>
        <IconPlus size={14} color="#8a8f98" />
      </div>

      {project.resources.length > 0 ? (
        <section className="project-section">
          <h3>
            Resources <IconChevronDown size={12} color="#8a8f98" />
          </h3>
          <div className="resources">
            {project.resources.map((r) => (
              <span className="resource" key={r.label}>
                <IconCube size={13} color="#8a8f98" />
                {r.label}
                <IconArrowRight size={11} color="#6b6b6b" />
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <button className="write-update">
        <IconCube size={14} color="#8a8f98" />
        Write first project update
      </button>

      <section className="project-section">
        <h3>
          Description <IconChevronDown size={12} color="#8a8f98" />
        </h3>
        <div className="project-body">
          {project.description.split(/\n\s*\n/).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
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
      <ProjectRail project={project} />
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
