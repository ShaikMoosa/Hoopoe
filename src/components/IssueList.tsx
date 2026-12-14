import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { arrowMenuKeys } from "../menus";
import { PALETTE } from "../palette";
import { displayFor, useApp } from "../store";
import {
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  STATUS_LABEL,
  STATUS_ORDER,
  applyFilter,
  childProgressMap,
  emptyFilter,
  filterActive,
  filterFromView,
  groupIssues,
  issuesForView,
  sameFilter,
  visibleIssues,
} from "../selectors";
import { Board } from "./Board";
import { GroupIcon } from "./GroupIcon";
import { DisplayOptionsPopover } from "./DisplayOptions";
import { FilterPopover } from "./FilterPopover";
import { isOverlayOpen, isTyping } from "../keyboard";
import type {
  DisplayOptions,
  Issue,
  Member,
  Priority,
  SavedView,
  Status,
  ViewFilter,
} from "../backend/types";
import {
  Avatar,
  IconBlocked,
  IconChevronDown,
  IconChevronRight,
  IconDisplay,
  IconFilter,
  IconPerson,
  IconPlus,
  IconSliders,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
  ChipIcon,
  IconBranch,
  IconClose,
  IconCube,
  IconLink,
  IconTarget,
} from "./Icons";

const TEAM_TABS = [
  { id: "active", label: "Active" },
  { id: "backlog", label: "Backlog" },
  { id: "all", label: "All issues" },
];

const WORKSPACE_TABS = [
  { id: "assigned", label: "Assigned" },
  { id: "created", label: "Created" },
  { id: "subscribed", label: "Subscribed" },
  { id: "activity", label: "Activity" },
];

export function ViewTabs({
  view,
  onView,
  onDisplay,
  displayOpen,
  workspace,
  onGear,
  savedName,
  onFilter,
  filterOpen,
  filtered,
}: {
  view: string | null;
  onView: (v: string) => void;
  onDisplay: () => void;
  displayOpen: boolean;
  /** The workspace issues screen has its own tabs. */
  workspace?: boolean;
  onGear?: () => void;
  /** A saved view shows its own name instead of the screen's tabs. */
  savedName?: string;
  onFilter?: () => void;
  filterOpen?: boolean;
  /** Some filter is in force, so the button carries a mark. */
  filtered?: boolean;
}) {
  const tabs = workspace ? WORKSPACE_TABS : TEAM_TABS;
  return (
    <div className="viewtabs">
      <div className="viewtabs-left">
        {savedName ? (
          <span className="viewtab on">{savedName}</span>
        ) : (
          tabs.map((t) => (
            <button
              key={t.id}
              className={`viewtab${view === t.id ? " on" : ""}`}
              onClick={() => onView(t.id)}
            >
              {t.label}
            </button>
          ))
        )}
        <button className="viewtab-gear" title="View settings" onClick={onGear}>
          <IconSliders size={16} color={PALETTE.icon} />
        </button>
      </div>
      <div className="viewtabs-right">
        <button
          className={`round-btn${filterOpen ? " on" : ""}${filtered ? " is-filtered" : ""}`}
          title="Filter"
          data-filter-trigger
          onClick={onFilter}
        >
          <IconFilter size={15} color={filtered ? PALETTE.accent : PALETTE.icon} />
        </button>
        <button className="round-btn" title="Group">
          <IconSliders size={15} color={PALETTE.icon} />
        </button>
        <button
          className={`round-btn${displayOpen ? " on" : ""}`}
          title="Display options"
          data-dop-trigger
          onClick={onDisplay}
        >
          <IconDisplay size={15} color={PALETTE.body} />
        </button>
      </div>
    </div>
  );
}

function LabelChip({ name, rgb }: { name: string; rgb: [number, number, number] }) {
  return (
    <span className="chip">
      <ChipIcon>
        <i className="chip-dot" style={{ background: `rgb(${rgb.join(",")})` }} />
      </ChipIcon>
      {name}
    </span>
  );
}

/** What the list keeps while an issue tab is open: its folded parents and
 *  where it was scrolled to, per view. */
const LIST_MEMORY = new Map<
  string,
  { folded: number[]; scroll: number; selected: number[]; anchor: number | null }
>();

function memoryFor(key: string) {
  let memory = LIST_MEMORY.get(key);
  if (!memory) {
    memory = { folded: [], scroll: 0, selected: [], anchor: null };
    LIST_MEMORY.set(key, memory);
  }
  return memory;
}

/** One choice in the selection toolbar: a label that opens its values. */
function BulkMenu({
  label,
  options,
  open,
  onToggle,
  onPick,
}: {
  label: string;
  options: { label: string; value: string }[];
  open: boolean;
  onToggle: () => void;
  onPick: (value: string) => void;
}) {
  return (
    <span className="bulk-menu-wrap" data-bulk-menu>
      <button className={`bulk-btn${open ? " on" : ""}`} onClick={onToggle}>
        {label}
        <IconChevronDown size={11} color={PALETTE.icon} />
      </button>
      {open ? (
        <div className="bulk-menu" role="menu">
          {options.map((option) => (
            <button
              className="bulk-item"
              key={option.value}
              role="menuitem"
              onClick={() => onPick(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

interface RowProps {
  issue: Issue;
  depth: number;
  ancestor: boolean;
  selected: boolean;
  cursor: boolean;
  rowKey: string;
  registerRow: (key: string, el: HTMLDivElement | null) => void;
  /** The live click handler, so a skipped render never calls a stale one. */
  onClickRef: React.MutableRefObject<(number: number, e: React.MouseEvent) => void>;
  properties: string[];
  showSubIssues: boolean;
  canFold: boolean;
  folded: boolean;
  onToggleFold: (n: number) => void;
  progress: { done: number; total: number };
  issueKey: string;
  labels: { name: string; rgb: [number, number, number] }[];
  assignee: Member | undefined;
  creator: Member | undefined;
  blockedByKeys: string[];
}

const memberSig = (m: Member | undefined) => (m ? `${m.initials}:${m.rgb.join(",")}` : "");
const labelsSig = (l: { name: string; rgb: [number, number, number] }[]) =>
  l.map((x) => `${x.name}:${x.rgb.join(",")}`).join("|");
const linkSig = (i: Issue) => i.links.map((l) => `${l.kind}:${l.label}:${l.state ?? ""}`).join("|");
const relSig = (i: Issue) => i.relations.map((r) => `${r.kind}:${r.other}`).join("|");

/** Two renders of one row, compared by what it draws. The snapshot is cloned
 *  on every change, so object identity says nothing; comparing the fields
 *  keeps a change to one issue from re-rendering the whole list. */
function sameRow(a: RowProps, b: RowProps): boolean {
  const x = a.issue;
  const y = b.issue;
  return (
    a.depth === b.depth &&
    a.ancestor === b.ancestor &&
    a.selected === b.selected &&
    a.cursor === b.cursor &&
    a.canFold === b.canFold &&
    a.folded === b.folded &&
    a.showSubIssues === b.showSubIssues &&
    a.progress.done === b.progress.done &&
    a.progress.total === b.progress.total &&
    a.issueKey === b.issueKey &&
    x.number === y.number &&
    x.title === y.title &&
    x.status === y.status &&
    x.priority === y.priority &&
    x.assignee === y.assignee &&
    x.project === y.project &&
    x.due === y.due &&
    x.estimate === y.estimate &&
    x.milestone === y.milestone &&
    x.cycle === y.cycle &&
    x.team === y.team &&
    x.creator === y.creator &&
    x.created === y.created &&
    x.updated === y.updated &&
    x.status_since === y.status_since &&
    x.parent === y.parent &&
    x.deleted === y.deleted &&
    x.labels.join("|") === y.labels.join("|") &&
    linkSig(x) === linkSig(y) &&
    relSig(x) === relSig(y) &&
    labelsSig(a.labels) === labelsSig(b.labels) &&
    memberSig(a.assignee) === memberSig(b.assignee) &&
    memberSig(a.creator) === memberSig(b.creator) &&
    a.blockedByKeys.join("|") === b.blockedByKeys.join("|") &&
    a.properties.join("|") === b.properties.join("|")
  );
}

/** Row geometry from the reference: the title starts 35px in, each level of
 *  sub-issues steps in 24px, the tree line sits 7px past the title and the
 *  fold control 23px before it. */
const ROW_INDENT = 35;
const TREE_STEP = 24;
const TREE_LINE_OFFSET = 7;
const FOLD_INDENT = 12;

const EMPTY_PROGRESS = { done: 0, total: 0 };
const EMPTY_KEYS: string[] = [];

const Row = memo(function Row({
  issue,
  depth,
  ancestor,
  selected,
  cursor,
  rowKey,
  registerRow,
  onClickRef,
  properties,
  showSubIssues,
  canFold,
  folded,
  onToggleFold,
  progress,
  issueKey,
  labels,
  assignee,
  creator,
  blockedByKeys,
}: RowProps) {
  const prs = issue.links.filter((l) => l.kind === "PullRequest");
  const links = issue.links.filter((l) => l.kind !== "PullRequest");
  const shownProgress = showSubIssues ? progress : { done: 0, total: 0 };
  const show = (name: string) => properties.includes(name);
  const today = Math.floor(Date.now() / 86400000);

  return (
    <div
      ref={(el) => registerRow(rowKey, el)}
      className={`row${ancestor ? " ancestor" : ""}${selected ? " is-selected" : ""}${
        cursor ? " is-cursor" : ""
      }`}
      style={{ paddingLeft: ROW_INDENT + depth * TREE_STEP }}
      onClick={(e) => onClickRef.current(issue.number, e)}
    >
      {depth > 0 ? (
        <span className="tree-line" style={{ left: ROW_INDENT + TREE_LINE_OFFSET + (depth - 1) * TREE_STEP }} />
      ) : null}
      {depth > 0 ? (
        <svg
          className="tree-elbow"
          width="13"
          height="13"
          style={{ left: ROW_INDENT + TREE_LINE_OFFSET + (depth - 1) * TREE_STEP }}
          aria-hidden="true"
        >
          <path d="M0.5 0.5L11.5 7.5" stroke={PALETTE.tree} strokeWidth="1" fill="none" />
        </svg>
      ) : null}
      {canFold ? (
        <button
          className="row-fold"
          style={{ left: FOLD_INDENT + depth * TREE_STEP }}
          title={folded ? "Expand sub-issues" : "Fold sub-issues"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFold(issue.number);
          }}
        >
          {folded ? (
            <IconChevronRight size={11} color={PALETTE.icon} />
          ) : (
            <IconChevronDown size={11} color={PALETTE.icon} />
          )}
        </button>
      ) : null}
      {show("Priority") ? (
        <span className="row-priority">
          <PriorityIcon priority={issue.priority} />
        </span>
      ) : null}
      {show("ID") ? <span className="row-id">{issueKey}</span> : null}
      {show("Status") ? (
        <span className="row-status">
          <StatusIcon status={issue.status} />
        </span>
      ) : null}
      <span className="row-title">{issue.title}</span>
      <span className="row-right">
        {blockedByKeys.length > 0 ? (
          <span className="chip blocked" title={`Blocked by ${blockedByKeys.join(", ")}`}>
            <ChipIcon>
              <IconBlocked size={12} color={PALETTE.danger} />
            </ChipIcon>
          </span>
        ) : null}
        {shownProgress.total > 0 ? (
          <span className="chip progress">
            <ChipIcon>
              <ProgressRing done={shownProgress.done} total={shownProgress.total} />
            </ChipIcon>
            {shownProgress.done}/{shownProgress.total}
          </span>
        ) : null}
        {show("Labels")
          ? labels.map((l) => <LabelChip key={l.name} name={l.name} rgb={l.rgb} />)
          : null}
        {show("Pull requests") && prs.length > 0 ? (
          <span className="chip pr">
            <ChipIcon>
              <IconBranch size={12} color={PALETTE.icon} />
            </ChipIcon>
            {prs.length === 1 ? prs[0].label : `${prs.length} PRs`}
          </span>
        ) : null}
        {show("Project") ? (
          <span className="chip project">
            <ChipIcon>
              <IconCube size={13} color={PALETTE.icon} />
            </ChipIcon>
            {issue.project}
          </span>
        ) : null}
        {show("Assignee") ? (
          assignee ? (
            <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
          ) : (
            <IconPerson size={16} color={PALETTE.dim} />
          )
        ) : null}
        {show("Milestone") && issue.milestone ? (
          <span className="chip">
            <ChipIcon>
              <IconTarget size={12} color={PALETTE.icon} />
            </ChipIcon>
            {issue.milestone}
          </span>
        ) : null}
        {show("Links") && links.length > 0 ? (
          <span className="chip pr">
            <ChipIcon>
              <IconLink size={12} color={PALETTE.icon} />
            </ChipIcon>
            {links.length === 1 ? links[0].label : `${links.length} links`}
          </span>
        ) : null}
        {show("Creator") ? (
          creator ? (
            <Avatar initials={creator.initials} rgb={creator.rgb} size={16} />
          ) : (
            <IconPerson size={16} color={PALETTE.dim} />
          )
        ) : null}
        {show("Time in status") ? (
          <span className="row-meta">{Math.max(0, today - issue.status_since)}d</span>
        ) : null}
        {show("Created") ? <span className="row-meta">{formatShort(issue.created)}</span> : null}
        {show("Updated") ? <span className="row-meta">{formatShort(issue.updated)}</span> : null}
        {show("Due date") && issue.due !== null ? (
          <span className="row-date">{formatShort(issue.due)}</span>
        ) : null}
      </span>
    </div>
  );
}, sameRow);

function formatShort(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function IssueList({
  team,
  view,
  onView,
  onDisplay,
  displayOpen,
  onOpenIssue,
  project,
  cycle,
  viewKey,
  options: optionsProp,
  hideTabs,
  onDisplayChange,
  savedView,
  onNewInColumn,
  onNewInGroup,
  onGear,
  onViewRenamed,
  onViewDeleted,
  onNewIssue,
  onShowAll,
  filterOpen: filterOpenProp,
  onFilterOpen,
}: {
  team: string;
  view: string | null;
  onView: (v: string) => void;
  onDisplay: () => void;
  displayOpen: boolean;
  onOpenIssue: (issue: Issue) => void;
  project?: string;
  /** A cycle tab shows only the issues committed to it. */
  cycle?: string;
  viewKey?: string;
  options?: DisplayOptions;
  hideTabs?: boolean;
  onDisplayChange: (options: DisplayOptions) => void;
  /** A saved view's filters, applied on top of the tab's own scope. */
  savedView?: SavedView;
  /** Opens the composer with a board column's value already set. */
  onNewInColumn?: (group: string, value: string) => void;
  /** Opens the composer with a group strip's value already set. */
  onNewInGroup?: (group: string, value: string) => void;
  /** Opens the view's settings. */
  onGear?: () => void;
  /** Starts a new issue from the empty state. */
  onNewIssue?: () => void;
  /** Leaves a saved view that matches nothing. */
  onShowAll?: () => void;
  /** Keeps the open tab pointing at a view after it is renamed. */
  onViewRenamed?: (name: string) => void;
  /** Closes the tab when its view is deleted. */
  onViewDeleted?: () => void;
  /** The filter panel's open state, so the window can stand shortcuts down. */
  filterOpen?: boolean;
  onFilterOpen?: (open: boolean) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const setUi = useApp((s) => s.setUi);
  const { store } = snap;
  const key = viewKey ?? (cycle ? `cycle:${cycle}` : `issues:${team}:${view ?? "all"}`);
  const options = optionsProp ?? displayFor(snap, key);
  const shown = useMemo(() => visibleIssues(store), [store]);
  // A saved view's own filters are the filter bar's starting point, so they
  // are not applied twice: the filter below is the one that narrows.
  const scoped = cycle
    ? shown.filter((i) => i.cycle === cycle)
    : savedView
      ? shown
      : issuesForView(shown, view, team, store.me);
  // The filter in force: the view's own saved filters until they are edited,
  // and the stored filter after that.
  const savedFilter = savedView ? filterFromView(savedView, store.me) : null;
  const filter: ViewFilter = snap.ui.filters?.[key] ?? savedFilter ?? emptyFilter();
  const filtered = applyFilter(scoped, filter);
  const issues = project ? filtered.filter((i) => i.project === project) : filtered;
  const groups = groupIssues(issues, { all: shown, options, team });
  // Parents fold their run away, and the fold and the scroll survive leaving
  // the list for an issue tab.
  const [folded, setFolded] = useState<number[]>(() => memoryFor(key).folded);
  const [gearOpen, setGearOpen] = useState(false);
  const [localFilterOpen, setLocalFilterOpen] = useState(false);
  const filterOpen = filterOpenProp ?? localFilterOpen;
  const setFilterOpen = (next: boolean) => {
    if (onFilterOpen) onFilterOpen(next);
    else setLocalFilterOpen(next);
  };
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [viewName, setViewName] = useState(savedView?.name ?? "");
  /** The row the keyboard is on, and the rows picked with Ctrl and Shift. */
  const [cursor, setCursor] = useState<string | null>(null);
  const [openBulk, setOpenBulk] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>(() => memoryFor(key).selected);
  const [anchor, setAnchor] = useState<number | null>(() => memoryFor(key).anchor);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  // Rows are memoised by what they draw; the lookup tables and progress counts
  // are built once here rather than once per row.
  const progressMap = useMemo(() => childProgressMap(shown), [shown]);
  const memberByName = useMemo(
    () => new Map(store.members.map((m) => [m.name, m])),
    [store.members],
  );
  const labelByName = useMemo(
    () => new Map(store.labels.map((l) => [l.name, l])),
    [store.labels],
  );
  const teamKeyByName = useMemo(
    () => new Map(store.teams.map((t) => [t.name, t.key])),
    [store.teams],
  );
  const issueByNumber = useMemo(() => new Map(shown.map((i) => [i.number, i])), [shown]);
  const blockedByKeys = useMemo(() => {
    const out = new Map<number, string[]>();
    for (const i of shown) {
      const keys: string[] = [];
      for (const r of i.relations) {
        if (r.kind !== "BlockedBy") continue;
        const other = issueByNumber.get(r.other);
        if (!other || other.deleted || other.status === "Done" || other.status === "Canceled") {
          continue;
        }
        keys.push(`${teamKeyByName.get(other.team) ?? "ISS"}-${other.number}`);
      }
      if (keys.length > 0) out.set(i.number, keys);
    }
    return out;
  }, [shown, issueByNumber, teamKeyByName]);
  const registerRow = useCallback((rowKey: string, el: HTMLDivElement | null) => {
    if (el) rowRefs.current.set(rowKey, el);
    else rowRefs.current.delete(rowKey);
  }, []);
  const onClickRef = useRef<(number: number, e: React.MouseEvent) => void>(() => {});
  useEffect(() => {
    onClickRef.current = (number, e) => {
      const issue = issueByNumber.get(number);
      if (issue) onRowClick(issue, e);
    };
  });

  useEffect(() => {
    const memory = memoryFor(key);
    setFolded(memory.folded);
    setSelected(memory.selected);
    setAnchor(memory.anchor);
    setCursor(null);
    if (listRef.current) listRef.current.scrollTop = memory.scroll;
  }, [key]);

  // The picked set outlives leaving the list for an issue, as the folds do.
  const pick = (next: number[]) => {
    const unique = Array.from(new Set(next));
    memoryFor(key).selected = unique;
    setSelected(unique);
  };
  const pickAnchor = (next: number | null) => {
    memoryFor(key).anchor = next;
    setAnchor(next);
  };

  const toggleFold = useCallback(
    (n: number) =>
      setFolded((current) => {
        const next = current.includes(n) ? current.filter((x) => x !== n) : [...current, n];
        memoryFor(key).folded = next;
        return next;
      }),
    [key],
  );
  const hiddenUnderFold = (rows: { issue: Issue }[], index: number) => {
    let parent = rows[index].issue.parent;
    while (parent !== null) {
      if (folded.includes(parent)) return true;
      const row = rows.find((r) => r.issue.number === parent);
      parent = row ? row.issue.parent : null;
    }
    return false;
  };

  // Every row on screen, in the order the eye reads them: what the cursor
  // steps through and what Shift-click ranges over. Each row has the key the
  // render uses, so one copy of an issue can carry the cursor on its own.
  const flat = useMemo(() => {
    const out: { key: string; issue: Issue }[] = [];
    for (const group of groups) {
      if (options.collapsed.includes(group.key)) continue;
      if (group.subGroups.length > 0) {
        for (const sub of group.subGroups) {
          sub.rows.forEach((row, index) => {
            if (!hiddenUnderFold(sub.rows, index)) {
              out.push({
                key: `${group.key}-${sub.key}-${row.issue.number}-${row.depth}`,
                issue: row.issue,
              });
            }
          });
        }
      } else {
        group.rows.forEach((row, index) => {
          if (!hiddenUnderFold(group.rows, index)) {
            out.push({ key: `${group.key}-${row.issue.number}-${row.depth}`, issue: row.issue });
          }
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, options.collapsed, folded]);

  useEffect(() => {
    if (cursor === null) return;
    rowRefs.current.get(cursor)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  // One bulk menu at a time; Escape and a click outside close it.
  useEffect(() => {
    if (!openBulk) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-bulk-menu]")) return;
      setOpenBulk(null);
    };
      const onKey = (e: KeyboardEvent) => {
      if (arrowMenuKeys(e, document.querySelector(".bulk-menu"))) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setOpenBulk(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [openBulk]);

  // Arrow keys and J/K walk the list; Enter opens the row under the cursor.
  useEffect(() => {
    if (options.layout === "board") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target)) return;
      // A dialog or menu owns the keyboard while it is up.
      if (openBulk || isOverlayOpen()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = (delta: number) => {
        if (flat.length === 0) return;
        e.preventDefault();
        // Moving the cursor takes the keyboard back from whatever was
        // clicked, so Enter opens the row instead of pressing that control.
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body) active.blur();
        const at = cursor === null ? -1 : flat.findIndex((r) => r.key === cursor);
        const next =
          at < 0
            ? delta > 0
              ? 0
              : flat.length - 1
            : Math.max(0, Math.min(flat.length - 1, at + delta));
        setCursor(flat[next].key);
      };
      if (e.key === "ArrowDown" || e.key === "j") return step(1);
      if (e.key === "ArrowUp" || e.key === "k") return step(-1);
      if (e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        // Enter on a button is that button's, not the list's.
        if (target?.closest("button, a, input, textarea, select")) return;
        const row = cursor === null ? null : flat.find((r) => r.key === cursor);
        if (row) {
          e.preventDefault();
          onOpenIssue(row.issue);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flat, cursor, onOpenIssue, options.layout, openBulk]);

  const setFilter = (next: ViewFilter) => {
    setUi({ filters: { ...(snap.ui.filters ?? {}), [key]: next } });
  };
  const clearFilter = () => {
    // A saved view falls back to its own filters when the stored one is gone,
    // so clearing there means an explicitly empty filter instead.
    if (savedView) {
      setFilter(emptyFilter());
      return;
    }
    const filters = { ...(snap.ui.filters ?? {}) };
    delete filters[key];
    setUi({ filters });
  };
  const filterAsView = (name: string) => ({
    name,
    filter_label: filter.label,
    filter_status: filter.statuses,
    project: filter.project,
    mine: false,
    // "Unassigned" is a real choice the view keeps, like any assignee name.
    filter_assignee: filter.assignee,
    filter_text: filter.text.trim(),
  });
  const saveAsView = () => {
    const name = saveName.trim();
    if (!name) return;
    // A name already in use is refused by the core; keep the form open.
    if (store.views.some((v) => v.name === name)) return;
    void run({ type: "CreateView", name, view: filterAsView(name) });
    setSaveOpen(false);
    setSaveName("");
  };
  const saveViewChanges = () => {
    if (!savedView) return;
    void run({
      type: "UpdateView",
      name: savedView.name,
      view: { ...savedView, ...filterAsView(savedView.name) },
    }).then(clearFilter);
  };

  const onRowClick = (issue: Issue, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      pick(
        selected.includes(issue.number)
          ? selected.filter((n) => n !== issue.number)
          : [...selected, issue.number],
      );
      pickAnchor(issue.number);
      return;
    }
    if (e.shiftKey) {
      e.preventDefault();
      if (anchor === null) {
        pick([issue.number]);
        pickAnchor(issue.number);
        return;
      }
      const from = flat.findIndex((r) => r.issue.number === anchor);
      const to = flat.findIndex((r) => r.issue.number === issue.number);
      if (from >= 0 && to >= 0) {
        const [lo, hi] = from < to ? [from, to] : [to, from];
        pick(flat.slice(lo, hi + 1).map((r) => r.issue.number));
      }
      return;
    }
    // A plain click opens the issue and leaves the picked set alone.
    pickAnchor(issue.number);
    onOpenIssue(issue);
  };

  // A bulk change is one command, so it is applied and saved once.
  const applyBulk = (patch: Partial<Issue>, labelsAdd: string[] = []) => {
    void run({ type: "UpdateIssues", numbers: selected, patch, labels_add: labelsAdd }).then(() =>
      pick([]),
    );
  };
  const bulkMenus: {
    label: string;
    options: { label: string; value: string }[];
    apply: (value: string) => void;
  }[] = [
    {
      label: "Status",
      options: STATUS_ORDER.map((s) => ({ label: STATUS_LABEL[s], value: s })),
      apply: (v) => applyBulk({ status: v as Status }),
    },
    {
      label: "Priority",
      options: PRIORITY_ORDER.map((p) => ({ label: PRIORITY_LABEL[p], value: p })),
      apply: (v) => applyBulk({ priority: v as Priority }),
    },
    {
      label: "Assignee",
      options: [
        ...store.members.map((m) => ({ label: m.name, value: m.name })),
        { label: "No assignee", value: "" },
      ],
      apply: (v) => applyBulk({ assignee: v || null }),
    },
    {
      label: "Project",
      options: store.projects
        .filter((p) => !p.archived)
        .map((p) => ({ label: p.name, value: p.name })),
      apply: (v) => applyBulk({ project: v }),
    },
    {
      label: "Label",
      options: store.labels.map((l) => ({ label: `Add ${l.name}`, value: l.name })),
      apply: (v) => applyBulk({}, [v]),
    },
    {
      label: "Cycle",
      options: [
        ...store.cycles.map((c) => ({ label: c.name, value: c.name })),
        { label: "No cycle", value: "" },
      ],
      apply: (v) => applyBulk({ cycle: v || null }),
    },
  ];

  return (
    <>
      {hideTabs ? null : (
        <div className="viewtabs-wrap">
          <ViewTabs
            view={view}
            onView={onView}
            onDisplay={onDisplay}
            displayOpen={displayOpen}
            workspace={!team}
            savedName={savedView?.name}
            onFilter={() => setFilterOpen(!filterOpen)}
            filterOpen={filterOpen}
            filtered={filterActive(filter)}
            onGear={() => {
              setViewName(savedView?.name ?? "");
              setGearOpen((v) => !v);
              onGear?.();
            }}
          />
          {filterActive(filter) || (savedView && savedFilter && !sameFilter(filter, savedFilter)) ? (
            <div className="filter-chips">
              {filter.statuses.map((st) => (
                <span className="fchip" key={`st-${st}`}>
                  {STATUS_LABEL[st]}
                  <button
                    className="fchip-clear"
                    title={`Remove ${STATUS_LABEL[st]}`}
                    onClick={() =>
                      setFilter({ ...filter, statuses: filter.statuses.filter((x) => x !== st) })
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
              {filter.assignee ? (
                <span className="fchip">
                  {filter.assignee}
                  <button
                    className="fchip-clear"
                    title={`Remove ${filter.assignee}`}
                    onClick={() => setFilter({ ...filter, assignee: null })}
                  >
                    ×
                  </button>
                </span>
              ) : null}
              {filter.label ? (
                <span className="fchip">
                  {filter.label}
                  <button
                    className="fchip-clear"
                    title={`Remove ${filter.label}`}
                    onClick={() => setFilter({ ...filter, label: null })}
                  >
                    ×
                  </button>
                </span>
              ) : null}
              {filter.project ? (
                <span className="fchip">
                  {filter.project}
                  <button
                    className="fchip-clear"
                    title={`Remove ${filter.project}`}
                    onClick={() => setFilter({ ...filter, project: null })}
                  >
                    ×
                  </button>
                </span>
              ) : null}
              {filter.text.trim() ? (
                <span className="fchip">
                  “{filter.text.trim()}”
                  <button
                    className="fchip-clear"
                    title="Remove the text filter"
                    onClick={() => setFilter({ ...filter, text: "" })}
                  >
                    ×
                  </button>
                </span>
              ) : null}
              <div className="filter-actions">
                {savedView && savedFilter && !sameFilter(filter, savedFilter) ? (
                  <button className="filter-action" onClick={saveViewChanges}>
                    Save changes
                  </button>
                ) : null}
                {!savedView ? (
                  saveOpen ? (
                    <span className="filter-save">
                      <input
                        aria-label="View name"
                        autoFocus
                        placeholder="View name"
                        value={saveName}
                        onChange={(e) => setSaveName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveAsView();
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setSaveOpen(false);
                          }
                        }}
                      />
                      <button disabled={!saveName.trim()} onClick={saveAsView}>
                        Save
                      </button>
                    </span>
                  ) : (
                    <button className="filter-action" onClick={() => setSaveOpen(true)}>
                      Save as view
                    </button>
                  )
                ) : null}
                <button className="filter-action" onClick={clearFilter}>
                  Clear all
                </button>
              </div>
            </div>
          ) : null}
          {gearOpen ? (
            <div className="view-settings">
              <button
                className="view-settings-item"
                onClick={() => {
                  setGearOpen(false);
                  onDisplay();
                }}
              >
                Display options
              </button>
              {savedView ? (
                <>
                  <input
                    className="view-settings-name"
                    value={viewName}
                    placeholder="View name"
                    onChange={(e) => setViewName(e.target.value)}
                  />
                  <button
                    className="view-settings-item"
                    disabled={!viewName.trim() || viewName.trim() === savedView.name}
                    onClick={() => {
                      const next = viewName.trim();
                      void run({
                        type: "RenameView",
                        name: savedView.name,
                        new_name: next,
                      }).then(() => onViewRenamed?.(next));
                      setGearOpen(false);
                    }}
                  >
                    Rename view
                  </button>
                  <button
                    className="view-settings-item is-danger"
                    onClick={() => {
                      void run({ type: "DeleteView", name: savedView.name }).then(() =>
                        onViewDeleted?.(),
                      );
                      setGearOpen(false);
                    }}
                  >
                    Delete view
                  </button>
                </>
              ) : (
                <span className="view-settings-note">
                  Save this view from the Views screen to rename or delete it.
                </span>
              )}
            </div>
          ) : null}
          <DisplayOptionsPopover
            open={displayOpen}
            viewKey={key}
            onClose={onDisplay}
            onChange={onDisplayChange}
          />
          <FilterPopover
            open={filterOpen}
            filter={filter}
            onChange={setFilter}
            onClose={() => setFilterOpen(false)}
          />
        </div>
      )}
      {issues.length === 0 ? (
        <div className="list-empty">
          <p className="list-empty-title">
            {filterActive(filter)
              ? "No issues match these filters"
              : savedView
                ? `No issues match ${savedView.name}`
                : view !== null && view !== "all"
                  ? "No issues match this view"
                  : cycle
                    ? "No issues in this cycle yet"
                    : project
                      ? "No issues in this project yet"
                      : "No issues yet"}
          </p>
          <p className="list-empty-body">
            {filterActive(filter)
              ? "Clear a filter to see more."
              : savedView || (view !== null && view !== "all")
                ? "The filters leave nothing to show."
                : "Nothing here is waiting on you. Start one and it will appear in this list."}
          </p>
          <div className="list-empty-actions">
            {onNewIssue ? (
              <button className="btn-primary" onClick={onNewIssue}>
                New issue
              </button>
            ) : null}
            {filterActive(filter) ? (
              <button className="btn-ghost" onClick={clearFilter}>
                Clear filter
              </button>
            ) : null}
            {(savedView || (view !== null && view !== "all")) && onShowAll ? (
              <button className="btn-ghost" onClick={onShowAll}>
                Show all issues
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {selected.length > 1 && options.layout !== "board" ? (
        <div className="bulk-bar">
          <span className="bulk-count">{selected.length} selected</span>
          {bulkMenus.map((menu) => (
            <BulkMenu
              key={menu.label}
              label={menu.label}
              options={menu.options}
              open={openBulk === menu.label}
              onToggle={() => setOpenBulk((v) => (v === menu.label ? null : menu.label))}
              onPick={(value) => {
                setOpenBulk(null);
                menu.apply(value);
              }}
            />
          ))}
          <button className="bulk-clear" title="Clear selection" onClick={() => pick([])}>
            <IconClose size={13} color={PALETTE.icon} />
          </button>
        </div>
      ) : null}
      {options.layout === "board" ? (
        issues.length === 0 ? null : (
        <Board
          issues={issues}
          team={team}
          options={options}
          onOpenIssue={onOpenIssue}
          onNewInColumn={onNewInColumn}
          onChange={onDisplayChange}
        />
        )
      ) : (
        <div
          className="list"
          ref={listRef}
          onScroll={() => {
            if (listRef.current) memoryFor(key).scroll = listRef.current.scrollTop;
          }}
        >
          {groups.map((group) => {
            const collapsed = options.collapsed.includes(group.key);
            return (
              <section key={group.key} className="group">
                {group.label ? (
                  <div
                    className="group-head"
                    onClick={() =>
                      onDisplayChange({
                        ...options,
                        collapsed: collapsed
                          ? options.collapsed.filter((k) => k !== group.key)
                          : [...options.collapsed, group.key],
                      })
                    }
                  >
                    {collapsed ? (
                      <IconChevronRight size={13} color={PALETTE.icon} />
                    ) : (
                      <IconChevronDown size={13} color={PALETTE.icon} />
                    )}
                    <GroupIcon kind={group.kind} groupKey={group.key} status={group.status} />
                    <span className="group-name">{group.label}</span>
                    <span className="group-count">{group.count}</span>
                    <button
                      className="group-add"
                      title={`New issue in ${group.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onNewInGroup?.(options.group, group.key);
                      }}
                    >
                      <IconPlus size={14} color={PALETTE.icon} />
                    </button>
                  </div>
                ) : null}
                {collapsed ? null : group.subGroups.length > 0 ? (
                  group.subGroups.map((sub) => (
                    <div className="sub-group" key={`${group.key}-${sub.key}`}>
                      <div className="group-head is-sub">
                        <GroupIcon kind={sub.kind} groupKey={sub.key} status={sub.status} />
                        <span className="group-name">{sub.label}</span>
                        <span className="group-count">{sub.count}</span>
                      </div>
                      {sub.rows.map((row, index) =>
                        hiddenUnderFold(sub.rows, index) ? null : (
                          <Row
                            key={`${group.key}-${sub.key}-${row.issue.number}-${row.depth}`}
                            rowKey={`${group.key}-${sub.key}-${row.issue.number}-${row.depth}`}
                            issue={row.issue}
                            depth={row.depth}
                            ancestor={row.ancestor}
                            selected={selected.includes(row.issue.number)}
                            cursor={cursor === `${group.key}-${sub.key}-${row.issue.number}-${row.depth}`}
                            registerRow={registerRow}
                            onClickRef={onClickRef}
                            properties={options.properties}
                            showSubIssues={options.showSubIssues}
                            canFold={sub.rows.some((r) => r.issue.parent === row.issue.number)}
                            folded={folded.includes(row.issue.number)}
                            onToggleFold={toggleFold}
                            progress={progressMap.get(row.issue.number) ?? EMPTY_PROGRESS}
                            issueKey={`${teamKeyByName.get(row.issue.team) ?? "ISS"}-${row.issue.number}`}
                            labels={row.issue.labels
                              .map((n) => labelByName.get(n))
                              .filter((l): l is NonNullable<typeof l> => Boolean(l))}
                            assignee={memberByName.get(row.issue.assignee ?? "")}
                            creator={memberByName.get(row.issue.creator)}
                            blockedByKeys={blockedByKeys.get(row.issue.number) ?? EMPTY_KEYS}
                          />
                        ),
                      )}
                    </div>
                  ))
                ) : (
                  group.rows.map((row, index) =>
                    hiddenUnderFold(group.rows, index) ? null : (
                      <Row
                        key={`${group.key}-${row.issue.number}-${row.depth}`}
                        rowKey={`${group.key}-${row.issue.number}-${row.depth}`}
                        issue={row.issue}
                        depth={row.depth}
                        ancestor={row.ancestor}
                        selected={selected.includes(row.issue.number)}
                        cursor={cursor === `${group.key}-${row.issue.number}-${row.depth}`}
                        registerRow={registerRow}
                        onClickRef={onClickRef}
                        properties={options.properties}
                        showSubIssues={options.showSubIssues}
                        canFold={group.rows.some((r) => r.issue.parent === row.issue.number)}
                        folded={folded.includes(row.issue.number)}
                        onToggleFold={toggleFold}
                        progress={progressMap.get(row.issue.number) ?? EMPTY_PROGRESS}
                        issueKey={`${teamKeyByName.get(row.issue.team) ?? "ISS"}-${row.issue.number}`}
                        labels={row.issue.labels
                          .map((n) => labelByName.get(n))
                          .filter((l): l is NonNullable<typeof l> => Boolean(l))}
                        assignee={memberByName.get(row.issue.assignee ?? "")}
                        creator={memberByName.get(row.issue.creator)}
                        blockedByKeys={blockedByKeys.get(row.issue.number) ?? EMPTY_KEYS}
                      />
                    ),
                  )
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
