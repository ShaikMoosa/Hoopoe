import { useEffect, useRef, useState } from "react";
import { activeTab, useApp } from "./store";
import { Header, Shell } from "./components/Shell";
import { IssueList } from "./components/IssueList";
import { IssueDetail, IssueHeader } from "./components/IssueDetail";
import { ProjectHeader, ProjectPage } from "./components/ProjectPage";
import { InboxScreen, ProjectsScreen, ViewsScreen } from "./components/Screens";
import { CommandMenu } from "./components/CommandMenu";
import { ShortcutsDrawer } from "./components/ShortcutsDrawer";
import { IssueComposer } from "./components/Composer";
import { copyText } from "./clipboard";
import { QuickCreate } from "./components/QuickCreate";
import { SETTINGS_PAGES, SettingsScreen } from "./components/Settings";
import { ProjectPicker } from "./components/ProjectPicker";
import { Keyboard, isTyping } from "./keyboard";
import { branchName, handleOf, issueKey, issueUrl } from "./selectors";
import type { Issue, Priority, Snapshot, Status, Tab } from "./backend/types";

const VIEW_TITLES: Record<string, string> = {
  active: "Active",
  backlog: "Backlog",
  all: "All issues",
};

/** The issue the active tab shows, for shortcuts that act on it. */
function activeIssue(snap: Snapshot | null): Issue | null {
  const tab = activeTab(snap);
  if (!tab || tab.kind !== "issue") return null;
  return snap!.store.issues.find((i) => String(i.number) === tab.target) ?? null;
}

export function App() {
  const snap = useApp((s) => s.snap);
  const ready = useApp((s) => s.ready);
  const error = useApp((s) => s.error);
  const load = useApp((s) => s.load);
  const setUi = useApp((s) => s.setUi);
  const openTab = useApp((s) => s.openTab);
  const closeTab = useApp((s) => s.closeTab);
  const setDisplay = useApp((s) => s.setDisplay);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [composer, setComposer] = useState({
    open: false,
    fullscreen: false,
    preset: null as {
      status?: Status;
      priority?: Priority;
      assignee?: string | null;
      project?: string;
      labels?: string[];
    } | null,
  });
  const [quickCreate, setQuickCreate] = useState<"label" | "project" | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const keyboard = useRef(new Keyboard());

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        keyboard.current.reset();
        setDisplayOpen(false);
        setCommandOpen(false);
        setShortcutsOpen(false);
        setComposer((c) => ({ ...c, open: false }));
        return;
      }
      if (isTyping(e.target)) return;
      const id = keyboard.current.resolve(e, Date.now());
      if (!id) return;
      e.preventDefault();
      dispatchShortcut(id, e.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const dispatchShortcut = (id: string, key: string) => {
    const state = useApp.getState();
    const teamName = state.snap?.store.teams[0]?.name ?? null;
    const open = (kind: Tab["kind"], view: string | null, title: string) =>
      state.openTab({
        id: `${kind}:${teamName ?? ""}:${view ?? ""}`,
        kind,
        team: teamName,
        target: null,
        view,
        title,
      });

    switch (id) {
      case "go-inbox":
        return open("inbox", null, "Inbox");
      case "go-issues":
      case "go-all-issues":
        return open("issues", "all", "All issues");
      case "go-active-issues":
        return open("issues", "active", "Active");
      case "go-backlog":
        return open("issues", "backlog", "Backlog");
      case "go-projects":
        return open("projects", null, "Projects");
      case "go-view-tab": {
        const tab = activeTab(state.snap);
        if (!tab || tab.kind !== "issues") return;
        const index = Number(key) - 1;
        // The workspace issues screen has its own tabs.
        const next = (tab.team ? ["active", "backlog", "all"] : ["assigned", "created", "subscribed", "activity"])[index];
        if (!next) return;
        const tabs = state.snap!.ui.tabs.map((t, i) =>
          i === state.snap!.ui.active
            ? { ...t, view: next, title: VIEW_TITLES[next] ?? t.title }
            : t,
        );
        return state.setUi({ tabs });
      }
      case "toggle-left-sidebar":
        return state.setUi({ sidebarOpen: !state.snap?.ui.sidebarOpen });
      case "display-options":
        return setDisplayOpen((v) => !v);
      case "toggle-right-sidebar":
        return state.setUi({ railOpen: !state.snap?.ui.railOpen });
      case "open-project":
        return setPickerOpen(true);
      case "go-workspace-settings":
        return state.openInNewTab({
          id: "settings:overview",
          kind: "settings",
          team: null,
          target: "overview",
          view: null,
          title: "Settings › Overview",
        });
      case "command-menu":
      case "search":
        return setCommandOpen(true);
      case "shortcuts":
      case "help":
        return setShortcutsOpen(true);
      case "new-issue":
        return setComposer({ open: true, fullscreen: false, preset: null });
      case "new-issue-fullscreen":
        return setComposer({ open: true, fullscreen: true, preset: null });
      case "copy-id":
      case "copy-url":
      case "copy-title":
      case "copy-branch": {
        const issue = activeIssue(state.snap);
        if (!issue) return;
        const { store } = state.snap!;
        const text =
          id === "copy-id"
            ? issueKey(issue, store.teams)
            : id === "copy-url"
              ? issueUrl(issue, store.teams)
              : id === "copy-title"
                ? issue.title
                : branchName(issue, store.teams, handleOf(store));
        return void copyText(text);
      }
      case "subscribe": {
        const issue = activeIssue(state.snap);
        if (!issue) return;
        const subscribed = issue.subscribers.includes(state.snap!.store.me);
        return void state.run({
          type: "SetIssueSubscribed",
          number: issue.number,
          subscribed: !subscribed,
        });
      }
      case "delete-issue": {
        const issue = activeIssue(state.snap);
        if (!issue) return;
        const teamKey = issueKey(issue, state.snap!.store.teams);
        if (!window.confirm(`Delete ${teamKey}? Its sub-issues are deleted too.`)) return;
        const tab = activeTab(state.snap)!;
        const last = state.snap!.ui.tabs.length <= 1;
        return void state.run({ type: "DeleteIssue", number: issue.number }).then(() => {
          if (!last) {
            state.closeTab(tab.id);
            return;
          }
          const teamName = state.snap!.store.teams[0]?.name ?? null;
          state.setUi({
            tabs: [
              {
                id: `issues:${teamName ?? ""}:all`,
                kind: "issues",
                team: teamName,
                target: null,
                view: "all",
                title: "All issues",
              },
            ],
            active: 0,
          });
        });
      }
      case "open-parent-issue": {
        const issue = activeIssue(state.snap);
        const parent =
          issue?.parent != null
            ? state.snap!.store.issues.find((i) => i.number === issue.parent)
            : null;
        if (!parent) return;
        const parentKey = issueKey(parent, state.snap!.store.teams);
        return state.openTab({
          id: `issue:${parent.number}`,
          kind: "issue",
          team: parent.team,
          target: String(parent.number),
          view: null,
          title: `${parentKey} ${parent.title}`,
        });
      }
      default:
        return;
    }
  };

  if (!ready) return <div className="app" />;
  if (error && !snap) {
    return (
      <div className="app">
        <p style={{ padding: 24, color: "#9a9a9a" }}>{error}</p>
      </div>
    );
  }
  if (!snap) return <div className="app" />;

  const tab = activeTab(snap)!;
  const { store } = snap;
  const team = tab.team ?? store.teams[0]?.name ?? "";
  const view = tab.view ?? "all";

  const setView = (next: string) => {
    const tabs: Tab[] = snap.ui.tabs.map((t, i) =>
      i === snap.ui.active ? { ...t, view: next, title: VIEW_TITLES[next] ?? t.title } : t,
    );
    setUi({ tabs });
  };

  const openIssue = (issue: Issue) => {
    const key = store.teams.find((t) => t.name === issue.team)?.key ?? "ISS";
    openTab({
      id: `issue:${issue.number}`,
      kind: "issue",
      team: issue.team,
      target: String(issue.number),
      view: null,
      title: `${key}-${issue.number} ${issue.title}`,
    });
  };

  // A board column's + starts the new issue with that column's value.
  const newInColumn = (group: string, value: string) => {
    const preset =
      group === "Priority"
        ? { priority: value as Priority }
        : group === "Assignee"
          ? { assignee: value === "Unassigned" ? null : value }
          : group === "Project"
            ? { project: value }
            : group === "Label"
              ? { labels: [value] }
            : group === "Status" || group === "No grouping"
              ? { status: value as Status }
              : null;
    setComposer({ open: true, fullscreen: false, preset });
  };

  // Deleting an issue closes its tab; the last tab falls back to the list.
  const closeIssueTab = (id: string) => {
    if (snap.ui.tabs.length > 1) {
      closeTab(id);
      return;
    }
    const teamName = store.teams[0]?.name ?? null;
    setUi({
      tabs: [
        {
          id: `issues:${teamName ?? ""}:all`,
          kind: "issues",
          team: teamName,
          target: null,
          view: "all",
          title: "All issues",
        },
      ],
      active: 0,
    });
  };

  let body: React.ReactNode;

  if (tab.kind === "issue") {
    const issue = store.issues.find((i) => String(i.number) === tab.target);
    const openRelated = (n: number) => {
      const next = store.issues.find((i) => i.number === n);
      if (next) openIssue(next);
    };
    body = issue ? (
      <>
        <IssueHeader
          issue={issue}
          projectName={issue.project}
          onOpenIssue={openRelated}
          onDelete={() => closeIssueTab(tab.id)}
        />
        <IssueDetail issue={issue} onOpenIssue={openRelated} />
      </>
    ) : null;
  } else if (tab.kind === "project") {
    const project = store.projects.find((p) => p.name === tab.target);
    body = project ? (
      <>
        <ProjectHeader project={project} />
        <ProjectPage
          project={project}
          view={tab.view}
          onView={(next) => {
            const tabs: Tab[] = snap.ui.tabs.map((t, i) =>
              i === snap.ui.active ? { ...t, view: next } : t,
            );
            setUi({ tabs });
          }}
          onOpenIssue={openIssue}
        />
      </>
    ) : null;
  } else if (tab.kind === "view") {
    // A tab can outlive its view; fall back to the issues list rather than
    // drawing an empty page.
    const saved = store.views.find((v) => v.name === tab.target);
    if (!saved) {
      body = (
        <>
          <Header
            title="Issues"
            context={team}
            onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
          />
          <IssueList
            team={team}
            view={view}
            onView={setView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={openIssue}
            onNewInColumn={newInColumn}
            onNewInGroup={newInColumn}
            onDisplayChange={(next) => setDisplay(`issues:${team}:${view}`, next)}
          />
        </>
      );
    } else
    body = saved ? (
      <>
        <Header
          title={saved.name}
          context={team}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <IssueList
          team={team}
          view="all"
          onView={() => {}}
          onDisplay={() => setDisplayOpen((v) => !v)}
          displayOpen={displayOpen}
          onOpenIssue={openIssue}
          viewKey={`view:${saved.name}`}
          savedView={saved}
          onViewDeleted={() => closeTab(tab.id)}
          onViewRenamed={(name) => {
            const tabs = snap.ui.tabs.map((t, i) =>
              i === snap.ui.active ? { ...t, id: `view:${name}`, target: name, title: name } : t,
            );
            setUi({ tabs });
          }}
          onDisplayChange={(next) => setDisplay(`view:${saved.name}`, next)}
        />
      </>
    ) : null;
  } else {
    body = (
      <>
        <Header
          title={
            tab.kind === "issues"
              ? "Issues"
              : tab.kind === "projects"
                ? "Projects"
                : tab.kind === "views"
                  ? "Views"
                  : tab.kind === "inbox"
                    ? "Inbox"
                    : tab.title
          }
          context={tab.kind === "inbox" || tab.team === null ? null : team}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        {tab.kind === "issues" ? (
          <IssueList
            team={tab.team ?? ""}
            view={view}
            onView={setView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={openIssue}
            onNewInColumn={newInColumn}
            onNewInGroup={newInColumn}
            onDisplayChange={(next) =>
              setDisplay(`issues:${team}:${view}`, next)
            }
          />
        ) : tab.kind === "projects" ? (
          <ProjectsScreen
            onOpenProject={(p) =>
              openTab({
                id: `project:${p.name}`,
                kind: "project",
                team: p.team,
                target: p.name,
                view: "overview",
                title: p.name,
              })
            }
          />
        ) : tab.kind === "views" ? (
          <ViewsScreen
            tab={snap.ui.viewsTab ?? "issues"}
            onTab={(next) => setUi({ viewsTab: next })}
            onOpenView={(v) =>
              openTab({
                id: `view:${v.name}`,
                kind: "view",
                team,
                target: v.name,
                view: null,
                title: v.name,
              })
            }
          />
        ) : tab.kind === "inbox" ? (
          <InboxScreen onOpenIssue={openIssue} />
        ) : (
          <div className="list" />
        )}
      </>
    );
  }

  const contextLabel =
    tab.kind === "issue"
      ? `Issue ${tab.title.split(" ")[0]}`
      : tab.kind === "project"
        ? `Project · ${tab.target}`
        : tab.kind === "inbox"
          ? "Inbox"
          : tab.kind === "issues"
            ? tab.team
              ? `Team · ${tab.team}`
              : "Workspace issues"
            : tab.kind === "views"
              ? "Views"
              : "Team overview";

  if (tab.kind === "settings") {
    const pageId = tab.target ?? "overview";
    const page = SETTINGS_PAGES.find((p) => p.id === pageId) ?? SETTINGS_PAGES[0];
    return (
      <>
        <SettingsScreen
          page={page.id}
          onPage={(id) => {
            const next = SETTINGS_PAGES.find((p) => p.id === id) ?? SETTINGS_PAGES[0];
            const tabs = snap.ui.tabs.map((t, i) =>
              i === snap.ui.active
                ? { ...t, target: next.id, title: `Settings › ${next.label}` }
                : t,
            );
            setUi({ tabs });
          }}
          onBack={() => {
            if (snap.ui.tabs.length > 1) {
              closeTab(tab.id);
              return;
            }
            const teamName = store.teams[0]?.name ?? null;
            setUi({
              tabs: [
                {
                  id: `issues:${teamName ?? ""}:all`,
                  kind: "issues",
                  team: teamName,
                  target: null,
                  view: "all",
                  title: "All issues",
                },
              ],
              active: 0,
            });
          }}
        />
        <CommandMenu
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          contextLabel={`Settings › ${page.label}`}
          onRun={(action) => {
            setCommandOpen(false);
            if (action.kind === "openShortcuts") setShortcutsOpen(true);
            else if (action.kind === "createIssue")
              setComposer({ open: true, fullscreen: action.fullscreen, preset: null });
          }}
        />
        <ShortcutsDrawer open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </>
    );
  }

  return (
    <>
      <Shell onHelp={() => setShortcutsOpen(true)}>{body}</Shell>
      <CommandMenu
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        contextLabel={contextLabel}
        onRun={(action) => {
          setCommandOpen(false);
          if (action.kind === "openIssue") {
            const issue = store.issues.find((i) => i.number === action.number);
            if (issue) openIssue(issue);
          } else if (action.kind === "openShortcuts") {
            setShortcutsOpen(true);
          } else if (action.kind === "createIssue") {
            setComposer({ open: true, fullscreen: action.fullscreen, preset: null });
          } else if (action.kind === "createLabel") {
            setQuickCreate("label");
          } else if (action.kind === "createProject") {
            setQuickCreate("project");
          } else if (action.kind === "copy") {
            void copyText(action.text);
          } else if (action.kind === "run") {
            void useApp.getState().run(action.command);
          } else if (action.kind === "openProject") {
            const project = store.projects.find((p) => p.name === action.name);
            if (project) {
              openTab({
                id: `project:${project.name}`,
                kind: "project",
                team: project.team,
                target: project.name,
                view: "overview",
                title: project.name,
              });
            }
          } else if (action.kind === "navigate") {
            const teamName = store.teams[0]?.name ?? null;
            const titles: Record<string, string> = {
              inbox: "Inbox",
              issues: "All issues",
              projects: "Projects",
              views: "Views",
              home: "Home",
            };
            const kinds: Record<string, Tab["kind"]> = {
              inbox: "inbox",
              issues: "issues",
              projects: "projects",
              views: "views",
              home: "home",
            };
            const kind = kinds[action.id];
            if (kind) {
              openTab({
                id: `${kind}:${teamName ?? ""}:${kind === "issues" ? "all" : ""}`,
                kind,
                team: teamName,
                target: null,
                view: kind === "issues" ? "all" : null,
                title: titles[action.id] ?? action.id,
              });
            }
          }
        }}
      />
      <ShortcutsDrawer open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <QuickCreate kind={quickCreate} team={team} onClose={() => setQuickCreate(null)} />
      <ProjectPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(p) =>
          openTab({
            id: `project:${p.name}`,
            kind: "project",
            team: p.team,
            target: p.name,
            view: "overview",
            title: p.name,
          })
        }
      />
      <IssueComposer
        open={composer.open}
        fullscreen={composer.fullscreen}
        team={team}
        project={tab.kind === "project" ? tab.target : null}
        preset={composer.preset}
        onClose={() => setComposer({ open: false, fullscreen: false, preset: null })}
      />
    </>
  );
}
