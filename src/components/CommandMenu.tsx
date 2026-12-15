import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { PALETTE } from "../palette";
import type { JSX } from "react";
import type { Command, Issue, Snapshot } from "../backend/types";
import { useApp } from "../store";
import { IMPLEMENTED, NEEDS_FOCUS, SHORTCUTS } from "../keyboard";
import {
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  orderedStates,
  sameStatus,
  statusFlavor,
  statusLabel,
} from "../selectors";
import {
  IconCube,
  IconDocuments,
  IconHelp,
  IconSearch,
  IconTarget,
  IconViews,
  StatusIcon,
} from "./Icons";
import "../styles/command-menu.css";

export type ChoiceKind = "status" | "priority" | "assignee" | "label" | "project" | "cycle";

export type CommandAction =
  | { kind: "navigate"; id: string } // "inbox" | "issues" | "projects" | "views" | "home"
  | { kind: "openIssue"; number: number }
  | { kind: "openProject"; name: string }
  | { kind: "openShortcuts" }
  | { kind: "createIssue"; fullscreen: boolean }
  | { kind: "createLabel" }
  | { kind: "createProject" }
  | { kind: "copy"; text: string }
  | { kind: "run"; command: Command }
  /** A shortcut from the registry, run through the same dispatcher as its keys. */
  | { kind: "shortcut"; id: string; key?: string }
  /** The advanced search, reading descriptions and comments too. */
  | { kind: "deep"; query: string }
  /** A second step: the menu swaps its list for this action's choices. */
  | { kind: "choose"; number: number; choice: ChoiceKind };

type Shortcut = { keys: string[]; chord: boolean };

type Row =
  | {
      key: string;
      kind: "command";
      icon: "go" | "help";
      label: string;
      shortcut: Shortcut | null;
      /** Null until the command has something behind it. */
      action: CommandAction | null;
    }
  | {
      key: string;
      kind: "issue";
      status: string;
      identifier: string;
      title: string;
      action: CommandAction;
      /** The part of the title the query matched, to be highlighted. */
      hit: { start: number; length: number } | null;
      /** Where an advanced search found it: Title, Description or Comment. */
      note?: string;
      /** True for the sub-rows of an issue: its actions, or their choices. */
      sub?: boolean;
    }
  | {
      key: string;
      kind: "entity";
      icon: "project" | "cycle" | "view" | "document";
      label: string;
      suffix: string | null;
      action: CommandAction;
    }
  | {
      key: string;
      kind: "info";
      label: string;
      suffix: string;
      suffixKind: "query" | "hint";
      action: CommandAction | null;
    };

type Group = { key: string; title: string | null; rows: Row[] };

/* Shortcuts: inbox "G then I" is confirmed by 05-palette-search.png; issues
   (G M), projects (G P) and views (O V) come from reference/SCREENS.md. No
   chord is documented for home, so that row shows none. */
const NAVIGATION: { id: string; label: string; shortcut: Shortcut | null }[] = [
  { id: "inbox", label: "Go to inbox", shortcut: { keys: ["G", "I"], chord: true } },
  { id: "issues", label: "Go to issues", shortcut: { keys: ["G", "M"], chord: true } },
  { id: "projects", label: "Go to projects", shortcut: { keys: ["G", "P"], chord: true } },
  { id: "views", label: "Go to views", shortcut: { keys: ["O", "V"], chord: true } },
  { id: "home", label: "Go to home", shortcut: null },
];

const HELP: { key: string; label: string; action: CommandAction }[] = [
  { key: "shortcuts", label: "Keyboard shortcuts", action: { kind: "openShortcuts" } },
];

/* What the menu offers before anything is typed, from
   34-palette-team-default.png and 35-palette-team-default-2.png. */
const DEFAULT_COMMANDS: {
  group: string;
  label: string;
  shortcut: Shortcut | null;
  action: CommandAction | null;
}[] = [
  {
    group: "Issues",
    label: "Create new issue...",
    shortcut: { keys: ["C"], chord: false },
    action: { kind: "createIssue", fullscreen: false },
  },
  {
    group: "Issues",
    label: "Create issue in fullscreen...",
    shortcut: { keys: ["V"], chord: false },
    action: { kind: "createIssue", fullscreen: true },
  },
  {
    group: "Issues",
    label: "Create new label...",
    shortcut: null,
    action: { kind: "createLabel" },
  },
  {
    group: "Projects",
    label: "Create new project...",
    shortcut: { keys: ["N", "P"], chord: true },
    action: { kind: "createProject" },
  },
  {
    group: "Documents",
    label: "Create new document in...",
    shortcut: { keys: ["N", "D"], chord: true },
    action: null,
  },
  { group: "Documents", label: "View recently deleted documents", shortcut: null, action: null },
  { group: "Views", label: "Create view...", shortcut: null, action: null },
  {
    group: "Team",
    label: "Copy team title",
    shortcut: { keys: ["Ctrl", "⇧", "↵"], chord: false },
    action: null,
  },
  { group: "Automations", label: "Create new automation...", shortcut: null, action: null },
  { group: "Automations", label: "Run automation on the team...", shortcut: null, action: null },
];

const MAX_ISSUE_ROWS = 6;

const IconGo = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 8h9" />
      <path d="M9.5 5l3 3-3 3" />
    </g>
  </svg>
);

const IconEnter = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.5 2.5v4.5h-8" />
      <path d="M5 4.5L2.5 7 5 9.5" />
    </g>
  </svg>
);

const IconArrowSmall = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 6h7" />
      <path d="M7 3.5L9.5 6 7 8.5" />
    </g>
  </svg>
);

function identifierOf(issue: Issue, snap: Snapshot): string {
  const key = snap.store.teams.find((t) => t.name === issue.team)?.key ?? "ISS";
  return `${key}-${issue.number}`;
}

/** Where a title or key matched, so the row can show it. */
function titleHit(title: string, query: string): { start: number; length: number } | null {
  const at = title.toLowerCase().indexOf(query);
  if (at < 0) return null;
  return { start: at, length: query.length };
}

function matchIssues(snap: Snapshot | null, query: string): Row[] {
  if (!snap) return [];
  // A bare number is the issue's own number: "123" and "SMO-123" both find it.
  const digits = /^\d+$/.test(query);
  const scored: { row: Row; score: number; number: number }[] = [];
  for (const issue of snap.store.issues) {
    if (issue.deleted) continue;
    const identifier = identifierOf(issue, snap);
    const id = identifier.toLowerCase();
    const title = issue.title.toLowerCase();
    let score = -1;
    if (id === query) score = 0;
    else if (digits && String(issue.number) === query) score = 0;
    else if (id.startsWith(query)) score = 1;
    else if (digits && String(issue.number).startsWith(query)) score = 1;
    else if (id.includes(query)) score = 2;
    else if (title.includes(query)) score = 3;
    else if (title.split(/[^a-z0-9]+/).some((w) => w.startsWith(query))) score = 4;
    if (score < 0) continue;
    scored.push({
      row: {
        key: `issue:${issue.number}`,
        kind: "issue",
        status: issue.status,
        identifier,
        title: issue.title,
        action: { kind: "openIssue", number: issue.number },
        hit: score >= 3 ? titleHit(issue.title, query) : null,
      },
      score,
      number: issue.number,
    });
  }
  scored.sort((a, b) => a.score - b.score || a.number - b.number);
  return scored.slice(0, MAX_ISSUE_ROWS).map((s) => s.row);
}

function matchEntities(snap: Snapshot | null, query: string): Group[] {
  if (!snap) return [];
  const { store } = snap;
  const hit = (name: string) => name.toLowerCase().includes(query);
  const groups: Group[] = [];

  const projects = store.projects
    .filter((p) => !p.archived && hit(p.name))
    .slice(0, 4)
    .map<Row>((p) => ({
      key: `project:${p.name}`,
      kind: "entity",
      icon: "project",
      label: p.name,
      suffix: "Project",
      action: { kind: "openProject", name: p.name },
    }));
  if (projects.length) groups.push({ key: "projects", title: "Projects", rows: projects });

  const cycles = store.cycles
    .filter((c) => hit(c.name))
    .slice(0, 4)
    .map<Row>((c) => ({
      key: `cycle:${c.name}`,
      kind: "entity",
      icon: "cycle",
      label: c.name,
      suffix: "Cycle",
      action: { kind: "navigate", id: "cycles" },
    }));
  if (cycles.length) groups.push({ key: "cycles", title: "Cycles", rows: cycles });

  const views = store.views
    .filter((v) => hit(v.name))
    .slice(0, 4)
    .map<Row>((v) => ({
      key: `view:${v.name}`,
      kind: "entity",
      icon: "view",
      label: v.name,
      suffix: "View",
      action: { kind: "navigate", id: "views" },
    }));
  if (views.length) groups.push({ key: "views", title: "Views", rows: views });

  const seen = new Set<string>();
  const documents: Row[] = [];
  for (const issue of store.issues) {
    for (const link of issue.links) {
      if (link.kind !== "Document" || seen.has(link.label) || !hit(link.label)) continue;
      seen.add(link.label);
      documents.push({
        key: `document:${link.label}`,
        kind: "entity",
        icon: "document",
        label: link.label,
        suffix: identifierOf(issue, snap),
        action: { kind: "openIssue", number: issue.number },
      });
    }
  }
  if (documents.length) {
    groups.push({ key: "documents", title: "Documents", rows: documents.slice(0, 4) });
  }

  return groups;
}

/** The keys one registry entry shows, split the way the row draws them. */
function keysOf(keys: string): Shortcut {
  const [first, second] = keys.split(" then ");
  return second
    ? { keys: [...first.split(/\s+/), ...second.split(/\s+/)], chord: true }
    : { keys: first.split(/\s+/), chord: false };
}

/** Every shortcut the app answers, found by what it does. */
function shortcutRows(query: string): Row[] {
  return SHORTCUTS.filter(
    (s) =>
      IMPLEMENTED.has(s.id) &&
      !NEEDS_FOCUS.has(s.id) &&
      s.label.toLowerCase().includes(query),
  ).map<Row>((s) => ({
    key: `shortcut:${s.id}`,
    kind: "command",
    icon: "go",
    label: s.label,
    shortcut: keysOf(s.keys),
    // A range needs a digit; running it from the menu takes the first one.
    action: { kind: "shortcut", id: s.id, key: /\d-\d$/.test(s.keys) ? "1" : undefined },
  }));
}

/** A search that reads descriptions and comments, not only titles and keys. */
function deepRows(snap: Snapshot, query: string): Row[] {
  const rows: Row[] = [];
  for (const issue of snap.store.issues) {
    if (issue.deleted) continue;
    const where: string[] = [];
    if (issue.title.toLowerCase().includes(query)) where.push("Title");
    if (issue.description.toLowerCase().includes(query)) where.push("Description");
    if (issue.comments.some((c) => c.body.toLowerCase().includes(query))) where.push("Comment");
    if (where.length === 0) continue;
    rows.push({
      key: `deep:${issue.number}`,
      kind: "issue",
      status: issue.status,
      identifier: identifierOf(issue, snap),
      title: issue.title,
      action: { kind: "openIssue", number: issue.number },
      hit: null,
      note: where.join(" · "),
    });
    if (rows.length >= 12) break;
  }
  return rows;
}

/** The actions offered on the top issue match, each a step that may ask for a
 *  second choice. Shortcuts follow the drawer's issue section. */
const ISSUE_ACTIONS: { choice: ChoiceKind; label: string; shortcut: string | null }[] = [
  { choice: "status", label: "Set status...", shortcut: "S" },
  { choice: "priority", label: "Set priority...", shortcut: "P" },
  { choice: "assignee", label: "Assign...", shortcut: "A" },
  { choice: "label", label: "Add label...", shortcut: "L" },
  { choice: "project", label: "Move to project...", shortcut: null },
  { choice: "cycle", label: "Add to cycle...", shortcut: "⇧ C" },
];

function actionRows(issue: Issue): Row[] {
  return ISSUE_ACTIONS.map((a) => ({
    key: `choose:${issue.number}:${a.choice}`,
    kind: "command" as const,
    icon: "go" as const,
    label: a.label,
    shortcut: a.shortcut
      ? { keys: a.shortcut.split(" "), chord: a.shortcut.includes(" ") }
      : null,
    action: { kind: "choose" as const, number: issue.number, choice: a.choice },
  }));
}

/** The second step: the values an action can take for one issue. */
function choiceRows(snap: Snapshot, number: number, choice: ChoiceKind): Row[] {
  const issue = snap.store.issues.find((i) => i.number === number);
  if (!issue) return [];
  const { store } = snap;
  const run = (patch: Partial<Issue>): CommandAction => ({
    kind: "run",
    command: { type: "UpdateIssue", number, patch },
  });
  const row = (key: string, label: string, action: CommandAction, icon: "go" | "help" = "go"): Row => ({
    key: `choice:${number}:${key}`,
    kind: "command",
    icon,
    label,
    shortcut: null,
    action,
  });

  switch (choice) {
    case "status":
      return orderedStates(store).map(({ name }) =>
        row(
          `status:${name}`,
          `${name}${sameStatus(name, issue.status) ? " · current" : ""}`,
          run({ status: name }),
        ),
      );
    case "priority":
      return PRIORITY_ORDER.map((p) =>
        row(
          `priority:${p}`,
          `${p === "None" ? "No priority" : p}${p === issue.priority ? " · current" : ""}`,
          run({ priority: p }),
        ),
      );
    case "assignee":
      return [
        ...store.members.map((m) =>
          row(`assignee:${m.name}`, `${m.name}${m.name === issue.assignee ? " · current" : ""}`, run({ assignee: m.name })),
        ),
        row("assignee:none", "No assignee", run({ assignee: null })),
      ];
    case "label":
      return store.labels.map((l) => {
        const on = issue.labels.includes(l.name);
        return row(
          `label:${l.name}`,
          `${on ? "Remove" : "Add"} label: ${l.name}`,
          run({
            labels: on ? issue.labels.filter((n) => n !== l.name) : [...issue.labels, l.name],
          }),
        );
      });
    case "project":
      return store.projects
        .filter((p) => !p.archived)
        .map((p) =>
          row(`project:${p.name}`, `${p.name}${p.name === issue.project ? " · current" : ""}`, run({ project: p.name })),
        );
    case "cycle":
      return [
        ...store.cycles.map((c) =>
          row(`cycle:${c.name}`, `${c.name}${c.name === issue.cycle ? " · current" : ""}`, run({ cycle: c.name })),
        ),
        row("cycle:none", "No cycle", run({ cycle: null })),
      ];
  }
}

const CHOICE_TITLE: Record<ChoiceKind, string> = {
  status: "Set status",
  priority: "Set priority",
  assignee: "Assign",
  label: "Add or remove label",
  project: "Move to project",
  cycle: "Add to cycle",
};

function buildGroups(snap: Snapshot | null, rawQuery: string): Group[] {
  const query = rawQuery.trim().toLowerCase();
  const groups: Group[] = [];
  const teamName = snap?.store.teams[0]?.name ?? "Team";

  const commandRows: Row[] = DEFAULT_COMMANDS.filter(
    (c) => !query || c.label.toLowerCase().includes(query),
  ).map((c, i) => ({
    key: `cmd:${i}`,
    kind: "command",
    icon: "go",
    label: c.label,
    shortcut: c.shortcut,
    action: c.label === "Copy team title" ? { kind: "copy", text: teamName } : c.action,
  }));

  const byGroup = new Map<string, Row[]>();
  DEFAULT_COMMANDS.filter((c) => !query || c.label.toLowerCase().includes(query)).forEach(
    (c, i) => {
      const title = c.group === "Team" ? `Team ${teamName}` : c.group;
      const list = byGroup.get(title) ?? [];
      list.push(commandRows[i]);
      byGroup.set(title, list);
    },
  );
  for (const [title, rows] of byGroup) {
    if (rows.length > 0) groups.push({ key: `group:${title}`, title, rows });
  }

  const navRows: Row[] = query
    ? NAVIGATION.filter((n) => n.label.toLowerCase().includes(query)).map((n) => ({
        key: `nav:${n.id}`,
        kind: "command",
        icon: "go",
        label: n.label,
        shortcut: n.shortcut,
        action: { kind: "navigate", id: n.id },
      }))
    : [];
  if (navRows.length > 0) groups.push({ key: "navigation", title: "Navigation", rows: navRows });

  const helpRows: Row[] = query
    ? HELP.filter((h) => h.label.toLowerCase().includes(query)).map((h) => ({
        key: `help:${h.key}`,
        kind: "command",
        icon: "help",
        label: h.label,
        shortcut: null,
        action: h.action,
      }))
    : [];
  if (helpRows.length > 0) groups.push({ key: "help", title: "Help", rows: helpRows });

  // The registry itself: every shortcut the app answers, by name.
  const shortcutGroup = query ? shortcutRows(query) : [];
  if (shortcutGroup.length > 0) {
    groups.push({ key: "shortcuts", title: "Shortcuts", rows: shortcutGroup });
  }

  const issueRows = query ? matchIssues(snap, query) : [];
  if (issueRows.length > 0) groups.push({ key: "issues", title: null, rows: issueRows });

  // Actions follow the top match, so the menu can change the issue it found.
  const top = issueRows[0];
  if (query && top && top.kind === "issue" && snap) {
    const number = top.action.kind === "openIssue" ? top.action.number : null;
    const found = number !== null ? snap.store.issues.find((i) => i.number === number) : null;
    if (found) groups.push({ key: "actions", title: "Actions", rows: actionRows(found) });
  }

  if (query && snap) {
    for (const g of matchEntities(snap, query)) groups.push(g);
  }

  if (query) {
    const trimmed = rawQuery.trim();
    // Nothing at all: point at the wider search. Something found: offer to
    // widen it. Shortcut-only matches are still results, so they get no
    // "No results found" row underneath them.
    if (groups.length === 0) {
      groups.push({
        key: "quick",
        title: `Quick results for "${trimmed}"`,
        rows: [
          {
            key: "quick:none",
            kind: "info",
            label: "No results found",
            suffix: "Go to advanced search",
            suffixKind: "hint",
            action: { kind: "deep", query: trimmed },
          },
        ],
      });
    } else if (issueRows.length > 0) {
      groups.push({
        key: "quick",
        title: `Quick results for "${trimmed}"`,
        rows: [
          {
            key: "quick:workspace",
            kind: "info",
            label: "Search entire workspace",
            suffix: trimmed,
            suffixKind: "query",
            action: { kind: "deep", query: trimmed },
          },
        ],
      });
    }
  }

  return groups;
}

export function CommandMenu(props: {
  open: boolean;
  onClose: () => void;
  onRun: (action: CommandAction) => void;
  /** Ctrl / or the footer hands the search to the advanced screen. */
  onAdvanced: (query: string) => void;
  contextLabel: string;
}): JSX.Element | null {
  const { open, onClose, onRun, onAdvanced, contextLabel } = props;
  const snap = useApp((s) => s.snap);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  /** The second step an action asked for: a value to pick for one issue. */
  const [choosing, setChoosing] = useState<{ number: number; choice: ChoiceKind } | null>(null);
  /** Advanced search: the query read against descriptions and comments. */
  const [deep, setDeep] = useState<string | null>(null);
  /** More actions: the issue whose actions are listed. */
  const [actionsFor, setActionsFor] = useState<number | null>(null);
  /** Quick look: the issue previewed without leaving the menu. */
  const [preview, setPreview] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => {
    if (choosing && snap) {
      return [
        {
          key: "choices",
          title: CHOICE_TITLE[choosing.choice],
          rows: choiceRows(snap, choosing.number, choosing.choice),
        },
      ];
    }
    if (actionsFor !== null && snap) {
      const issue = snap.store.issues.find((i) => i.number === actionsFor);
      if (issue) return [{ key: "actions", title: "Actions", rows: actionRows(issue) }];
    }
    if (deep !== null && snap) {
      return [
        {
          key: "deep",
          title: `Advanced search for "${deep}"`,
          rows: deepRows(snap, deep),
        },
      ];
    }
    return buildGroups(snap, query);
  }, [snap, query, choosing, deep, actionsFor]);
  const rows = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const active = rows.length > 0 ? Math.min(index, rows.length - 1) : 0;
  const previewIssue = preview !== null ? snap?.store.issues.find((i) => i.number === preview) ?? null : null;
  const previewChildren =
    previewIssue && snap
      ? snap.store.issues.filter((i) => i.parent === previewIssue.number && !i.deleted)
      : [];

  // Open: empty query, first row highlighted, search field focused.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    setChoosing(null);
    setDeep(null);
    setActionsFor(null);
    setPreview(null);
    inputRef.current?.focus();
  }, [open]);

  // Typing starts again from the top row.
  useEffect(() => {
    setIndex(0);
  }, [query, choosing, deep, actionsFor]);

  const run = (row: Row | undefined) => {
    if (!row || !row.action) return;
    // An action that needs a value swaps the list for that value's choices.
    if (row.action.kind === "choose") {
      setActionsFor(null);
      setDeep(null);
      setChoosing({ number: row.action.number, choice: row.action.choice });
      setQuery("");
      return;
    }
    if (row.action.kind === "deep") {
      setActionsFor(null);
      setChoosing(null);
      setDeep(row.action.query);
      return;
    }
    onRun(row.action);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        // One step back each time: preview, then actions, then deep search.
        if (preview !== null) setPreview(null);
        else if (actionsFor !== null) setActionsFor(null);
        else if (deep !== null) setDeep(null);
        else if (choosing) setChoosing(null);
        else onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => (rows.length > 0 ? (i + 1) % rows.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => (rows.length > 0 ? (i - 1 + rows.length) % rows.length : 0));
      } else if (e.key === "ArrowLeft") {
        if (preview !== null) {
          e.preventDefault();
          setPreview(null);
        }
      } else if (e.key === "ArrowRight") {
        const row = rows[active];
        if (row?.kind === "issue" && row.action.kind === "openIssue") {
          e.preventDefault();
          setPreview(row.action.number);
        }
      } else if (e.key === "Enter" && e.altKey) {
        e.preventDefault();
        const row = rows[active];
        // While quick look is up, More actions belong to the issue it shows.
        if (preview !== null) {
          setActionsFor(preview);
        } else if (row?.kind === "issue" && row.action.kind === "openIssue") {
          setActionsFor(row.action.number);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        onAdvanced(query.trim());
        onClose();
      } else if (e.key === "Enter") {
        e.preventDefault();
        run(rows[active]);
      }
    };
    // Capture, so the menu sees Escape before the app listener registered on
    // the first render can close the whole palette.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (!open) return null;

  const title = (row: Extract<Row, { kind: "issue" }>) => {
    if (!row.hit) return <span className="cm-row-title">{row.title}</span>;
    const before = row.title.slice(0, row.hit.start);
    const hit = row.title.slice(row.hit.start, row.hit.start + row.hit.length);
    const after = row.title.slice(row.hit.start + row.hit.length);
    return (
      <span className="cm-row-title">
        {before}
        <mark className="cm-mark">{hit}</mark>
        {after}
      </span>
    );
  };

  const entityIcon = (icon: "project" | "cycle" | "view" | "document") => {
    switch (icon) {
      case "project":
        return <IconCube size={16} color={PALETTE.icon} />;
      case "cycle":
        return <IconTarget size={16} color={PALETTE.icon} />;
      case "view":
        return <IconViews size={16} color={PALETTE.icon} />;
      case "document":
        return <IconDocuments size={16} color={PALETTE.icon} />;
    }
  };

  let flat = -1;

  return (
    <div className="cm-backdrop" onMouseDown={onClose}>
      <div
        className="cm-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cm-chip-row">
          {choosing ? (
            <span className="cm-chip">
              {`Issue ${snap?.store.teams.find((t) => t.name === snap?.store.issues.find((i) => i.number === choosing.number)?.team)?.key ?? "ISS"}-${choosing.number}`}
              <button
                className="cm-chip-clear"
                title="Back to search"
                onClick={() => setChoosing(null)}
              >
                ×
              </button>
            </span>
          ) : (
            <span className="cm-chip">
              {contextLabel}
              {query ? (
                <button
                  className="cm-chip-clear"
                  title="Clear the search"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                >
                  ×
                </button>
              ) : null}
            </span>
          )}
        </div>

        <div className="cm-search">
          <input
            ref={inputRef}
            className="cm-input"
            value={query}
            placeholder={choosing ? `Search ${CHOICE_TITLE[choosing.choice].toLowerCase()}...` : "Type a command or search..."}
            spellCheck={false}
            autoComplete="off"
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="cm-ask">Ask Hoopoe</span>
          <kbd className="cm-kbd">Tab</kbd>
        </div>

        <div className="cm-list" role="listbox">
          {groups.map((group) => (
            <div className="cm-group" key={group.key}>
              {group.title ? <div className="cm-group-head">{group.title}</div> : null}
              {group.rows.map((row) => {
                flat += 1;
                const here = flat;
                const shortcut = row.kind === "command" ? row.shortcut : null;
                const isGo = row.kind === "command" && row.icon === "go";
                const icon =
                  row.kind === "command" ? (
                    row.icon === "go" ? (
                      <IconGo />
                    ) : (
                      <IconHelp size={16} />
                    )
                  ) : row.kind === "issue" ? (
                    <StatusIcon status={row.status} size={16} />
                  ) : row.kind === "entity" ? (
                    entityIcon(row.icon)
                  ) : (
                    <IconSearch size={16} />
                  );
                return (
                  <div
                    className={here === active ? "cm-row is-on" : "cm-row"}
                    key={row.key}
                    role="option"
                    aria-selected={here === active}
                    onMouseMove={() => setIndex(here)}
                    onClick={() => run(row)}
                  >
                    <div className="cm-row-inner">
                      <span className={isGo ? "cm-row-icon is-go" : "cm-row-icon"}>{icon}</span>

                      {row.kind === "issue" ? (
                        <>
                          <span className="cm-row-id">{row.identifier}</span>
                          {title(row)}
                          {row.note ? <span className="cm-row-suffix">{row.note}</span> : null}
                        </>
                      ) : row.kind === "entity" ? (
                        <>
                          <span className="cm-row-label">{row.label}</span>
                          {row.suffix ? <span className="cm-row-suffix">{row.suffix}</span> : null}
                        </>
                      ) : (
                        <span className="cm-row-label">{row.label}</span>
                      )}

                      {row.kind === "info" ? (
                        <span className={`cm-row-suffix is-${row.suffixKind}`}>{row.suffix}</span>
                      ) : null}

                      {shortcut ? (
                        <span className="cm-row-shortcut">
                          {shortcut.keys.map((k, i) => (
                            <Fragment key={`${row.key}:${k}`}>
                              {i > 0 && shortcut.chord ? <span className="cm-then">then</span> : null}
                              <kbd className="cm-kbd">{k}</kbd>
                            </Fragment>
                          ))}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {previewIssue && snap ? (
          <div className="cm-preview">
            <div className="cm-preview-head">
              <span className="cm-row-id">{identifierOf(previewIssue, snap)}</span>
              <StatusIcon status={statusFlavor(snap.store, previewIssue.status)} size={14} />
              <span className="cm-preview-title">{previewIssue.title}</span>
            </div>
            <div className="cm-preview-meta">
              <span>{statusLabel(snap.store, previewIssue.status)}</span>
              <span>{PRIORITY_LABEL[previewIssue.priority]}</span>
              <span>{previewIssue.project}</span>
              {previewIssue.assignee ? <span>{previewIssue.assignee}</span> : null}
            </div>
            {previewIssue.description ? (
              <p className="cm-preview-body">{previewIssue.description}</p>
            ) : null}
            {previewIssue.labels.length > 0 ? (
              <div className="cm-preview-labels">
                {previewIssue.labels.map((label) => (
                  <span className="cm-preview-label" key={label}>
                    {label}
                  </span>
                ))}
              </div>
            ) : null}
            {previewChildren.length > 0 ? (
              <div className="cm-preview-subs">
                <span className="cm-preview-subs-head">
                  Sub-issues {previewChildren.filter((c) => c.status === "Done").length}/
                  {previewChildren.length}
                </span>
                {previewChildren.map((c) => (
                  <span className="cm-preview-sub" key={c.number}>
                    <StatusIcon status={c.status} size={12} />
                    <span className="cm-preview-sub-title">{c.title}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {query || choosing || deep !== null || actionsFor !== null ? <div className="cm-footer">
          <div className="cm-fgroup">
            <kbd className="cm-kbd">
              <IconEnter />
            </kbd>
            <span className="cm-flabel">{choosing ? "Choose" : "Open"}</span>
            <span className="cm-fgap" />
            <button
              className="cm-flabel cm-flabel-btn"
              onClick={() => {
                onAdvanced(query.trim());
                onClose();
              }}
            >
              Advanced search
            </button>
            <kbd className="cm-kbd">Ctrl</kbd>
            <kbd className="cm-kbd">/</kbd>
          </div>
          <div className="cm-fgroup">
            <kbd className="cm-kbd">Alt</kbd>
            <kbd className="cm-kbd">
              <IconEnter />
            </kbd>
            <span className="cm-flabel">More actions</span>
            <span className="cm-fgap" />
            <span className="cm-flabel">Quick look</span>
            <kbd className="cm-kbd">
              <IconArrowSmall />
            </kbd>
          </div>
        </div> : null}
      </div>
    </div>
  );
}
