import { useState } from "react";
import { useApp } from "../store";
import { describeView, issuesForSavedView, visibleIssues, PRIORITY_ORDER, STATUS_LABEL } from "../selectors";
import "../styles/screens.css";
import type { Issue, Project, SavedView, Status } from "../backend/types";
import {
  Avatar,
  IconAt,
  IconComment,
  IconCube,
  IconGear,
  IconInbox,
  IconPerson,
  IconPlus,
  IconReview,
  IconStatusChange,
  IconViews,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
} from "./Icons";

type SortKey = "name" | "health" | "priority" | "lead" | "target" | "issues" | "status";

function formatDay(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function daysAgo(day: number): string {
  const n = Math.floor(Date.now() / 86400000) - day;
  if (n <= 0) return "today";
  if (n === 1) return "1d ago";
  return `${n}d ago`;
}

const HEALTH_DOT: Record<string, string> = {
  OnTrack: "#4cb782",
  AtRisk: "#f2c94c",
  OffTrack: "#eb5757",
};

export function ProjectsScreen({
  team = null,
  onOpenProject,
}: {
  /** A team screen shows only that team's projects. */
  team?: string | null;
  onOpenProject: (p: Project) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);

  const issuesOf = (p: Project) => store.issues.filter((i) => i.project === p.name && !i.deleted);
  const progressOf = (p: Project) => {
    const issues = issuesOf(p);
    const done = issues.filter((i) => i.status === "Done").length;
    return issues.length === 0 ? 0 : Math.round((done / issues.length) * 100);
  };
  const leadOf = (p: Project) => store.members.find((m) => m.name === p.lead) ?? null;
  const healthRank = (p: Project) =>
    p.health === "OffTrack" ? 0 : p.health === "AtRisk" ? 1 : p.health === "OnTrack" ? 2 : 3;

  const projects = store.projects
    .filter((p) => (team ? p.team === team : true))
    .filter((p) => (archived ? true : !p.archived))
    .sort((a, b) => {
      if (!sort) return 0;
      const by: Record<SortKey, (p: Project) => string | number> = {
        name: (p) => p.name.toLowerCase(),
        health: healthRank,
        priority: (p) => PRIORITY_ORDER.indexOf(p.priority),
        lead: (p) => (p.lead ?? "\uffff").toLowerCase(),
        target: (p) => p.target ?? Number.MAX_SAFE_INTEGER,
        issues: (p) => issuesOf(p).length,
        status: progressOf,
      };
      const x = by[sort.key](a);
      const y = by[sort.key](b);
      const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return cmp * sort.dir;
    });

  const header = (key: SortKey, label: string) => (
    <button
      className={sort?.key === key ? "th on" : "th"}
      onClick={() =>
        setSort((s) =>
          s?.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 },
        )
      }
    >
      {label}
      {sort?.key === key ? <span className="th-arrow">{sort.dir === 1 ? "↑" : "↓"}</span> : null}
    </button>
  );

  return (
    <>
      <div className="viewtabs">
        <div className="viewtabs-left">
          <button className="viewtab on">All projects</button>
          <button className="viewtab-gear" title="View settings">
            <IconGear size={14} color="#8a8f98" />
          </button>
        </div>
        <div className="viewtabs-right">
          <button
            className={archived ? "viewtab on" : "viewtab"}
            title="Show archived projects"
            onClick={() => setArchived((v) => !v)}
          >
            Archived
          </button>
        </div>
      </div>
      <div className="table">
        <div className="table-head">
          {header("name", "Name")}
          {header("health", "Health")}
          {header("priority", "Priority")}
          {header("lead", "Lead")}
          {header("target", "Target date")}
          {header("issues", "Issues")}
          {header("status", "Status")}
        </div>
        {projects.map((p) => {
          const issues = issuesOf(p);
          const lead = leadOf(p);
          const percent = progressOf(p);
          return (
            <div
              className={p.archived ? "table-row archived" : "table-row"}
              key={p.name}
              onClick={() => onOpenProject(p)}
            >
              <span className="cell-name">
                <IconCube size={15} color={`rgb(${p.rgb.join(",")})`} />
                {p.name}
                {p.archived ? <span className="archived-tag">Archived</span> : null}
              </span>
              <span className="cell-health">
                {p.health ? (
                  <>
                    <i className="health-dot" style={{ background: HEALTH_DOT[p.health] }} />
                    {p.health === "OnTrack" ? "On track" : p.health === "AtRisk" ? "At risk" : "Off track"}
                  </>
                ) : (
                  <>
                    <i className="health-ring" />
                    <span className="dim">No updates</span>
                  </>
                )}
              </span>
              <span className="cell-priority">
                <PriorityIcon priority={p.priority} size={14} />
              </span>
              <span className="cell-lead">
                {lead ? (
                  <>
                    <Avatar initials={lead.initials} rgb={lead.rgb} size={16} />
                    {lead.name}
                  </>
                ) : null}
              </span>
              <span className="cell-target">
                {p.target !== null ? formatDay(p.target) : null}
              </span>
              <span className="cell-issues">{issues.length}</span>
              <span className="cell-status" title={p.status}>
                <ProgressRing done={percent} total={100} size={14} />
                {percent}%
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function ViewsScreen({
  tab,
  onTab,
  onOpenView,
}: {
  tab: "issues" | "projects";
  onTab: (next: "issues" | "projects") => void;
  onOpenView: (view: SavedView) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [project, setProject] = useState<string>("");
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [mine, setMine] = useState(false);

  // A view pinned to a project belongs under Projects; the rest are issue views.
  const views = store.views.filter((v) => (tab === "projects" ? v.project !== null : v.project === null));
  const me = store.me;

  const openCreate = () => {
    setName("");
    setProject("");
    setStatuses([]);
    setMine(false);
    setCreating(true);
  };

  const submit = () => {
    const title = name.trim();
    if (!title) return;
    void run({
      type: "CreateView",
      name: title,
      view: {
        name: title,
        filter_label: null,
        filter_status: statuses,
        project: project || null,
        mine,
      },
    });
    setCreating(false);
  };

  const toggleStatus = (s: Status) =>
    setStatuses((current) =>
      current.includes(s) ? current.filter((x) => x !== s) : [...current, s],
    );

  return (
    <>
      <div className="viewtabs">
        <div className="viewtabs-left">
          <button
            className={`viewtab${tab === "issues" ? " on" : ""}`}
            onClick={() => onTab("issues")}
          >
            Issues
          </button>
          <button
            className={`viewtab${tab === "projects" ? " on" : ""}`}
            onClick={() => onTab("projects")}
          >
            Projects
          </button>
          <button className="viewtab-gear" title="View settings">
            <IconGear size={14} color="#8a8f98" />
          </button>
        </div>
        <div className="viewtabs-right" />
      </div>
      {creating ? (
        <div className="view-create">
          <input
            className="view-name"
            value={name}
            placeholder="View name"
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setCreating(false);
              }
            }}
          />
          <div className="view-fields">
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Any project</option>
              {store.projects
                .filter((p) => !p.archived)
                .map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
            </select>
            <div className="view-statuses">
              {(["Backlog", "Todo", "InProgress", "InReview", "Done"] as Status[]).map((s) => (
                <button
                  key={s}
                  className={statuses.includes(s) ? "view-status on" : "view-status"}
                  onClick={() => toggleStatus(s)}
                >
                  <StatusIcon status={s} size={12} />
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <label className="view-mine">
              <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
              Assigned to me
            </label>
          </div>
          <div className="empty-actions">
            <button className="btn-primary" disabled={!name.trim()} onClick={submit}>
              Save view
            </button>
            <button className="btn-ghost" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      <div className="empty-state">
        {views.length === 0 ? (
          <>
            <div className="empty-art" />
            <h2>Create a view</h2>
            <p>
              Save a filtered, grouped and ordered look at your issues so you can come back to it.
            </p>
            {creating ? null : (
              <div className="empty-actions">
                <button className="btn-primary" onClick={openCreate}>
                  <IconPlus size={13} color="#fff" />
                  Create new view
                </button>
                <button className="btn-ghost">Documentation</button>
              </div>
            )}
          </>
        ) : (
          <div className="views-list">
            {views.map((v) => {
              const count = issuesForSavedView(visibleIssues(store), v, me).length;
              return (
                <button className="view-row" key={v.name} onClick={() => onOpenView(v)}>
                  <IconViews size={15} color="#8a8f98" />
                  <span className="view-row-name">{v.name}</span>
                  <span className="view-row-desc">{describeView(v)}</span>
                  <span className="view-row-count">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

export function InboxScreen({ onOpenIssue }: { onOpenIssue: (issue: Issue) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [selected, setSelected] = useState<number | null>(null);

  // A notification is read by one person; a file written before it carried a
  // recipient counts as the current person's.
  const mine = (n: { to: string }) => n.to === "" || n.to === store.me;
  const rows = [...store.notifications]
    .filter((n) => mine(n))
    .filter((n) => {
      const issue = store.issues.find((i) => i.number === n.issue);
      return !issue || !issue.deleted;
    })
    .sort((a, b) => b.day - a.day || b.id - a.id);
  const current = rows.find((n) => n.id === selected) ?? null;
  const issueOf = (n: { issue: number }) => store.issues.find((i) => i.number === n.issue);
  const unread = rows.filter((n) => !n.read).length;
  const kindIcon = (kind: string, size = 15) =>
    kind === "Mention" ? (
      <IconAt size={size} color="#8a8f98" />
    ) : kind === "Assigned" ? (
      <IconPerson size={size} color="#8a8f98" />
    ) : kind === "StatusChange" ? (
      <IconStatusChange size={size} color="#8a8f98" />
    ) : kind === "Review" ? (
      <IconReview size={size} color="#8a8f98" />
    ) : (
      <IconComment size={size} color="#8a8f98" />
    );

  const verb = (kind: string) =>
    kind === "Comment"
      ? "commented on"
      : kind === "Mention"
        ? "mentioned you in"
        : kind === "Assigned"
          ? "assigned you"
          : kind === "StatusChange"
            ? "changed the status of"
            : "requested your review of";

  return (
    <div className="inbox">
      <div className="inbox-list">
        <div className="inbox-head">
          <span className="inbox-head-title">Inbox</span>
          {unread > 0 ? (
            <button className="inbox-mark" onClick={() => void run({ type: "MarkNotificationsRead" })}>
              Mark all as read
            </button>
          ) : null}
        </div>
        {rows.map((n) => {
          const issue = issueOf(n);
          const identifier = issue
            ? `${store.teams.find((t) => t.name === issue.team)?.key ?? store.teams[0]?.key ?? "ISS"}-${issue.number}`
            : "an issue";
          return (
            <button
              key={n.id}
              className={`inbox-row${selected === n.id ? " on" : ""}${n.read ? "" : " unread"}`}
              onClick={() => {
                setSelected(n.id);
                if (!n.read) void run({ type: "SetNotificationRead", id: n.id });
              }}
            >
              <span className="inbox-dot" />
              {kindIcon(n.kind)}
              <span className="inbox-text">
                <b>{n.actor}</b>
                <span className="inbox-preview">
                  {verb(n.kind)} {identifier}
                  {n.body ? ` · ${n.body}` : ""}
                </span>
                <span className="inbox-when">{daysAgo(n.day)}</span>
              </span>
            </button>
          );
        })}
        {rows.length === 0 ? <div className="inbox-empty">You are all caught up</div> : null}
      </div>
      <div className="inbox-detail">
        {current ? (
          <div className="inbox-card">
            <div className="inbox-card-head">
              {kindIcon(current.kind, 18)}
              <b>{current.actor}</b>
              <span className="inbox-card-when">{daysAgo(current.day)}</span>
            </div>
            <p className="inbox-card-line">
              {verb(current.kind)}{" "}
              {(() => {
                const issue = issueOf(current);
                return issue
                  ? `${store.teams.find((t) => t.name === issue.team)?.key ?? "ISS"}-${issue.number}`
                  : "an issue";
              })()}
            </p>
            {current.body ? <p>{current.body}</p> : null}
            {(() => {
              const issue = issueOf(current);
              if (!issue) return null;
              const key = `${store.teams.find((t) => t.name === issue.team)?.key ?? "ISS"}-${issue.number}`;
              return (
                <button className="inbox-issue" onClick={() => onOpenIssue(issue)}>
                  <StatusIcon status={issue.status} size={14} />
                  <span className="inbox-issue-key">{key}</span>
                  <span className="inbox-issue-title">{issue.title}</span>
                  <span className="inbox-issue-open">Open issue</span>
                </button>
              );
            })()}
          </div>
        ) : (
          <div className="inbox-none">
            <IconInbox size={44} color="#3a3b3f" />
            <p>No notification selected</p>
            {unread > 0 ? <p className="inbox-unread-count">{unread} unread</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}
