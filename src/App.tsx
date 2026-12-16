import { useEffect, useRef, useState } from "react";
import { PALETTE } from "./palette";
import { activeTab, openerOf, useApp } from "./store";
import { PaneContext } from "./pane";
import { Header, Shell } from "./components/Shell";
import { IssueList } from "./components/IssueList";
import { SearchScreen } from "./components/Search";
import { IssueContextMenu, useIssueMenu } from "./components/IssueContextMenu";
import { IssueDetail, IssueHeader } from "./components/IssueDetail";
import { ProjectHeader, ProjectPage } from "./components/ProjectPage";
import { ArchiveScreen, InboxScreen, ProjectsScreen, ViewsScreen } from "./components/Screens";
import { InitiativesScreen } from "./components/Initiatives";
import { CyclePage, CyclesScreen, useCycleSchedule } from "./components/Cycles";
import { AdvancedSearch } from "./components/AdvancedSearch";
import { DocumentPage, DocumentsScreen } from "./components/Documents";
import { TeamHome, WorkspaceHome } from "./components/Homes";
import { ReviewsScreen } from "./components/Reviews";
import { DraftsScreen, TriageScreen } from "./components/Triage";
import { CustomizeScreen, MembersScreen, TeamsScreen } from "./components/People";
import { NotInHoopoe } from "./components/NotInHoopoe";
import { CommandMenu } from "./components/CommandMenu";
import { ShortcutsDrawer } from "./components/ShortcutsDrawer";
import { IssueComposer } from "./components/Composer";
import { copyText } from "./clipboard";
import { QuickCreate } from "./components/QuickCreate";
import { SETTINGS_PAGES, SettingsScreen } from "./components/Settings";
import {
  CyclePicker,
  DocumentPicker,
  FavouritePicker,
  IssuePicker,
  ProjectPicker,
  TeamPicker,
  UserPicker,
  ViewPicker,
} from "./components/Picker";
import { HelpMenu } from "./components/HelpMenu";
import { IconClose } from "./components/Icons";
import { Keyboard, isTyping, setOverlayOpen } from "./keyboard";
import {
  STATUS_TYPE_REP,
  branchName,
  handleOf,
  issueKey,
  issueMarkdown,
  issuePrompt,
  issueTree,
  issueUrl,
} from "./selectors";
import { askConfirm, showToast } from "./feedback";
import { teamIssuesTab } from "./navigation";
import type { Issue, Priority, RelationKind, Snapshot, Status, Tab } from "./backend/types";

const VIEW_TITLES: Record<string, string> = {
  active: "Active",
  backlog: "Backlog",
  all: "All issues",
};

/** The personal rail, in the order the sidebar lists it, for `1`-`9`. */
const RAIL_ITEMS: { id: string; label: string }[] = [
  { id: "inbox", label: "Inbox" },
  { id: "issues", label: "Issues" },
  { id: "reviews", label: "Reviews" },
  { id: "documents", label: "Documents" },
];

type PickerKind =
  | "project"
  | "issue"
  | "view"
  | "favourite"
  | "document"
  | "team"
  | "cycle"
  | "user";

/** Shortcuts that open something other than the issue in front of you; from
 *  the full-screen issue view they return to the page first. */
const GLOBAL_SHORTCUTS = new Set([
  "command-menu",
  "search",
  "help",
  "shortcuts",
  "display-options",
  "filter",
  "toggle-left-sidebar",
  "toggle-right-sidebar",
  "new-issue",
  "go-inbox",
  "go-issues",
  "go-active-issues",
  "go-backlog",
  "go-all-issues",
  "go-projects",
  "go-rail-item",
  "go-team",
  "go-view-tab",
  "go-workspace-settings",
  "open-project",
  "open-issue",
  "open-view",
  "open-favourite",
]);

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
  const run = useApp((s) => s.run);
  const setDisplay = useApp((s) => s.setDisplay);
  const [displayOpen, setDisplayOpen] = useState(false);
  const menuOpen = useIssueMenu((s) => s.at !== null);
  useCycleSchedule();
  const [commandOpen, setCommandOpen] = useState(false);
  const [advanced, setAdvanced] = useState({ open: false, query: "" });
  /** The list's filter panel; the window stands shortcuts down while it is up. */
  const [filterOpen, setFilterOpen] = useState(false);
  // The split view's right pane has its own display and filter panels.
  const [splitDisplayOpen, setSplitDisplayOpen] = useState(false);
  const [splitFilterOpen, setSplitFilterOpen] = useState(false);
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
      parent?: number | null;
      title?: string;
      description?: string;
      /** The draft this composer finishes, deleted once the issue exists. */
      draftId?: number;
      team?: string;
      pickTemplate?: boolean;
    } | null,
  });
  const [quickCreate, setQuickCreate] = useState<"label" | "project" | null>(null);
  const [picker, setPicker] = useState<PickerKind | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  /** A property menu or editor a shortcut asked for on the open issue. */
  const [railMenu, setRailMenu] = useState<{ field: string; nonce: number } | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ what: "title" | "body"; nonce: number } | null>(
    null,
  );
  const [subscribersRequest, setSubscribersRequest] = useState<{ nonce: number } | null>(null);
  const [relationRequest, setRelationRequest] = useState<{
    kind: RelationKind;
    nonce: number;
  } | null>(null);
  const [linkRequest, setLinkRequest] = useState<{ nonce: number } | null>(null);
  const [templateRequest, setTemplateRequest] = useState<{ nonce: number } | null>(null);
  const [teamRequest, setTeamRequest] = useState<{ nonce: number } | null>(null);
  const [reminderRequest, setReminderRequest] = useState<{ nonce: number } | null>(null);
  /** An issue drawn over the whole window, from `V`. */
  const [fullscreenIssue, setFullscreenIssue] = useState<number | null>(null);
  const requestSeq = useRef(0);
  const keyboard = useRef(new Keyboard());

  useEffect(() => {
    void load();
  }, [load]);

  // What is open right now, readable from the one key listener without
  // registering it again on every render.
  const overlays = useRef({
    quickCreate,
    fullscreen: false,
    composer: false,
    display: false,
    advanced: false,
    filter: false,
    command: false,
    shortcuts: false,
    help: false,
    picker: false,
  });
  useEffect(() => {
    overlays.current = {
      quickCreate,
      fullscreen: fullscreenIssue !== null,
      composer: composer.open,
      display: displayOpen || splitDisplayOpen,
      advanced: advanced.open,
      filter: filterOpen || splitFilterOpen,
      command: commandOpen,
      shortcuts: shortcutsOpen,
      help: helpOpen,
      picker: picker !== null,
    };
    setOverlayOpen(
      menuOpen ||
        quickCreate !== null ||
        fullscreenIssue !== null ||
        composer.open ||
        advanced.open ||
        filterOpen ||
        splitFilterOpen ||
        displayOpen ||
        splitDisplayOpen ||
        commandOpen ||
        shortcutsOpen ||
        helpOpen ||
        picker !== null,
    );
  });

  /** Closes the topmost thing that is open; false when nothing was open. */
  const closeTop = () => {
    const open = overlays.current;
    if (open.quickCreate) {
      setQuickCreate(null);
      return true;
    }
    if (open.fullscreen) {
      setFullscreenIssue(null);
      return true;
    }
    if (open.advanced) {
      setAdvanced({ open: false, query: "" });
      return true;
    }
    if (open.composer) {
      setComposer({ open: false, fullscreen: false, preset: null });
      return true;
    }
    if (open.display) {
      setDisplayOpen(false);
      setSplitDisplayOpen(false);
      return true;
    }
    if (open.filter) {
      setFilterOpen(false);
      setSplitFilterOpen(false);
      return true;
    }
    if (open.command) {
      setCommandOpen(false);
      return true;
    }
    if (open.shortcuts) {
      setShortcutsOpen(false);
      return true;
    }
    if (open.help) {
      setHelpOpen(false);
      return true;
    }
    if (open.picker) {
      setPicker(null);
      return true;
    }
    return false;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog that handled the key itself has already prevented this one.
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        // Escape closes what is open; only with nothing open does it drop a
        // half-finished chord.
        if (!closeTop()) keyboard.current.reset();
        return;
      }
      if (isTyping(e.target)) return;
      // While a dialog or menu is up, keys belong to it. The full-screen
      // issue view is a page, so its shortcuts still work.
      const open = overlays.current;
      if (open.quickCreate || open.composer || open.command || open.help || open.picker) return;
      if (open.advanced || open.filter) return;
      const id = keyboard.current.resolve(e, Date.now());
      if (!id) return;
      // Save and send are answered by the editor that has focus, not here;
      // leaving Enter alone keeps it able to press a focused button.
      if (id === "save" || id === "send-comment") return;
      e.preventDefault();
      dispatchShortcut(id, e.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // closeTop and dispatchShortcut read the live store and stable setters,
    // so the listener can be registered once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nextRequest = () => (requestSeq.current += 1);

  /** Every tab showing a deleted issue goes back to where the person was
   *  before it (the list it was opened from, in the same tab); any other tab
   *  into the deleted tree closes. */
  const leaveDeletedIssues = (tree: Set<number>) => {
    const state = useApp.getState();
    const snap = state.snap!;
    const gone = (t: Tab) => t.kind === "issue" && tree.has(Number(t.target));
    const active = snap.ui.tabs[snap.ui.active];
    const back = state.history
      .slice(0, state.historyIndex + 1)
      .reverse()
      .find((t) => !gone(t));
    const backOpen = back !== undefined && snap.ui.tabs.some((t) => t.id === back.id);
    let landing = active && !gone(active) ? active.id : back?.id;
    let tabs = snap.ui.tabs
      .map((t) => (t === active && gone(t) && back && !backOpen ? back : t))
      .filter((t) => !gone(t));
    if (tabs.length === 0) {
      const fallback = teamIssuesTab(snap.store.teams[0]?.name ?? "");
      tabs = [fallback];
      landing = fallback.id;
    }
    const at = tabs.findIndex((t) => t.id === landing);
    state.setUi({ tabs, active: at >= 0 ? at : Math.min(snap.ui.active, tabs.length - 1) });
  };

  /** Deletes an issue and its sub-issues after an in-app confirm, leaves its
   *  tabs, and offers Undo. The issue menu and Ctrl Del both come here. */
  const deleteIssue = async (issue: Issue) => {
    const state = useApp.getState();
    const store = state.snap!.store;
    const key = issueKey(issue, store.teams);
    const tree = issueTree(store.issues, issue.number);
    const byNumber = new Map(store.issues.map((i) => [i.number, i]));
    const subs = [...tree].filter((n) => {
      const sub = byNumber.get(n);
      return n !== issue.number && sub !== undefined && !sub.deleted;
    }).length;
    const plural = subs === 1 ? "sub-issue" : "sub-issues";
    const ok = await askConfirm({
      title: `Delete ${key}?`,
      body:
        subs > 0
          ? `Its ${subs} ${plural} will be deleted too. You can undo this right after.`
          : "You can undo this right after.",
      confirmLabel: "Delete issue",
      danger: true,
    });
    if (!ok) return;
    setFullscreenIssue(null);
    await state.run({ type: "DeleteIssue", number: issue.number });
    leaveDeletedIssues(tree);
    showToast(`Deleted ${key}`, {
      label: "Undo",
      run: () => void useApp.getState().run({ type: "RestoreIssue", number: issue.number }),
    });
  };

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
    // The sidebar's own scope: workspace-wide items carry no team.
    const openAt = (kind: Tab["kind"], scope: string | null, view: string | null, title: string) =>
      state.openTab({
        id: `${kind}:${scope ?? ""}:${view ?? ""}`,
        kind,
        team: scope,
        target: null,
        view,
        title,
      });
    const issue = activeIssue(state.snap);
    if (overlays.current.fullscreen && GLOBAL_SHORTCUTS.has(id)) setFullscreenIssue(null);
    const patchIssue = (patch: Partial<Issue>) => {
      if (!issue) return;
      void state.run({ type: "UpdateIssue", number: issue.number, patch });
    };
    const openRail = (field: string) => {
      if (!issue) return;
      setRailMenu({ field, nonce: nextRequest() });
    };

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
      case "go-cycles":
        return openAt("cycles", null, null, "Cycles");
      case "go-triage":
        return openAt("triage", null, null, "Triage");
      case "go-drafts":
        return openAt("drafts", null, null, "Drafts");
      case "go-current-cycle":
      case "go-upcoming-cycle": {
        const today = Math.floor(Date.now() / 86400000);
        const cycles = [...state.snap!.store.cycles].sort((a, b) => a.start - b.start);
        const target =
          id === "go-current-cycle"
            ? cycles.find((c) => !c.closed && c.start <= today && c.end >= today)
            : cycles.find((c) => !c.closed && c.start > today);
        if (!target) return openAt("cycles", null, null, "Cycles");
        return state.openTab({
          id: `cycle:${target.name}`,
          kind: "cycle",
          team: null,
          target: target.name,
          view: null,
          title: target.name,
        });
      }
      case "go-rail-item": {
        const item = RAIL_ITEMS[Number(key) - 1];
        if (!item) return;
        return openAt(
          item.id as Tab["kind"],
          null,
          item.id === "issues" ? "assigned" : "all",
          item.label,
        );
      }
      case "go-team": {
        const team = state.snap?.store.teams[Number(key) - 1];
        if (!team) return;
        return openAt("issues", team.name, "all", "All issues");
      }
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
      case "go-split-view-tab": {
        const index = Number(key) - 1;
        const target = state.snap?.ui.tabs[index];
        if (!target) return;
        return setSplit(target.id);
      }
      case "toggle-left-sidebar":
        return state.setUi({ sidebarOpen: !state.snap?.ui.sidebarOpen });
      case "filter": {
        // Only a screen with an issue list has a filter panel to open; setting
        // it elsewhere would hold back every other shortcut.
        const kind = activeTab(state.snap)?.kind;
        if (kind === "issues" || kind === "view" || kind === "cycle") setFilterOpen(true);
        return;
      }
      case "display-options":
        return setDisplayOpen((v) => !v);
      case "toggle-right-sidebar":
        return state.setUi({ railOpen: !state.snap?.ui.railOpen });
      case "open-project":
        return setPicker("project");
      case "open-issue":
        return setPicker("issue");
      case "open-view":
        return setPicker("view");
      case "open-favourite":
        return setPicker("favourite");
      case "open-document":
        return setPicker("document");
      case "open-team":
        return setPicker("team");
      case "open-cycle":
        return setPicker("cycle");
      case "open-user":
        return setPicker("user");
      case "move-team": {
        const issue = activeIssue(state.snap);
        if (!issue) return;
        return setTeamRequest({ nonce: nextRequest() });
      }
      case "remind": {
        const issue = activeIssue(state.snap);
        if (!issue) return;
        return setReminderRequest({ nonce: nextRequest() });
      }
      case "go-reviews":
        return open("reviews", null, "Reviews");
      case "go-preferences":
        return state.openInNewTab({
          id: "settings:overview",
          kind: "settings",
          team: null,
          target: "overview",
          view: null,
          title: "Settings › Overview",
        });
      case "go-team-archive":
        return open("archive", null, "Archive");
      case "go-initiatives":
        // Initiatives are workspace-wide, so the tab has no team.
        return openAt("initiatives", null, null, "Initiatives");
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
        return setCommandOpen(true);
      case "search":
        return openAt("search", null, null, "Search");
      case "advanced-search":
        return setAdvanced({ open: true, query: "" });
      case "back":
        if (!closeTop()) keyboard.current.reset();
        return;
      case "shortcuts":
        return setShortcutsOpen(true);
      case "help":
        return setHelpOpen(true);
      case "new-issue":
        return setComposer({ open: true, fullscreen: false, preset: null });
      case "new-issue-template":
        return setComposer({
          open: true,
          fullscreen: false,
          preset: { pickTemplate: true },
        });
      case "apply-template":
        if (!issue) return;
        return setTemplateRequest({ nonce: nextRequest() });
      case "new-issue-fullscreen":
        // On an issue, V fills the window with it; anywhere else it is the
        // composer, drawn full screen.
        if (issue) return setFullscreenIssue(issue.number);
        return setComposer({ open: true, fullscreen: true, preset: null });
      case "create-sub-issue":
        if (!issue) return;
        return setComposer({
          open: true,
          fullscreen: false,
          preset: { parent: issue.number, project: issue.project },
        });
      case "mark-blocked":
      case "mark-blocking":
      case "reference-related":
      case "mark-duplicate": {
        if (!issue) return;
        const kind: RelationKind =
          id === "mark-blocked"
            ? "BlockedBy"
            : id === "mark-blocking"
              ? "Blocks"
              : id === "reference-related"
                ? "Related"
                : "DuplicateOf";
        return setRelationRequest({ kind, nonce: nextRequest() });
      }
      case "link-url":
        if (!issue) return;
        return setLinkRequest({ nonce: nextRequest() });
      case "rename":
        if (!issue) return;
        return setFocusRequest({ what: "title", nonce: nextRequest() });
      case "focus-description":
        if (!issue) return;
        return setFocusRequest({ what: "body", nonce: nextRequest() });
      case "assign-issue":
        return openRail("assignee");
      case "change-labels":
        return openRail("labels");
      case "change-status":
        return openRail("status");
      case "change-priority":
        return openRail("priority");
      case "change-estimate":
        return openRail("estimate");
      case "set-due-date":
        return openRail("due");
      case "add-to-cycle":
        return openRail("cycle");
      case "add-to-project":
        return openRail("project");
      case "add-to-milestone":
        return openRail("milestone");
      case "assign-me":
        return patchIssue({ assignee: state.snap!.store.me });
      case "remove-due-date":
        return patchIssue({ due: null });
      case "manage-subscribers":
        if (!issue) return;
        return setSubscribersRequest({ nonce: nextRequest() });
      case "restore-issue": {
        const last = state.snap?.store.last_deleted;
        if (last == null) return;
        return void state.run({ type: "RestoreIssue", number: last });
      }
      case "mark-favourite": {
        if (!issue) return;
        const starred = state.snap!.store.favourites.includes(issue.number);
        return void state.run({
          type: "SetIssueFavourite",
          number: issue.number,
          favourite: !starred,
        });
      }
      case "copy-id":
      case "copy-url":
      case "copy-title":
      case "copy-branch":
      case "copy-markdown":
      case "copy-prompt": {
        if (!issue) return;
        const { store } = state.snap!;
        const text =
          id === "copy-id"
            ? issueKey(issue, store.teams)
            : id === "copy-url"
              ? issueUrl(issue, store.teams)
              : id === "copy-title"
                ? issue.title
                : id === "copy-branch"
                  ? branchName(issue, store.teams, handleOf(store))
                  : id === "copy-markdown"
                    ? issueMarkdown(issue, store)
                    : issuePrompt(issue, store);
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
        return void deleteIssue(issue);
      }
      case "open-parent-issue": {
        const issue = activeIssue(state.snap);
        const parent =
          issue?.parent != null
            ? state.snap!.store.issues.find((i) => i.number === issue.parent)
            : null;
        if (!parent) return;
        setFullscreenIssue(null);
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
        <p style={{ padding: 24, color: PALETTE.secondary }}>{error}</p>
      </div>
    );
  }
  if (!snap) return <div className="app" />;

  const tab = activeTab(snap)!;
  const { store } = snap;
  const team = tab.team ?? store.teams[0]?.name ?? "";

  /** The ways a screen opens another, bound to the pane it is drawn in. */
  const navigation = (openTab: (tab: Tab) => void) => {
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

    const openDocument = (id: number) => {
      const doc = useApp.getState().snap?.store.documents.find((d) => d.id === id);
      openTab({
        id: `document:${id}`,
        kind: "document",
        team: null,
        target: String(id),
        view: null,
        title: doc?.title ?? "Document",
      });
    };

    const openScreen = (kind: Tab["kind"], title: string) =>
      openTab({ id: `${kind}::all`, kind, team: null, target: null, view: "all", title });

    /** Creates a document and opens it, so the new page is where the person is. */
    const createDocument = (teamName: string | null = null) => {
      void useApp
        .getState()
        .run({ type: "CreateDocument", title: "Untitled document", body: "", team: teamName })
        .then(() => {
          const docs = useApp.getState().snap?.store.documents ?? [];
          const newest = docs.slice().sort((a, b) => b.id - a.id)[0];
          if (newest) openDocument(newest.id);
        });
    };

    const openCycle = (name: string) => {
      openTab({
        id: `cycle:${name}`,
        kind: "cycle",
        team: null,
        target: name,
        view: null,
        title: name,
      });
    };

    const openIssueByNumber = (n: number) => {
      const issue = store.issues.find((i) => i.number === n);
      if (issue) openIssue(issue);
    };
    return { openIssue, openDocument, openScreen, createDocument, openCycle, openIssueByNumber };
  };
  const { openIssue, openScreen } = navigation(openTab);
  const openMainTab = openTab;
  const openInSplit = useApp.getState().openInSplit;
  const [mainDisplayOpen, setMainDisplayOpen] = [displayOpen, setDisplayOpen];
  const [mainFilterOpen, setMainFilterOpen] = [filterOpen, setFilterOpen];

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
              ? value === "No label"
                ? null
                : { labels: [value] }
              : group === "Status"
                ? { status: value as Status }
                : group === "Status type" && STATUS_TYPE_REP[value]
                  ? { status: STATUS_TYPE_REP[value] }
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

  // The full-screen issue view takes the whole window. It keeps every
  // shortcut's request so the page behaves the same as in a tab.
  if (fullscreenIssue !== null) {
    const fs = store.issues.find((i) => i.number === fullscreenIssue);
    if (fs) {
      const openInFull = (n: number) => {
        const next = store.issues.find((i) => i.number === n);
        if (!next) return;
        setFullscreenIssue(n);
        openIssue(next);
      };
      return (
        <div className="fs-backdrop">
          <div className="fs-panel" role="dialog" aria-modal="true" aria-label="Issue">
            <button
              className="fs-close"
              autoFocus
              title="Close full screen"
              onClick={() => setFullscreenIssue(null)}
            >
              <IconClose size={16} color={PALETTE.icon} />
            </button>
            <IssueHeader
              issue={fs}
              projectName={fs.project}
              onOpenIssue={openInFull}
              teamRequest={teamRequest}
              reminderRequest={reminderRequest}
              onOpenTab={(next) => {
                // A crumb leaves the issue for another screen, so the
                // full-screen view closes rather than covering it.
                setFullscreenIssue(null);
                openTab(next);
              }}
              onDelete={() => void deleteIssue(fs)}
            />
            <IssueDetail
              issue={fs}
              onOpenIssue={openInFull}
              menuRequest={railMenu}
              focusRequest={focusRequest}
              subscribersRequest={subscribersRequest}
              relationRequest={relationRequest}
              linkRequest={linkRequest}
              templateRequest={templateRequest}
            />
          </div>
        </div>
      );
    }
  }

  const renderTabBody = (tab: Tab, pane: "main" | "split" = "main"): React.ReactNode => {
    const team = tab.team ?? store.teams[0]?.name ?? "";
    const view = tab.view ?? "all";
    // Everything done in a pane changes that pane's own tab.
    const split = pane === "split";
    const openTab = split ? openInSplit : openMainTab;
    const { openIssue, openDocument, openScreen, createDocument, openCycle, openIssueByNumber } =
      navigation(openTab);
    const patchTab = (patch: Partial<Tab>) =>
      setUi({
        tabs: snap.ui.tabs.map((t) => (t.id === tab.id ? { ...t, ...patch } : t)),
        ...(split && patch.id ? { splitTab: patch.id } : {}),
      });
    const setView = (next: string) =>
      patchTab({ view: next, title: VIEW_TITLES[next] ?? tab.title });
    // Popovers and keyboard requests belong to the active (left) pane.
    const displayOpen = split ? splitDisplayOpen : mainDisplayOpen;
    const setDisplayOpen = split ? setSplitDisplayOpen : setMainDisplayOpen;
    const filterOpen = split ? splitFilterOpen : mainFilterOpen;
    const setFilterOpen = split ? setSplitFilterOpen : setMainFilterOpen;
    const requests = split
      ? {}
      : { menuRequest: railMenu, focusRequest, subscribersRequest, relationRequest, linkRequest, templateRequest };
    const headerRequests = split ? {} : { teamRequest, reminderRequest };
  if (tab.kind === "issue") {
    const issue = store.issues.find((i) => String(i.number) === tab.target);
    const openRelated = (n: number) => {
      const next = store.issues.find((i) => i.number === n);
      if (next) openIssue(next);
    };
    return issue ? (
      <>
        <IssueHeader
          issue={issue}
          projectName={issue.project}
          onOpenIssue={openRelated}
          {...headerRequests}
          onOpenTab={openTab}
          onDelete={() => void deleteIssue(issue)}
        />
        <IssueDetail issue={issue} onOpenIssue={openRelated} {...requests} />
      </>
    ) : null;
  } else if (tab.kind === "project") {
    const project = store.projects.find((p) => p.name === tab.target);
    return project ? (
      <>
        <ProjectHeader project={project} />
        <ProjectPage
          project={project}
          onNewIssue={() =>
            setComposer({ open: true, fullscreen: false, preset: { project: project.name } })
          }
          view={tab.view}
          onView={(next) => patchTab({ view: next })}
          onOpenIssue={openIssue}
        />
      </>
    ) : null;
  } else if (tab.kind === "view") {
    // A tab can outlive its view; fall back to the issues list rather than
    // drawing an empty page.
    const saved = store.views.find((v) => v.name === tab.target);
    if (!saved) {
      return (
        <>
          <Header
            title="Issues"
            context={team}
            onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
          />
          <IssueList
            team={team}
            view={view}
            onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
            onShowAll={() =>
              openTab({
                id: `issues:${team}:all`,
                kind: "issues",
                team,
                target: null,
                view: "all",
                title: "All issues",
              })
            }
            onView={setView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={openIssue}
            onNewInColumn={newInColumn}
            onNewInGroup={newInColumn}
            onDisplayChange={(next) => setDisplay(`issues:${team}:${view}`, next)}
            filterOpen={filterOpen}
            onFilterOpen={setFilterOpen}
          />
        </>
      );
    } else
    return saved ? (
      <>
        <Header
          title={saved.name}
          context={team}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
          favourite={{
            on: store.favourite_views.includes(saved.name),
            toggle: () =>
              void run({
                type: "SetViewFavourite",
                name: saved.name,
                favourite: !store.favourite_views.includes(saved.name),
              }),
          }}
        />
        <IssueList
          team={team}
          view="all"
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
          onShowAll={() =>
            openTab({
              id: `issues:${team}:all`,
              kind: "issues",
              team,
              target: null,
              view: "all",
              title: "All issues",
            })
          }
          onView={() => {}}
          onDisplay={() => setDisplayOpen((v) => !v)}
          displayOpen={displayOpen}
          onOpenIssue={openIssue}
          viewKey={`view:${saved.name}`}
          savedView={saved}
          onViewDeleted={() => closeTab(tab.id)}
          onViewRenamed={(name) =>
            patchTab({ id: `view:${name}`, target: name, title: name })
          }
          onDisplayChange={(next) => setDisplay(`view:${saved.name}`, next)}
          filterOpen={filterOpen}
          onFilterOpen={setFilterOpen}
        />
      </>
    ) : null;
  } else if (tab.kind === "cycles") {
    return (
      <>
        <Header
          title="Cycles"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <CyclesScreen onOpenCycle={openCycle} />
      </>
    );
  } else if (tab.kind === "cycle") {
    const cycle = store.cycles.find((c) => c.name === tab.target);
    return (
      <>
        <Header
          title={tab.title}
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        {cycle ? (
          <>
          <CyclePage cycle={cycle} />
          <IssueList
            team=""
            view={null}
            cycle={cycle.name}
            viewKey={`cycle:${cycle.name}`}
            hideTabs
            onView={() => {}}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={openIssue}
            onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
            onDisplayChange={(next) => setDisplay(`cycle:${cycle.name}`, next)}
            filterOpen={filterOpen}
            onFilterOpen={setFilterOpen}
          />
          </>
        ) : (
          <div className="list-empty">
            <p className="list-empty-title">This cycle is gone.</p>
          </div>
        )}
      </>
    );
  } else if (tab.kind === "documents") {
    return (
      <>
        <Header
          title="Documents"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <DocumentsScreen
          onOpenDocument={openDocument}
          onNewDocument={() => createDocument(null)}
        />
      </>
    );
  } else if (tab.kind === "document") {
    const docId = Number(tab.target);
    const doc = store.documents.find((d) => d.id === docId);
    return (
      <>
        <Header
          title={doc?.title ?? "Document"}
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        {doc ? (
          <DocumentPage id={docId} onOpenIssue={openIssueByNumber} onDeleted={() => closeIssueTab(tab.id)} />
        ) : (
          <div className="list-empty">
            <p className="list-empty-title">This document is gone.</p>
          </div>
        )}
      </>
    );
  } else if (tab.kind === "reviews") {
    return (
      <>
        <Header
          title="Reviews"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <ReviewsScreen onOpenIssue={openIssueByNumber} />
      </>
    );
  } else if (tab.kind === "home") {
    const homeTeam = tab.team ? store.teams.find((t) => t.name === tab.team) : undefined;
    const teamGone = tab.team !== null && !homeTeam;
    return (
      <>
        <Header
          title={tab.team ?? "Home"}
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        {teamGone ? (
          <div className="list-empty">
            <p className="list-empty-title">This team is gone.</p>
          </div>
        ) : homeTeam ? (
          <TeamHome
            team={homeTeam}
            onOpenDocument={openDocument}
            onNewTeamDocument={() => createDocument(homeTeam.name)}
            onOpenMembers={() => openScreen("members", "Members")}
            onOpenDocuments={() => openScreen("documents", "Documents")}
          />
        ) : (
          <WorkspaceHome
            onOpenDocument={openDocument}
            onNewDocument={() => createDocument(null)}
            onOpenDocuments={() => openScreen("documents", "Documents")}
            onOpenMembers={() => openScreen("members", "Members")}
          />
        )}
      </>
    );
  } else if (tab.kind === "triage") {
    return (
      <>
        <Header
          title="Triage"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <TriageScreen onOpenIssue={openIssueByNumber} />
      </>
    );
  } else if (tab.kind === "search") {
    return (
      <>
        <Header
          title="Search"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <SearchScreen
          onOpen={(hit) => {
            if (hit.kind === "Documents") openDocument(Number(hit.target));
            else if (hit.kind === "Projects") {
              const found = useApp.getState().snap!.store.projects.find((p) => p.name === hit.target);
              openTab({
                id: `project:${hit.target}`,
                kind: "project",
                team: found?.team ?? null,
                target: String(hit.target),
                view: null,
                title: String(hit.target),
              });
            } else openIssueByNumber(Number(hit.target));
          }}
        />
      </>
    );
  } else if (tab.kind === "drafts") {
    return (
      <>
        <Header
          title="Drafts"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <DraftsScreen
          onFinish={(draft) =>
            setComposer({
              open: true,
              fullscreen: false,
              preset: {
                title: draft.title,
                description: draft.description,
                project: draft.project || undefined,
                team: draft.team || undefined,
                labels: draft.labels,
                parent: draft.parent,
                draftId: draft.id,
              },
            })
          }
          onOpenIssue={openIssueByNumber}
        />
      </>
    );
  } else if (tab.kind === "members") {
    return (
      <>
        <Header
          title="Members"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <MembersScreen />
      </>
    );
  } else if (tab.kind === "teams") {
    return (
      <>
        <Header
          title="Teams"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <TeamsScreen
          onOpenTeam={(name) =>
            openTab({
              id: `home:${name}:`,
              kind: "home",
              team: name,
              target: null,
              view: null,
              title: name,
            })
          }
        />
      </>
    );
  } else if (tab.kind === "agent") {
    return (
      <>
        <Header
          title="Agent"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <NotInHoopoe
          title="The agent is not part of Hoopoe"
          reason="An agent needs a hosted model, an environment and a key. Hoopoe runs locally and talks to nothing."
        />
      </>
    );
  } else if (tab.kind === "automations") {
    return (
      <>
        <Header
          title="Automations"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <NotInHoopoe
          title="Automations are not part of Hoopoe"
          reason="Automations need a scheduler that keeps running when the window is closed. Hoopoe has none; nothing runs on its own."
        />
      </>
    );
  } else if (tab.kind === "archive") {
    return (
      <>
        <Header
          title="Archive"
          context={team}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <ArchiveScreen team={team} onOpenIssue={openIssue} />
      </>
    );
  } else if (tab.kind === "initiatives") {
    return (
      <>
        <Header
          title="Initiatives"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <InitiativesScreen />
      </>
    );
  } else if (tab.kind === "dashboards") {
    return (
      <>
        <Header
          title="Dashboards"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <NotInHoopoe
          title="Dashboards are not part of Hoopoe"
          reason="Dashboards need a query engine over saved metrics. Hoopoe shows progress on each project and in each saved view instead."
        />
      </>
    );
  } else if (tab.kind === "customers") {
    return (
      <>
        <Header
          title="Customers"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <NotInHoopoe
          title="Customers are not part of Hoopoe"
          reason="Customer requests need customer accounts and a hosted service. Hoopoe is a single local workspace."
        />
      </>
    );
  } else if (tab.kind === "customize") {
    return (
      <>
        <Header
          title="Customize sidebar"
          context={null}
          onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
        />
        <CustomizeScreen />
      </>
    );
  } else {
    return (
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
            onNewIssue={() => setComposer({ open: true, fullscreen: false, preset: null })}
            onShowAll={() => {
              const scope = tab.team ?? store.teams[0]?.name ?? null;
              openTab({
                id: `issues:${scope ?? ""}:all`,
                kind: "issues",
                team: scope,
                target: null,
                view: "all",
                title: "All issues",
              });
            }}
            onView={setView}
            onDisplay={() => setDisplayOpen((v) => !v)}
            displayOpen={displayOpen}
            onOpenIssue={openIssue}
            onNewInColumn={newInColumn}
            onNewInGroup={newInColumn}
            onDisplayChange={(next) =>
              // The same key IssueList reads: a workspace tab has no team.
              setDisplay(`issues:${tab.team ?? ""}:${view}`, next)
            }
            filterOpen={filterOpen}
            onFilterOpen={setFilterOpen}
          />
        ) : tab.kind === "projects" ? (
          <ProjectsScreen
            team={tab.team}
            onNewProject={() => setQuickCreate("project")}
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
          <div className="blank-screen">
            <p className="blank-title">{tab.title}</p>
            <p className="blank-body">Hoopoe does not have this screen yet.</p>
          </div>
        )}
      </>
    );
  }

  };

  const body = renderTabBody(tab);
  const splitTab = snap.ui.splitTab
    ? snap.ui.tabs.find((t) => t.id === snap.ui.splitTab) ?? null
    : null;
  const setSplit = (id: string | null) => void setUi({ splitTab: id });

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
            // Leave Settings for the tab that opened it.
            const rest = snap.ui.tabs.filter((t) => t.id !== tab.id);
            if (rest.length > 0) {
              const opener = rest.findIndex((t) => t.id === openerOf(tab.id));
              const fallback = Math.min(snap.ui.active, rest.length - 1);
              setUi({ tabs: rest, active: opener >= 0 ? opener : fallback });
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
          onAdvanced={(query) => setAdvanced({ open: true, query })}
          onRun={(action) => {
            setCommandOpen(false);
            if (action.kind === "openShortcuts") setShortcutsOpen(true);
            else if (action.kind === "createIssue")
              setComposer({ open: true, fullscreen: action.fullscreen, preset: null });
            else if (action.kind === "shortcut")
              dispatchShortcut(action.id, action.key ?? "");
          }}
        />
        <AdvancedSearch
          open={advanced.open}
          initialQuery={advanced.query}
          onClose={() => setAdvanced({ open: false, query: "" })}
        />
        <ShortcutsDrawer open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        <HelpMenu
          open={helpOpen}
          onClose={() => setHelpOpen(false)}
          onShortcuts={() => {
            setHelpOpen(false);
            setShortcutsOpen(true);
          }}
        />
        <IssueComposer
          open={composer.open}
          fullscreen={composer.fullscreen}
          team={team}
          project={null}
          preset={composer.preset}
          onClose={() => setComposer({ open: false, fullscreen: false, preset: null })}
          onCreated={(created) =>
            openTab({
              id: `issue:${created.number}`,
              kind: "issue",
              team: created.team,
              target: String(created.number),
              view: null,
              title: `${issueKey(created, store.teams)} ${created.title}`,
            })
          }
        />
      </>
    );
  }

  return (
    <>
      <Shell onHelp={() => setShortcutsOpen(true)}>
        {splitTab ? (
          <div className="split-panes">
            <div className="split-pane">{body}</div>
            <div className="split-pane split-pane-right">
              <PaneContext.Provider value="split">
                {renderTabBody(splitTab, "split")}
              </PaneContext.Provider>
            </div>
          </div>
        ) : (
          body
        )}
      </Shell>
      <IssueContextMenu
        onOpenIssue={(issue) => openIssue(issue)}
        onDelete={(issue) => void deleteIssue(issue)}
      />
      <CommandMenu
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        contextLabel={contextLabel}
        onAdvanced={(query) => setAdvanced({ open: true, query })}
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
          } else if (action.kind === "shortcut") {
            dispatchShortcut(action.id, action.key ?? "");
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
              initiatives: "Initiatives",
              home: "Home",
            };
            const kinds: Record<string, Tab["kind"]> = {
              inbox: "inbox",
              issues: "issues",
              projects: "projects",
              views: "views",
              initiatives: "initiatives",
              home: "home",
            };
            const kind = kinds[action.id];
            if (kind) {
              // Initiatives are workspace-wide; the rest open on the first team.
              const scope = kind === "initiatives" ? null : teamName;
              openTab({
                id: `${kind}:${scope ?? ""}:${kind === "issues" ? "all" : ""}`,
                kind,
                team: scope,
                target: null,
                view: kind === "issues" ? "all" : null,
                title: titles[action.id] ?? action.id,
              });
            }
          }
        }}
      />
      <AdvancedSearch
        open={advanced.open}
        initialQuery={advanced.query}
        onClose={() => setAdvanced({ open: false, query: "" })}
      />
      <ShortcutsDrawer open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <HelpMenu
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onShortcuts={() => {
          setHelpOpen(false);
          setShortcutsOpen(true);
        }}
      />
      <QuickCreate kind={quickCreate} team={team} onClose={() => setQuickCreate(null)} />
      <ProjectPicker
        open={picker === "project"}
        onClose={() => setPicker(null)}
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
      <IssuePicker open={picker === "issue"} onClose={() => setPicker(null)} onPick={openIssue} />
      <DocumentPicker
        open={picker === "document"}
        onClose={() => setPicker(null)}
        onPick={(document) =>
          openTab({
            id: `document:${document.id}`,
            kind: "document",
            team: document.team,
            target: String(document.id),
            view: null,
            title: document.title,
          })
        }
      />
      <TeamPicker
        open={picker === "team"}
        onClose={() => setPicker(null)}
        onPick={(picked) =>
          openTab({
            id: `issues:${picked.name}:all`,
            kind: "issues",
            team: picked.name,
            target: null,
            view: "all",
            title: "All issues",
          })
        }
      />
      <CyclePicker
        open={picker === "cycle"}
        onClose={() => setPicker(null)}
        onPick={(cycle) =>
          openTab({
            id: `cycle:${cycle.name}`,
            kind: "cycle",
            team: null,
            target: cycle.name,
            view: null,
            title: cycle.name,
          })
        }
      />
      <UserPicker
        open={picker === "user"}
        onClose={() => setPicker(null)}
        onPick={() => openScreen("members", "Members")}
      />
      <ViewPicker
        open={picker === "view"}
        onClose={() => setPicker(null)}
        onPick={(v) =>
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
      <FavouritePicker
        open={picker === "favourite"}
        onClose={() => setPicker(null)}
        onPick={(target) => {
          if (target.kind === "issue") {
            openIssue(target.issue);
          } else if (target.kind === "project") {
            openTab({
              id: `project:${target.project.name}`,
              kind: "project",
              team: target.project.team,
              target: target.project.name,
              view: "overview",
              title: target.project.name,
            });
          } else {
            openTab({
              id: `view:${target.view.name}`,
              kind: "view",
              team,
              target: target.view.name,
              view: null,
              title: target.view.name,
            });
          }
        }}
      />
      <IssueComposer
        open={composer.open}
        fullscreen={composer.fullscreen}
        team={team}
        project={tab.kind === "project" ? tab.target : null}
        preset={composer.preset}
        onClose={() => setComposer({ open: false, fullscreen: false, preset: null })}
        onCreated={openIssue}
      />
    </>
  );
}
