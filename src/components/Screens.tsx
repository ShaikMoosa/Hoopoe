import { useState } from "react";
import { useApp } from "../store";
import { PRIORITY_ORDER } from "../selectors";
import "../styles/screens.css";
import type { Issue, Project } from "../backend/types";
import {
  Avatar,
  IconCube,
  IconGear,
  IconInbox,
  IconPerson,
  IconPlus,
  PriorityIcon,
  ProgressRing,
} from "./Icons";

type SortKey = "name" | "health" | "priority" | "lead" | "target" | "issues" | "status";

function formatDay(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

const HEALTH_DOT: Record<string, string> = {
  OnTrack: "#4cb782",
  AtRisk: "#f2c94c",
  OffTrack: "#eb5757",
};

export function ProjectsScreen({ onOpenProject }: { onOpenProject: (p: Project) => void }) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);

  const issuesOf = (p: Project) => store.issues.filter((i) => i.project === p.name);
  const progressOf = (p: Project) => {
    const issues = issuesOf(p);
    const done = issues.filter((i) => i.status === "Done").length;
    return issues.length === 0 ? 0 : Math.round((done / issues.length) * 100);
  };
  const leadOf = (p: Project) => store.members.find((m) => m.name === p.lead) ?? null;
  const healthRank = (p: Project) =>
    p.health === "OffTrack" ? 0 : p.health === "AtRisk" ? 1 : p.health === "OnTrack" ? 2 : 3;

  const projects = store.projects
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

export function ViewsScreen() {
  const snap = useApp((s) => s.snap)!;
  const views = snap.store.views;
  return (
    <>
      <div className="viewtabs">
        <div className="viewtabs-left">
          <button className="viewtab on">Issues</button>
          <button className="viewtab">Projects</button>
          <button className="viewtab-gear" title="View settings">
            <IconGear size={14} color="#8a8f98" />
          </button>
        </div>
        <div className="viewtabs-right" />
      </div>
      <div className="empty-state">
        {views.length === 0 ? (
          <>
            <div className="empty-art" />
            <h2>Create a view</h2>
            <p>Save a filtered, grouped and ordered look at your issues so you can come back to it.</p>
            <div className="empty-actions">
              <button className="btn-primary">
                <IconPlus size={13} color="#fff" />
                Create new view
              </button>
              <button className="btn-ghost">Documentation</button>
            </div>
          </>
        ) : (
          <div className="views-list">
            {views.map((v) => (
              <div className="view-row" key={v.name}>
                {v.name}
              </div>
            ))}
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

  const rows = store.notifications;
  const current = rows.find((n) => n.id === selected) ?? null;

  return (
    <div className="inbox">
      <div className="inbox-list">
        {rows.map((n) => {
          const issue = store.issues.find((i) => i.number === n.issue);
          return (
            <button
              key={n.id}
              className={`inbox-row${selected === n.id ? " on" : ""}${n.read ? "" : " unread"}`}
              onClick={() => {
                setSelected(n.id);
                void run({ type: "MarkNotificationsRead" });
              }}
            >
              <IconInbox size={15} color="#8a8f98" />
              <span className="inbox-text">
                <b>{n.actor}</b> {n.kind === "Comment" ? "commented on" : "mentioned you in"}{" "}
                {issue ? `${store.teams[0]?.key ?? "ISS"}-${issue.number}` : "an issue"}
                <span className="inbox-when">{formatDay(n.day)}</span>
              </span>
            </button>
          );
        })}
        {rows.length === 0 ? <div className="inbox-empty">You are all caught up</div> : null}
      </div>
      <div className="inbox-detail">
        {current ? (
          <div className="inbox-card">
            <h3>{current.actor}</h3>
            <p>{current.body}</p>
            <button
              className="btn-ghost"
              onClick={() => {
                const issue = store.issues.find((i) => i.number === current.issue);
                if (issue) onOpenIssue(issue);
              }}
            >
              Open issue
            </button>
          </div>
        ) : (
          <div className="inbox-none">
            <IconPerson size={28} color="#3a3b3f" />
            <p>No notification selected</p>
          </div>
        )}
      </div>
    </div>
  );
}
