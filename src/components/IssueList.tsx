import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { arrowMenuKeys } from "../menus";
import { PALETTE } from "../palette";
import { displayFor, useApp } from "../store";
import {
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  applyFilter,
  childProgressMap,
  emptyFilter,
  filterActive,
  filterFromView,
  groupIssues,
  issuesForView,
  orderedStates,
  sameFilter,
  statusName,
  listedIssues,
  groupDropPatch,
  reordered,
} from "../selectors";
import { Board } from "./Board";
import { GroupIcon } from "./GroupIcon";
import { DisplayOptionsPopover } from "./DisplayOptions";
import { Row } from "./Row";
import { FilterPopover } from "./FilterPopover";
import { isOverlayOpen, isTyping } from "../keyboard";
import { rememberListOrder } from "../navigation";
import type {
  DisplayOptions,
  Issue,
  Priority,
  SavedView,
  ViewFilter,
} from "../backend/types";
import {
  IconChevronDown,
  IconChevronRight,
  IconDisplay,
  IconFilter,
  IconPlus,
  IconSliders,
  IconClose,
} from "./Icons";

const EMPTY_PROGRESS = { done: 0, total: 0 };
const EMPTY_KEYS: string[] = [];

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
  const shown = useMemo(() => listedIssues(store), [store]);
  // A saved view's own filters are the filter bar's starting point, so they
  // are not applied twice: the filter below is the one that narrows.
  const scoped = cycle
    ? shown.filter((i) => i.cycle === cycle)
    : savedView
      ? shown
      : issuesForView(shown, view, team, store.me, store.workflow_states);
  // The filter in force: the view's own saved filters until they are edited,
  // and the stored filter after that.
  const savedFilter = savedView ? filterFromView(savedView, store.me) : null;
  const filter: ViewFilter = snap.ui.filters?.[key] ?? savedFilter ?? emptyFilter();
  const filtered = applyFilter(scoped, filter);
  const issues = project ? filtered.filter((i) => i.project === project) : filtered;
  const groups = groupIssues(issues, { all: shown, options, team, states: store.workflow_states });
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

  // Opening a row remembers this list's order, so the issue's previous and
  // next buttons walk the same rows.
  const openFromList = useCallback(
    (issue: Issue) => {
      rememberListOrder(
        issue.number,
        flat.map((r) => r.issue.number),
      );
      onOpenIssue(issue);
    },
    [flat, onOpenIssue],
  );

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
          openFromList(row.issue);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flat, cursor, openFromList, options.layout, openBulk]);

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
    filter_priority: filter.priority ?? null,
    filter_creator: filter.creator ?? null,
    filter_due: filter.due ?? null,
    filter_created: filter.created ?? null,
    filter_updated: filter.updated ?? null,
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
    openFromList(issue);
  };

  /** The row being dragged and the group it left. */
  const dragged = useRef<{ number: number; from: string | undefined } | null>(null);
  const rowOf = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>("[data-number]");
  const groupOf = (target: EventTarget) =>
    groups.find((g) => g.key === (target as HTMLElement).closest<HTMLElement>("[data-group]")?.dataset.group);
  const onDragStart = (e: React.DragEvent) => {
    const row = rowOf(e.target);
    if (!row) return;
    const number = Number(row.dataset.number);
    dragged.current = { number, from: groupOf(e.target)?.key };
    e.dataTransfer.setData("text/plain", String(number));
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!dragged.current || !groupOf(e.target)) return;
    e.preventDefault();
  };
  const onDrop = (e: React.DragEvent) => {
    const moved = dragged.current;
    dragged.current = null;
    const group = groupOf(e.target);
    const issue = moved && store.issues.find((i) => i.number === moved.number);
    if (!moved || !group || !issue) return;
    e.preventDefault();
    const patch = groupDropPatch(store.workflow_states, options.group, issue, group, moved.from);
    if (patch) void run({ type: "UpdateIssue", number: issue.number, patch });
    if (options.order !== "Manual") return;
    const row = rowOf(e.target);
    const before = row ? Number(row.dataset.number) : null;
    if (before === issue.number) return;
    const inGroup = (group.subGroups.length ? group.subGroups.flatMap((s) => s.rows) : group.rows).map(
      (r) => r.issue.number,
    );
    void run({ type: "ReorderIssues", numbers: reordered(inGroup, issue.number, before) });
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
      options: orderedStates(store).map(({ name }) => ({ label: name, value: name })),
      apply: (v) => applyBulk({ status: v }),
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
                  {statusName(st)}
                  <button
                    className="fchip-clear"
                    title={`Remove ${statusName(st)}`}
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
              {(["priority", "creator", "due", "created", "updated"] as const).map((field) => {
                const value = filter[field];
                if (!value) return null;
                const shownValue = field === "priority" ? PRIORITY_LABEL[value as Priority] : value;
                const name = field === "created" || field === "updated" ? `${field}: ${shownValue}` : shownValue;
                return (
                  <span className="fchip" key={field}>
                    {name}
                    <button
                      className="fchip-clear"
                      title={`Remove ${name}`}
                      onClick={() => setFilter({ ...filter, [field]: null })}
                    >
                      ×
                    </button>
                  </span>
                );
              })}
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
          // The board remembers its own card order for previous and next.
          onOpenIssue={onOpenIssue}
          onNewInColumn={onNewInColumn}
          onChange={onDisplayChange}
        />
        )
      ) : (
        <div
          className="list"
          ref={listRef}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onScroll={() => {
            if (listRef.current) memoryFor(key).scroll = listRef.current.scrollTop;
          }}
        >
          {groups.map((group) => {
            const collapsed = options.collapsed.includes(group.key);
            return (
              <section key={group.key} className="group" data-group={group.key}>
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
