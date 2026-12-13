import { useEffect } from "react";
import { activeTab, useApp } from "../store";
import { inTauri } from "../backend";
import type { Snapshot, Tab } from "../backend/types";
import {
  Avatar,
  IconAgent,
  IconArrowLeft,
  IconArrowRight,
  IconAutomations,
  IconBell,
  IconChevronDown,
  IconCompose,
  IconDocuments,
  IconHome,
  IconInbox,
  IconIssues,
  IconMore,
  IconPlus,
  IconProjects,
  IconReviews,
  IconSearch,
  IconSidebar,
  IconStar,
  IconViews,
  IconHelp,
  StatusIcon,
} from "./Icons";

const RAIL = [
  { id: "inbox", label: "Inbox", icon: IconInbox },
  { id: "issues", label: "Issues", icon: IconIssues },
  { id: "reviews", label: "Reviews", icon: IconReviews, count: 1 },
  { id: "documents", label: "Documents", icon: IconDocuments },
  { id: "agent", label: "Agent", icon: IconAgent },
];

const WORKSPACE = [
  { id: "home", label: "Home", icon: IconHome },
  { id: "projects", label: "Projects", icon: IconProjects },
  { id: "views", label: "Views", icon: IconViews },
  { id: "automations", label: "Automations", icon: IconAutomations },
  { id: "more", label: "More", icon: IconMore },
];

const TEAM = [
  { id: "home", label: "Home", icon: IconHome, view: null },
  { id: "issues", label: "Issues", icon: IconIssues, view: "all" },
  { id: "projects", label: "Projects", icon: IconProjects, view: null },
  { id: "views", label: "Views", icon: IconViews, view: null },
];

/** In a browser there is no window frame, so draw the one the app has. */
function WindowChrome({ title }: { title: string }) {
  if (inTauri()) return null;
  return (
    <div className="titlebar">
      <span className="titlebar-icon" />
      <span className="titlebar-text">{title}</span>
      <span className="titlebar-buttons">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

function tabIcon(tab: Tab, snap: Snapshot | null) {
  switch (tab.kind) {
    case "inbox":
      return <IconInbox size={14} />;
    case "projects":
    case "project":
      return <IconProjects size={14} />;
    case "views":
      return <IconViews size={14} />;
    case "issue": {
      const issue = snap?.store.issues.find((i) => String(i.number) === tab.target);
      return issue ? <StatusIcon status={issue.status} size={14} /> : <IconIssues size={14} />;
    }
    default:
      return <IconIssues size={14} />;
  }
}

function TabStrip() {
  const snap = useApp((s) => s.snap);
  const activateTab = useApp((s) => s.activateTab);
  const closeTab = useApp((s) => s.closeTab);
  const openInNewTab = useApp((s) => s.openInNewTab);
  const tabs = snap?.ui.tabs ?? [];
  const team = snap?.store.teams[0]?.name ?? null;
  return (
    <div className="tabstrip">
      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          className={`tab${i === snap?.ui.active ? " on" : ""}`}
          onClick={() => activateTab(i)}
          onAuxClick={(e) => {
            if (e.button === 1) closeTab(tab.id);
          }}
        >
          <span className="tab-icon">{tabIcon(tab, snap)}</span>
          <span className="tab-title">{tab.title}</span>
          <button
            className="tab-close"
            title={`Close ${tab.title}`}
            onClick={(e) => {
              e.stopPropagation();
              closeTab(tab.id);
            }}
          >
            ×
          </button>
        </div>
      ))}
      <button
        className="tab-add"
        title="New tab"
        onClick={() => {
          // A new tab always opens, even when the issues screen is already
          // open, so it takes an id nothing else holds.
          const base = `issues:${team ?? ""}:all`;
          const taken = new Set(tabs.map((t) => t.id));
          let id = base;
          let n = 2;
          while (taken.has(id)) {
            id = `${base}:${n}`;
            n += 1;
          }
          openInNewTab({
            id,
            kind: "issues",
            team,
            target: null,
            view: "all",
            title: "All issues",
          });
        }}
      >
        <IconPlus size={14} />
      </button>
    </div>
  );
}

function Sidebar() {
  const snap = useApp((s) => s.snap);
  const openTab = useApp((s) => s.openTab);
  const goBack = useApp((s) => s.goBack);
  const goForward = useApp((s) => s.goForward);
  const tab = activeTab(snap);
  const me = snap?.store.members.find((m) => m.name === snap.store.me);
  const team = snap?.store.teams[0];
  // What the inbox has not been read yet: only what is addressed to me, and
  // only for issues that are still there.
  const unread = snap
    ? snap.store.notifications.filter(
        (n) =>
          !n.read &&
          (n.to === "" || n.to === snap.store.me) &&
          snap.store.issues.some((i) => i.number === n.issue && !i.deleted),
      ).length
    : 0;

  if (snap && !snap.ui.sidebarOpen) return null;

  const go = (kind: Tab["kind"], view: string | null, title: string, scope: string | null) => {
    openTab({
      id: `${kind}:${scope ?? ""}:${view ?? ""}`,
      kind,
      team: scope,
      target: null,
      view,
      title,
    });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button className="chrome-btn" title="Toggle left sidebar">
          <IconSidebar size={15} />
        </button>
        <button className="chrome-btn back" title="Back" onClick={goBack}>
          <IconArrowLeft size={15} />
        </button>
        <button className="chrome-btn forward" title="Forward" onClick={goForward}>
          <IconArrowRight size={15} />
        </button>
      </div>

      <div className="switcher">
        {me ? <Avatar initials={me.initials} rgb={me.rgb} size={20} /> : null}
        <span className="switcher-name">{me?.handle ?? ""}</span>
        <IconChevronDown size={13} color="#8a8f98" />
        <span className="switcher-actions">
          <IconSearch size={15} color="#8a8f98" />
          <span className="compose">
            <IconCompose size={15} color="#c9c9c9" />
          </span>
        </span>
      </div>

      <nav className="rail">
        {RAIL.map((item) => {
          const Icon = item.icon;
          const on = tab?.kind === item.id && tab?.team === null;
          return (
            <button
              key={item.id}
              className={`rail-item${on ? " on" : ""}`}
              onClick={() =>
                go(item.id as Tab["kind"], item.id === "issues" ? "assigned" : "all", item.label, null)
              }
            >
              <Icon size={16} color={on ? "#ededed" : "#8a8f98"} />
              <span>{item.label}</span>
              {item.id === "inbox" && unread > 0 ? (
                <span className="rail-count">{unread}</span>
              ) : item.count ? (
                <span className="rail-count">{item.count}</span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="rail-section">
        <span>Workspace</span>
        <IconChevronDown size={12} color="#6b6b6b" />
      </div>
      <nav className="rail">
        {WORKSPACE.map((item) => {
          const Icon = item.icon;
          const on = tab?.kind === item.id && tab?.team === null;
          return (
            <button
              key={item.id}
              className={`rail-item${on ? " on" : ""}`}
              onClick={() => go(item.id as Tab["kind"], null, item.label, null)}
            >
              <Icon size={16} color={on ? "#ededed" : "#8a8f98"} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="rail-section">
        <span>Your teams</span>
        <IconChevronDown size={12} color="#6b6b6b" />
        <IconPlus size={13} color="#8a8f98" className="section-plus" />
      </div>
      {team ? (
        <>
          <div className="team-head">
            <span className="team-glyph" style={{ background: `rgb(${team.rgb.join(",")})` }}>
              <IconIssues size={11} color="#fff" />
            </span>
            <span className="team-name">{team.name}</span>
            <IconChevronDown size={12} color="#6b6b6b" />
          </div>
          <nav className="rail team-rail">
            {TEAM.map((item) => {
              const Icon = item.icon;
              const on = tab?.kind === item.id && tab?.team === team.name;
              return (
                <button
                  key={item.id}
                  className={`rail-item${on ? " on" : ""}`}
                  onClick={() => go(item.id as Tab["kind"], item.view, item.label, team.name)}
                >
                  <Icon size={16} color={on ? "#ededed" : "#8a8f98"} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </>
      ) : null}

      <div className="whats-new">
        <div className="whats-new-art" />
        <div className="whats-new-title">What&apos;s new in Hoopoe</div>
        <div className="whats-new-body">Issues, projects and cycles, kept on this machine</div>
      </div>
    </aside>
  );
}

export function Header({
  title,
  context,
  onNewIssue,
}: {
  title: string;
  context: string | null;
  onNewIssue: () => void;
}) {
  const snap = useApp((s) => s.snap);
  const team = snap?.store.teams.find((t) => t.name === context);
  return (
    <header className="header">
      <div className="header-left">
        <span
          className="header-team-glyph"
          style={team ? { background: `rgb(${team.rgb.join(",")})` } : undefined}
        >
          <IconIssues size={11} color="#fff" />
        </span>
        {context ? (
          <>
            <span className="header-context">{context}</span>
            <span className="header-sep">
              <IconArrowRight size={13} color="#6b6b6b" />
            </span>
          </>
        ) : null}
        <span className="header-title">{title}</span>
        <button className="header-icon">
          <IconStar size={15} color="#8a8f98" />
        </button>
      </div>
      <div className="header-right">
        <button className="header-icon">
          <IconBell size={15} color="#8a8f98" />
        </button>
        <button className="new-issue" onClick={onNewIssue}>
          <IconPlus size={13} color="#8a8f98" />
          <span>New issue</span>
        </button>
      </div>
    </header>
  );
}

export function ShellFrame({
  title,
  sidebar,
  onHelp,
  children,
}: {
  title: string;
  sidebar: React.ReactNode;
  onHelp?: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    document.title = title;
    if (inTauri()) {
      void import("@tauri-apps/api/core").then(({ invoke }) => invoke("set_title", { title }));
    }
  }, [title]);

  return (
    <div className="app">
      <WindowChrome title={title} />
      <div className="body">
        {sidebar}
        <div className="main">
          <TabStrip />
          <main className="content">{children}</main>
        </div>
      </div>
      <div className="status-corner">
        <IconAgent size={13} color="#8a8f98" />
        <span>Agent</span>
        <button className="status-help" title="Keyboard shortcuts" onClick={onHelp}>
          <IconHelp size={14} color="#8a8f98" />
        </button>
      </div>
    </div>
  );
}

export function Shell({ children, onHelp }: { children: React.ReactNode; onHelp?: () => void }) {
  const snap = useApp((s) => s.snap);
  const tab = activeTab(snap);
  const title = tab ? `${tab.team ?? "Hoopoe"} › ${tab.title}` : "Hoopoe";
  return (
    <ShellFrame title={title} sidebar={<Sidebar />} onHelp={onHelp}>
      {children}
    </ShellFrame>
  );
}
