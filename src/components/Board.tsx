import { useMemo, useRef, useState } from "react";
import { PALETTE } from "../palette";
import { openIssueMenu } from "./IssueContextMenu";
import { useApp } from "../store";
import {
  STATUS_TYPE_REP,
  bucketOf,
  groupIssues,
  orderedStates,
  statusGroupOf,
} from "../selectors";
import "../styles/board.css";
import type { DisplayOptions, Issue, Priority, Status } from "../backend/types";
import {
  Avatar,
  IconCube,
  IconMore,
  IconPerson,
  IconPlus,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
} from "./Icons";
import { GroupIcon } from "./GroupIcon";
import { childProgress } from "../selectors";
import { rememberListOrder } from "../navigation";

function BoardCard({
  issue,
  teamKey,
  options,
  columnKey,
  dragging,
  onOpen,
  onOpenParent,
  onDragStart,
  onDragEnd,
}: {
  issue: Issue;
  teamKey: string;
  options: DisplayOptions;
  columnKey: string;
  dragging: boolean;
  onOpen: (issue: Issue) => void;
  onOpenParent: (issue: Issue) => void;
  onDragStart: (issue: Issue, from: string) => void;
  onDragEnd: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const labels = issue.labels
    .map((n) => store.labels.find((l) => l.name === n))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  const assignee = store.members.find((m) => m.name === issue.assignee);
  const progress = useMemo(() => childProgress(issue, store.issues), [issue, store.issues]);
  const parent = issue.parent !== null ? store.issues.find((i) => i.number === issue.parent) : null;
  const parentKey = parent
    ? `${store.teams.find((t) => t.name === parent.team)?.key ?? teamKey}-${parent.number}`
    : "";
  const show = (name: string) => options.properties.includes(name);

  return (
    <article
      className={`card${dragging ? " is-dragging" : ""}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(issue.number));
        e.dataTransfer.effectAllowed = "move";
        onDragStart(issue, columnKey);
      }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(issue)}
      onContextMenu={openIssueMenu(issue.number)}
    >
      <div className="card-top">
        {parent ? (
          <span
            className="card-parent"
            role="button"
            title={`Open ${parentKey}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenParent(parent);
            }}
          >
            {teamKey}-{issue.number} › {parent.title}
          </span>
        ) : (
          <span className="card-id">
            {teamKey}-{issue.number}
          </span>
        )}
        {show("Assignee") ? (
          assignee ? (
            <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
          ) : (
            <IconPerson size={16} color={PALETTE.dim} />
          )
        ) : null}
      </div>
      <div className="card-title">
        {show("Status") ? <StatusIcon status={issue.status} size={14} /> : null}
        <span>{issue.title}</span>
      </div>
      <div className="card-chips">
        {show("Priority") ? <PriorityIcon priority={issue.priority} size={14} /> : null}
        {show("Project") && issue.project ? (
          <span className="chip project">
            <IconCube size={13} color={PALETTE.icon} />
            {issue.project}
          </span>
        ) : null}
        {show("Labels")
          ? labels.map((l) => (
              <span className="chip" key={l.name}>
                <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                {l.name}
              </span>
            ))
          : null}
        {progress.total > 0 ? (
          <span className="chip progress">
            <ProgressRing done={progress.done} total={progress.total} size={13} />
            {progress.done}/{progress.total}
          </span>
        ) : null}
      </div>
      <div className="card-foot">Created {formatDay(issue.created)}</div>
    </article>
  );
}

function formatDay(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function Board({
  issues,
  team,
  options,
  onOpenIssue,
  onNewInColumn,
  onChange,
}: {
  issues: Issue[];
  team: string;
  options: DisplayOptions;
  onOpenIssue: (issue: Issue) => void;
  /** Opens the composer with the column's own value already set. */
  onNewInColumn?: (group: string, value: string) => void;
  /** Lets the column menu change the view's display options. */
  onChange?: (options: DisplayOptions) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const run = useApp((s) => s.run);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  /** The card being dragged, and the column it came from. */
  const drag = useRef<{ number: number; from: string } | null>(null);
  const dragAt = useRef(0);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);

  /** What dropping a card into a column changes, given the board's grouping. */
  const dropPatch = (
    issue: Issue,
    group: { key: string; status: string | null },
    from: string | undefined,
  ): Partial<Issue> | null => {
    switch (options.group) {
      case "Status":
        return group.status && group.status !== issue.status ? { status: group.status } : null;
      case "Status type": {
        // Dropping a card back into its own type changes nothing.
        if (statusGroupOf(store, issue.status) === group.key) return null;
        const next = STATUS_TYPE_REP[group.key];
        return next ? { status: next } : null;
      }
      case "Priority":
        return group.key !== issue.priority ? { priority: group.key as Priority } : null;
      case "Assignee": {
        const next = group.key === "Unassigned" ? null : group.key;
        return next !== issue.assignee ? { assignee: next } : null;
      }
      case "Project":
        return group.key !== issue.project ? { project: group.key } : null;
      case "Label": {
        // Dropping on a label the issue already carries changes nothing.
        if (group.key !== "No label" && issue.labels.includes(group.key)) return null;
        if (group.key === "No label") {
          if (!from || !issue.labels.includes(from)) return null;
          return { labels: issue.labels.filter((l) => l !== from) };
        }
        return { labels: [...issue.labels.filter((l) => l !== from), group.key] };
      }
      default:
        return null;
    }
  };

  const over = (group: { key: string }) => (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropKey(group.key);
  };
  const leave = (e: React.DragEvent) => {
    const next = e.relatedTarget as Node | null;
    if (next && (e.currentTarget as Node).contains(next)) return;
    setDropKey(null);
  };
  const drop = (group: { key: string; status: string | null }) => (e: React.DragEvent) => {
    e.preventDefault();
    setDropKey(null);
    const number = Number(e.dataTransfer.getData("text/plain"));
    const issue = store.issues.find((i) => i.number === number);
    const from = drag.current?.from;
    drag.current = null;
    if (!issue) return;
    const patch = dropPatch(issue, group, from);
    if (patch) void run({ type: "UpdateIssue", number: issue.number, patch });
  };
  // A click just after a drag is the drag's, not the card's. The window is
  // timed, so a lost dragend cannot swallow a later click.
  const openUnlessDragged = (issue: Issue) => {
    if (Date.now() - dragAt.current < 400) return;
    openFromBoard(issue);
  };
  const startDrag = (issue: Issue, from: string) => {
    dragAt.current = Date.now();
    drag.current = { number: issue.number, from };
    setDraggingId(issue.number);
  };
  const endDrag = () => {
    drag.current = null;
    setDraggingId(null);
  };
  /** A hidden column in the panel comes back: hand-hidden, empty, or both. */
  const reveal = (key: string) => {
    const hidden = (options.hidden ?? []).filter((k) => k !== key);
    const emptyStatus = byStatus && !shown.has(key as Status);
    const showEmpty = options.showEmptyColumns || (emptyStatus && !options.showEmptyColumns);
    onChange?.({ ...options, hidden, showEmptyColumns: showEmpty });
  };
  const teamKeyOf = (issue: Issue) =>
    store.teams.find((t) => t.name === issue.team)?.key ?? "ISS";
  const grouped = groupIssues(issues, {
    all: store.issues,
    options,
    team,
    states: store.workflow_states,
  });
  const byStatus = options.group === "Status" || options.group === "No grouping";
  const states = orderedStates(store);
  const boardRank = (name: string | null) => {
    const at = states.findIndex((s) => s.name === name);
    return at >= 0 ? at : 99;
  };
  const groups = byStatus
    ? [...grouped].sort((a, b) => boardRank(a.status) - boardRank(b.status))
    : grouped;

  // With empty columns on, every status gets a column even when it has none.
  const withEmpty = useMemo(() => {
    if (!options.showEmptyColumns || !byStatus) return groups;
    const present = new Set(groups.map((g) => g.status));
    const empty = states
      .filter((s) => !present.has(s.name))
      .map((s) => ({
        key: s.name,
        label: s.name,
        status: s.name,
        kind: "status" as const,
        rows: [],
        issues: [] as Issue[],
        count: 0,
        subGroups: [],
      }));
    return [...groups, ...empty].sort((a, b) => boardRank(a.status) - boardRank(b.status));
  }, [groups, options.showEmptyColumns, byStatus, states]);

  // Columns the person hid from the header menu stay out of the board.
  const columns = withEmpty.filter((g) => !(options.hidden ?? []).includes(g.key));
  const shown = new Set(columns.map((g) => g.status));
  // What the hidden-columns panel lists: the statuses that have no column when
  // the board groups by status, plus whatever the person hid by hand.
  const hiddenPanel: { key: string; label: string; status: string | null }[] = byStatus
    ? states
        .filter(
          (s) =>
            (!shown.has(s.name) && !options.showEmptyColumns) ||
            (options.hidden ?? []).includes(s.name),
        )
        .map((s) => ({ key: s.name, label: s.name, status: s.name }))
    : (options.hidden ?? []).map((k) => ({ key: k, label: k, status: null }));

  // A swimlane splits every column's cards by one more property.
  const lanes = useMemo(() => {
    if (options.subGroup === "No grouping") return null;
    const map = new Map<string, { label: string; status: string | null; issues: Issue[] }>();
    for (const issue of issues) {
      for (const b of bucketOf(issue, options.subGroup, store.workflow_states)) {
        const lane = map.get(b.key) ?? { label: b.label, status: b.status, issues: [] };
        lane.issues.push(issue);
        map.set(b.key, lane);
      }
    }
    return [...map.entries()].map(([key, lane]) => ({ key, ...lane }));
  }, [issues, options.subGroup, store.workflow_states]);

  // The cards in the order the board shows them: swimlane by swimlane, then
  // column by column left to right, each column top to bottom. Hidden columns
  // are left out. Opening a card remembers this order, so the issue's previous
  // and next buttons walk the board rather than the list layout.
  const cardsOf = (group: (typeof columns)[number], laneIssues?: Issue[]) =>
    laneIssues
      ? laneIssues.filter((i) => group.issues.some((g) => g.number === i.number))
      : group.issues;
  // Worked out on open rather than on every render: only a click needs it.
  const boardOrder = () =>
    (lanes ?? [{ issues: undefined as Issue[] | undefined }]).flatMap((lane) =>
      columns.flatMap((group) => cardsOf(group, lane.issues).map((i) => i.number)),
    );
  const openFromBoard = (issue: Issue) => {
    rememberListOrder(issue.number, boardOrder());
    onOpenIssue(issue);
  };

  const head = (group: {
    key: string;
    status: string | null;
    label: string;
    count: number;
    kind: string;
  }) => (
    <header className="column-head">
      <GroupIcon kind={group.kind} groupKey={group.key} status={group.status} />
      <span className="column-name">{group.label}</span>
      <span className="column-count">{group.count}</span>
      <span className="column-menu-wrap">
        <button
          className="column-icon"
          title={`${group.label} actions`}
          onClick={() => setMenuFor(menuFor === group.key ? null : group.key)}
        >
          <IconMore size={14} color={PALETTE.icon} />
        </button>
        {menuFor === group.key ? (
          <div className="column-menu">
            <button
              className="column-menu-item"
              onClick={() => {
                setMenuFor(null);
                onChange?.({ ...options, hidden: [...(options.hidden ?? []), group.key] });
              }}
            >
              Hide column
            </button>
          </div>
        ) : null}
      </span>
      <button
        className="column-icon"
        title={`New issue in ${group.label}`}
        onClick={() => onNewInColumn?.(options.group, group.key)}
      >
        <IconPlus size={14} color={PALETTE.icon} />
      </button>
    </header>
  );

  const hiddenPanelJsx =
    hiddenPanel.length > 0 ? (
      <aside className="hidden-columns">
        <div className="hidden-head">
          <span>Hidden columns</span>
        </div>
        {hiddenPanel.map((h) => (
          <button
            className="hidden-row"
            key={h.key}
            title={`Show ${h.label}`}
            onClick={() => reveal(h.key)}
          >
            {h.status ? <StatusIcon status={h.status} /> : null}
            <span>{h.label}</span>
          </button>
        ))}
      </aside>
    ) : null;

  if (lanes) {
    return (
      <div className="board is-lanes">
        <div className="lane-columns is-heads">
          {columns.map((group) => (
            <div className="lane-cell" key={group.key}>
              {head(group)}
            </div>
          ))}
        </div>
        {lanes.map((lane) => (
          <section className="lane" key={lane.key}>
            <div className="lane-head">
              {lane.status ? <StatusIcon status={lane.status} size={14} /> : null}
              <span className="column-name">{lane.label}</span>
              <span className="column-count">{lane.issues.length}</span>
            </div>
            <div className="lane-columns">
              {columns.map((group) => (
                <div
                  className={`lane-cell${dropKey === group.key ? " is-drop" : ""}`}
                  key={`${lane.key}-${group.key}`}
                  onDragOver={over(group)}
                  onDragLeave={leave}
                  onDrop={drop(group)}
                >
                  {cardsOf(group, lane.issues).map((issue) => (
                    <BoardCard
                      key={issue.number}
                      issue={issue}
                      teamKey={teamKeyOf(issue)}
                      options={options}
                      columnKey={group.key}
                      dragging={draggingId === issue.number}
                      onOpen={openUnlessDragged}
                      onOpenParent={openFromBoard}
                      onDragStart={startDrag}
                      onDragEnd={endDrag}
                    />
                  ))}
                </div>
              ))}
            </div>
          </section>
        ))}
        {hiddenPanelJsx}
      </div>
    );
  }

  return (
    <div className="board">
      {columns.map((group) => (
        <section
          className={`column${dropKey === group.key ? " is-drop" : ""}`}
          key={group.key}
          onDragOver={over(group)}
          onDragLeave={leave}
          onDrop={drop(group)}
        >
          {head(group)}
          {group.issues.map((issue) => (
            <BoardCard
              key={issue.number}
              issue={issue}
              teamKey={teamKeyOf(issue)}
              options={options}
              columnKey={group.key}
              dragging={draggingId === issue.number}
              onOpen={openUnlessDragged}
              onOpenParent={openFromBoard}
              onDragStart={startDrag}
              onDragEnd={endDrag}
            />
          ))}
          <button
            className="column-add"
            title={`New issue in ${group.label}`}
            onClick={() => onNewInColumn?.(options.group, group.key)}
          >
            <IconPlus size={14} color={PALETTE.icon} />
          </button>
        </section>
      ))}

      {hiddenPanelJsx}
    </div>
  );
}
