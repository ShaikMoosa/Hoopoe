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
import { Keyboard, isTyping } from "./keyboard";
import type { Issue, Tab } from "./backend/types";

const VIEW_TITLES: Record<string, string> = {
  active: "Active",
  backlog: "Backlog",
  all: "All issues",
};

export function App() {
  const snap = useApp((s) => s.snap);
  const ready = useApp((s) => s.ready);
  const error = useApp((s) => s.error);
  const load = useApp((s) => s.load);
  const setUi = useApp((s) => s.setUi);
  const openTab = useApp((s) => s.openTab);
  const setDisplay = useApp((s) => s.setDisplay);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [composer, setComposer] = useState({ open: false, fullscreen: false });
  const [quickCreate, setQuickCreate] = useState<"label" | "project" | null>(null);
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
        const next = ["active", "backlog", "all"][index];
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
      case "command-menu":
      case "search":
        return setCommandOpen(true);
      case "shortcuts":
      case "help":
        return setShortcutsOpen(true);
      case "new-issue":
        return setComposer({ open: true, fullscreen: false });
      case "new-issue-fullscreen":
        return setComposer({ open: true, fullscreen: true });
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

  let body: React.ReactNode;

  if (tab.kind === "issue") {
    const issue = store.issues.find((i) => String(i.number) === tab.target);
    body = issue ? (
      <>
        <IssueHeader issue={issue} projectName={issue.project} />
        <IssueDetail
          issue={issue}
          onOpenIssue={(n) => {
            const next = store.issues.find((i) => i.number === n);
            if (next) openIssue(next);
          }}
        />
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
          context={tab.kind === "inbox" ? null : team}
          onNewIssue={() => setComposer({ open: true, fullscreen: false })}
        />
        {tab.kind === "issues" ? (
          <IssueList
            team={team}
            view={view}
            onView={setView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={openIssue}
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
                view: "issues",
                title: p.name,
              })
            }
          />
        ) : tab.kind === "views" ? (
          <ViewsScreen />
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
        ? `Project ${tab.target}`
        : tab.kind === "inbox"
          ? "Inbox"
          : "Team overview";

  return (
    <>
      <Shell>{body}</Shell>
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
            setComposer({ open: true, fullscreen: action.fullscreen });
          } else if (action.kind === "createLabel") {
            setQuickCreate("label");
          } else if (action.kind === "createProject") {
            setQuickCreate("project");
          } else if (action.kind === "copy") {
            void copyText(action.text);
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
      <IssueComposer
        open={composer.open}
        fullscreen={composer.fullscreen}
        team={team}
        project={tab.kind === "project" ? tab.target : null}
        onClose={() => setComposer({ open: false, fullscreen: false })}
      />
    </>
  );
}
