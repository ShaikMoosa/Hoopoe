import { useEffect, useState } from "react";
import { isSnoozed } from "../selectors";
import { arrowMenuKeys } from "../menus";
import { PALETTE } from "../palette";
import logo from "../../assets/logo.png";
import { activeTab, useApp } from "../store";
import { inTauri } from "../backend";
import type { ReactNode } from "react";
import { CrumbSep, TeamCrumb, TeamGlyph } from "./Crumbs";
import type { Snapshot, Tab } from "../backend/types";
import {
  Avatar,
  IconArrowLeft,
  IconArrowRight,
  IconChevronDown,
  IconCompose,
  IconDocuments,
  IconHome,
  IconInbox,
  IconIssues,
  IconMore,
  IconPerson,
  IconPlus,
  IconProjects,
  IconReviews,
  IconSearch,
  IconSidebar,
  IconSliders,
  IconTarget,
  IconInitiatives,
  IconStar,
  IconStarFilled,
  IconViews,
  IconHelp,
  StatusIcon,
} from "./Icons";

const RAIL = [
  { id: "inbox", label: "Inbox", icon: IconInbox },
  { id: "issues", label: "Issues", icon: IconIssues },
  { id: "reviews", label: "Reviews", icon: IconReviews },
  { id: "documents", label: "Documents", icon: IconDocuments },
];

const WORKSPACE = [
  { id: "home", label: "Home", icon: IconHome },
  { id: "projects", label: "Projects", icon: IconProjects },
  { id: "initiatives", label: "Initiatives", icon: IconInitiatives },
  { id: "views", label: "Views", icon: IconViews },
  { id: "cycles", label: "Cycles", icon: IconTarget },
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
      <img className="titlebar-icon" src={logo} alt="" />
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
    case "documents":
    case "document":
      return <IconDocuments size={14} />;
    case "reviews":
      return <IconReviews size={14} />;
    case "search":
    case "triage":
    case "drafts":
      return <IconInbox size={14} />;
    case "members":
    case "teams":
    case "customize":
      return <IconPerson size={14} />;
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
  const setUi = useApp((s) => s.setUi);
  const startSplit = useApp((s) => s.startSplit);
  const tabs = snap?.ui.tabs ?? [];
  const team = snap?.store.teams[0]?.name ?? null;
  return (
    <div className="tabstrip">
      {snap && !snap.ui.sidebarOpen ? (
        <button
          className="tab-add"
          title="Show left sidebar"
          onClick={() => setUi({ sidebarOpen: true })}
        >
          <IconSidebar size={15} />
        </button>
      ) : null}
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
        title={snap?.ui.splitTab ? "Close split view" : "Split view"}
        onClick={() => {
          if (!snap) return;
          if (snap.ui.splitTab) void setUi({ splitTab: null });
          else startSplit();
        }}
      >
        <IconSliders size={14} />
      </button>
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

/** The sidebar sections Customize sidebar can hide. */
export const SIDEBAR_SECTIONS = [
  { id: "personal", label: "Personal" },
  { id: "workspace", label: "Workspace" },
  { id: "teams", label: "Your teams" },
];

function Sidebar() {
  const snap = useApp((s) => s.snap);
  const openTab = useApp((s) => s.openTab);
  const openInNewTab = useApp((s) => s.openInNewTab);
  const goBack = useApp((s) => s.goBack);
  const goForward = useApp((s) => s.goForward);
  const setUi = useApp((s) => s.setUi);
  const run = useApp((s) => s.run);
  const tab = activeTab(snap);
  /** Only one sidebar menu is ever open. */
  const [openMenu, setOpenMenu] = useState<"switcher" | "more" | null>(null);
  const [customizing, setCustomizing] = useState(false);
  const [teamForm, setTeamForm] = useState<{
    name: string;
    key: string;
    keyTouched: boolean;
  } | null>(null);
  const me = snap?.store.members.find((m) => m.name === snap.store.me);
  // What the inbox has not been read yet: only what is addressed to me, and
  // only for issues that are still there.
  const unread = snap
    ? snap.store.notifications.filter(
        (n) =>
          !n.read &&
          !isSnoozed(n) &&
          (n.to === "" || n.to === snap.store.me) &&
          snap.store.issues.some((i) => i.number === n.issue && !i.deleted),
      ).length
    : 0;
  // What waits for review is an open pull request on a live issue.
  const reviews = snap
    ? snap.store.issues.filter(
        (i) =>
          !i.deleted &&
          i.links.some((l) => l.kind === "PullRequest" && l.state === "Open") &&
          !snap.store.projects.some((p) => p.archived && p.name === i.project),
      ).length
    : 0;
  const hidden = snap?.ui.sidebarHidden ?? [];
  const shows = (id: string) => !hidden.includes(id);
  const toggleSection = (id: string) =>
    setUi({ sidebarHidden: shows(id) ? [...hidden, id] : hidden.filter((h) => h !== id) });

  // A menu closes on Escape or a click outside it.
  useEffect(() => {
    if (!openMenu && !customizing) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-side-menu]")) return;
      setOpenMenu(null);
    };
      const onKey = (e: KeyboardEvent) => {
      if (arrowMenuKeys(e, document.querySelector(".side-menu"))) return;
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpenMenu(null);
      setCustomizing(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [openMenu, customizing]);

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
  /** A screen with a default view opens that view instead of the plain list. */
  const openDefaultView = (kind: "issues" | "projects"): boolean => {
    const name = snap?.ui.defaultView?.[kind];
    if (!name) return false;
    const view = snap?.store.views.find((v) => v.name === name);
    if (!view) return false;
    openTab({
      id: `view:${view.name}`,
      kind: "view",
      team: null,
      target: view.name,
      view: null,
      title: view.name,
    });
    return true;
  };
  const openSettings = () => {
    setOpenMenu(null);
    openInNewTab({
      id: "settings:overview",
      kind: "settings",
      team: null,
      target: "overview",
      view: null,
      title: "Settings › Overview",
    });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button
          className="chrome-btn"
          title="Toggle left sidebar"
          onClick={() => setUi({ sidebarOpen: false })}
        >
          <IconSidebar size={15} />
        </button>
        <button className="chrome-btn back" title="Back" onClick={goBack}>
          <IconArrowLeft size={15} />
        </button>
        <button className="chrome-btn forward" title="Forward" onClick={goForward}>
          <IconArrowRight size={15} />
        </button>
      </div>

      <div className="switcher-wrap" data-side-menu>
        <button
          className="switcher"
          title={me ? `${snap?.store.workspace ?? ""} · you are ${me.name}` : undefined}
          onClick={() => setOpenMenu((v) => (v === "switcher" ? null : "switcher"))}
        >
          {me ? <Avatar initials={me.initials} rgb={me.rgb} size={20} /> : null}
          {/* The menu is the workspace's, so the button names the workspace. */}
          <span className="switcher-name">{snap?.store.workspace ?? ""}</span>
          <IconChevronDown size={13} color={PALETTE.icon} />
          <span className="switcher-actions">
            <IconSearch size={15} color={PALETTE.icon} />
            <span className="compose">
              <IconCompose size={15} color={PALETTE.body} />
            </span>
          </span>
        </button>
        {openMenu === "switcher" ? (
          <div className="side-menu">
            <button className="side-menu-item" onClick={openSettings}>
              Workspace settings
            </button>
            <button
              className="side-menu-item"
              onClick={() => {
                setOpenMenu(null);
                setCustomizing(true);
              }}
            >
              Customize sidebar
            </button>
            <button
              className="side-menu-item"
              onClick={() => {
                setOpenMenu(null);
                openInNewTab({
                  id: "members::all",
                  kind: "members",
                  team: null,
                  target: null,
                  view: "all",
                  title: "Members",
                });
              }}
            >
              Invite and manage members
            </button>
            <span className="side-menu-note">One local workspace, no account.</span>
          </div>
        ) : null}
      </div>

      <div className="sidebar-body">
        {shows("personal") ? (
        <nav className="rail">
          {RAIL.map((item) => {
            const Icon = item.icon;
            const on =
              (tab?.kind === item.id && tab?.team === null) ||
              (item.id === "cycles" && tab?.kind === "cycle");
            const count = item.id === "inbox" ? unread : item.id === "reviews" ? reviews : 0;
            return (
              <button
                key={item.id}
                className={`rail-item${on ? " on" : ""}`}
                onClick={() =>
                  (item.id === "issues" && openDefaultView("issues")) ||
                  go(item.id as Tab["kind"], item.id === "issues" ? "assigned" : "all", item.label, null)
                }
              >
                <Icon size={16} color={on ? PALETTE.heading : PALETTE.icon} />
                <span>{item.label}</span>
                {count > 0 ? <span className="rail-count">{count}</span> : null}
              </button>
            );
          })}
        </nav>
      ) : null}

      {shows("workspace") ? (
        <>
          <div className="rail-section">
            <span>Workspace</span>
            <IconChevronDown size={12} color={PALETTE.dim} />
          </div>
          <nav className="rail">
            {WORKSPACE.map((item) => {
              // Initiatives shows once the feature is on in Settings, which
              // is what that setting promises.
              if (item.id === "initiatives" && !snap?.store.initiatives_enabled) return null;
              const Icon = item.icon;
              const on =
              (tab?.kind === item.id && tab?.team === null) ||
              (item.id === "cycles" && tab?.kind === "cycle");
              if (item.id === "more") {
                return (
                  <div className="side-menu-wrap" data-side-menu key={item.id}>
                    <button
                      className={`rail-item${openMenu === "more" ? " on" : ""}`}
                      onClick={() => setOpenMenu((v) => (v === "more" ? null : "more"))}
                    >
                      <Icon size={16} color={openMenu === "more" ? PALETTE.heading : PALETTE.icon} />
                      <span>{item.label}</span>
                    </button>
                    {openMenu === "more" ? (
                      <div className="side-menu is-right">
                        <button
                          className="side-menu-item"
                          onClick={() => {
                            setOpenMenu(null);
                            openInNewTab({
                              id: "members::all",
                              kind: "members",
                              team: null,
                              target: null,
                              view: null,
                              title: "Members",
                            });
                          }}
                        >
                          Members
                        </button>
                        <button
                          className="side-menu-item"
                          onClick={() => {
                            setOpenMenu(null);
                            openInNewTab({
                              id: "teams::all",
                              kind: "teams",
                              team: null,
                              target: null,
                              view: null,
                              title: "Teams",
                            });
                          }}
                        >
                          Teams
                        </button>
                        <button
                          className="side-menu-item"
                          onClick={() => {
                            setOpenMenu(null);
                            openInNewTab({
                              id: "customize::all",
                              kind: "customize",
                              team: null,
                              target: null,
                              view: null,
                              title: "Customize sidebar",
                            });
                          }}
                        >
                          Customize sidebar
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              }
              return (
                <button
                  key={item.id}
                  className={`rail-item${on ? " on" : ""}`}
                  onClick={() =>
                    (item.id === "projects" && openDefaultView("projects")) ||
                    go(item.id as Tab["kind"], null, item.label, null)
                  }
                >
                  <Icon size={16} color={on ? PALETTE.heading : PALETTE.icon} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </>
      ) : null}

      {shows("teams") ? (
        <>
          <div className="rail-section">
            <span>Your teams</span>
            <IconChevronDown size={12} color={PALETTE.dim} />
            <button
              className="section-plus"
              title="Add a team"
              onClick={() =>
                setTeamForm(teamForm ? null : { name: "", key: "", keyTouched: false })
              }
            >
              <IconPlus size={13} color={PALETTE.icon} />
            </button>
          </div>
          {teamForm ? (() => {
            const name = teamForm.name.trim();
            const key = teamForm.key.trim().toUpperCase();
            const taken =
              name !== "" &&
              (snap?.store.teams ?? []).some((t) => t.name === name || t.key === key);
            const ready = name !== "" && key !== "" && !taken;
            const submit = () => {
              if (!ready) return;
              void run({ type: "CreateTeam", name, key });
              setTeamForm(null);
            };
            return (
              <div className="team-form">
                <input
                  value={teamForm.name}
                  placeholder="Team name"
                  autoFocus
                  onChange={(e) =>
                    setTeamForm({
                      ...teamForm,
                      name: e.target.value,
                      key: teamForm.keyTouched
                        ? teamForm.key
                        : e.target.value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase(),
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setTeamForm(null);
                    else if (e.key === "Enter") submit();
                  }}
                />
                <input
                  value={teamForm.key}
                  placeholder="Key"
                  onChange={(e) =>
                    setTeamForm({
                      ...teamForm,
                      key: e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase(),
                      keyTouched: true,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setTeamForm(null);
                    else if (e.key === "Enter") submit();
                  }}
                />
                <button className="btn-primary" disabled={!ready} onClick={submit}>
                  Add
                </button>
                {taken ? <span className="team-form-note">That name or key is taken</span> : null}
              </div>
            );
          })() : null}
          {(snap?.store.teams ?? []).map((team) => (
            <div key={team.name}>
              <div className={`team-head${tab?.team === team.name ? " on" : ""}`}>
                <span className="team-glyph" style={{ background: `rgb(${team.rgb.join(",")})` }}>
                  <IconIssues size={11} color={PALETTE.white} />
                </span>
                <span className="team-name">{team.name}</span>
                <IconChevronDown size={12} color={PALETTE.dim} />
              </div>
              <nav className="rail team-rail">
                {TEAM.map((item) => {
                  const Icon = item.icon;
                  const on = tab?.kind === item.id && tab?.team === team.name;
                  return (
                    <button
                      key={`${team.name}:${item.id}`}
                      className={`rail-item${on ? " on" : ""}`}
                      onClick={() => go(item.id as Tab["kind"], item.view, item.label, team.name)}
                    >
                      <Icon size={16} color={on ? PALETTE.heading : PALETTE.icon} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          ))}
        </>
      ) : null}

        {customizing ? (
          <div className="side-customize">
            <div className="side-customize-head">
              <span>Customize sidebar</span>
              <button title="Done" onClick={() => setCustomizing(false)}>
                ×
              </button>
            </div>
            {SIDEBAR_SECTIONS.map((section) => (
              <label className="side-customize-row" key={section.id}>
                <input
                  type="checkbox"
                  checked={shows(section.id)}
                  onChange={() => toggleSection(section.id)}
                />
                {section.label}
              </label>
            ))}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

export function Header({
  title,
  context,
  onNewIssue,
  favourite,
}: {
  title: string;
  context: string | null;
  onNewIssue: () => void;
  /** When the screen can be a favourite (a saved view), whether it is one and
   *  how to change that. Screens that cannot be favourited show no star. */
  favourite?: { on: boolean; toggle: () => void };
}) {
  const snap = useApp((s) => s.snap);
  const team = snap?.store.teams.find((t) => t.name === context);
  // A team context is a link to its issues; any other context is plain text.
  let lead: ReactNode = <TeamGlyph />;
  if (team) {
    lead = <TeamCrumb team={team} />;
  } else if (context) {
    lead = (
      <>
        <TeamGlyph />
        <span className="header-context">{context}</span>
      </>
    );
  }
  return (
    <header className="header">
      <div className="header-left">
        {lead}
        {context ? <CrumbSep /> : null}
        <span className="header-title">{title}</span>
        {favourite ? (
          <button
            className="header-icon"
            title={favourite.on ? "Remove from favourites" : "Add to favourites"}
            aria-pressed={favourite.on}
            onClick={favourite.toggle}
          >
            {favourite.on ? <IconStarFilled size={15} /> : <IconStar size={15} color={PALETTE.icon} />}
          </button>
        ) : null}
      </div>
      <div className="header-right">
        <button className="new-issue" onClick={onNewIssue}>
          <IconPlus size={13} color={PALETTE.icon} />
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
        <button className="status-help" title="Keyboard shortcuts" onClick={onHelp}>
          <IconHelp size={14} color={PALETTE.icon} />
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
