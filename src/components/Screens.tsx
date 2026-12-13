import { useState } from "react";
import { useApp } from "../store";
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
  StatusIcon,
} from "./Icons";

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
  const projects = store.projects.filter((p) => !p.archived);

  return (
    <>
      <div className="viewtabs">
        <div className="viewtabs-left">
          <button className="viewtab on">All projects</button>
          <button className="viewtab-gear" title="View settings">
            <IconGear size={14} color="#8a8f98" />
          </button>
        </div>
        <div className="viewtabs-right" />
      </div>
      <div className="table">
        <div className="table-head">
          <span>Name</span>
          <span>Health</span>
          <span>Priority</span>
          <span>Lead</span>
          <span>Target date</span>
          <span>Issues</span>
          <span>Status</span>
        </div>
        {projects.map((p) => {
          const issues = store.issues.filter((i) => i.project === p.name);
          const lead = store.members.find((m) => m.name === p.lead);
          return (
            <div className="table-row" key={p.name} onClick={() => onOpenProject(p)}>
              <span className="cell-name">
                <IconCube size={15} color="#8a8f98" />
                {p.name}
              </span>
              <span className="cell-health">
                {p.health ? (
                  <>
                    <i className="health-dot" style={{ background: HEALTH_DOT[p.health] }} />
                    {p.health === "OnTrack" ? "On track" : p.health === "AtRisk" ? "At risk" : "Off track"}
                  </>
                ) : (
                  <span className="dim">No health</span>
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
                ) : (
                  <span className="dim">No lead</span>
                )}
              </span>
              <span className="cell-target">
                {p.target !== null ? formatDay(p.target) : <span className="dim">No target</span>}
              </span>
              <span className="cell-issues">{issues.length}</span>
              <span className="cell-status">
                <StatusIcon status="Backlog" size={14} />
                {p.status}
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
