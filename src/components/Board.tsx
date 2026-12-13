import { useMemo, useState } from "react";
import { useApp } from "../store";
import { BOARD_STATUS_ORDER, STATUS_LABEL, STATUS_ORDER, bucketOf, groupIssues } from "../selectors";
import "../styles/board.css";
import type { DisplayOptions, Issue, Status } from "../backend/types";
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

function BoardCard({
  issue,
  teamKey,
  options,
  onOpen,
}: {
  issue: Issue;
  teamKey: string;
  options: DisplayOptions;
  onOpen: (issue: Issue) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const labels = issue.labels
    .map((n) => store.labels.find((l) => l.name === n))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  const assignee = store.members.find((m) => m.name === issue.assignee);
  const progress = useMemo(() => childProgress(issue, store.issues), [issue, store.issues]);
  const parent = issue.parent !== null ? store.issues.find((i) => i.number === issue.parent) : null;
  const show = (name: string) => options.properties.includes(name);

  return (
    <article className="card" onClick={() => onOpen(issue)}>
      <div className="card-top">
        <span className={parent ? "card-parent" : "card-id"}>
          {teamKey}-{issue.number}
          {parent ? ` › ${parent.title}` : ""}
        </span>
        {show("Assignee") ? (
          assignee ? (
            <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
          ) : (
            <IconPerson size={16} color="#6b6b6b" />
          )
        ) : null}
      </div>
      <div className="card-title">
        {show("Status") ? <StatusIcon status={issue.status} size={14} /> : null}
        <span>{issue.title}</span>
      </div>
      <div className="card-chips">
        {show("Priority") ? <PriorityIcon priority={issue.priority} size={14} /> : null}
        {show("Project") ? (
          <span className="chip project">
            <IconCube size={13} color="#8a8f98" />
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
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const keyOf = (issue: Issue) =>
    `${store.teams.find((t) => t.name === issue.team)?.key ?? "ISS"}-${issue.number}`;
  const grouped = groupIssues(issues, { all: store.issues, options, team });
  const byStatus = options.group === "Status" || options.group === "No grouping";
  const groups = byStatus
    ? [...grouped].sort(
        (a, b) =>
          BOARD_STATUS_ORDER.indexOf(a.status ?? "Backlog") -
          BOARD_STATUS_ORDER.indexOf(b.status ?? "Backlog"),
      )
    : grouped;

  // With empty columns on, every status gets a column even when it has none.
  const withEmpty = useMemo(() => {
    if (!options.showEmptyColumns || !byStatus) return groups;
    const present = new Set(groups.map((g) => g.status));
    const empty = STATUS_ORDER.filter((s) => !present.has(s)).map((s) => ({
      key: s,
      label: STATUS_LABEL[s],
      status: s as Status | null,
      kind: "status" as const,
      rows: [],
      issues: [] as Issue[],
      count: 0,
      subGroups: [],
    }));
    return [...groups, ...empty].sort(
      (a, b) =>
        BOARD_STATUS_ORDER.indexOf(a.status ?? "Backlog") -
        BOARD_STATUS_ORDER.indexOf(b.status ?? "Backlog"),
    );
  }, [groups, options.showEmptyColumns, byStatus]);

  // Columns the person hid from the header menu stay out of the board.
  const columns = withEmpty.filter((g) => !(options.hidden ?? []).includes(g.key));
  const shown = new Set(columns.map((g) => g.status));
  // What the hidden-columns panel lists: the statuses that have no column when
  // the board groups by status, plus whatever the person hid by hand.
  const hiddenPanel: { key: string; label: string; status: Status | null }[] = byStatus
    ? STATUS_ORDER.filter(
        (s) => (!shown.has(s) && !options.showEmptyColumns) || (options.hidden ?? []).includes(s),
      ).map((s) => ({ key: s, label: STATUS_LABEL[s], status: s as Status }))
    : (options.hidden ?? []).map((k) => ({ key: k, label: k, status: null }));

  // A swimlane splits every column's cards by one more property.
  const lanes = useMemo(() => {
    if (options.subGroup === "No grouping") return null;
    const map = new Map<string, { label: string; status: Status | null; issues: Issue[] }>();
    for (const issue of issues) {
      for (const b of bucketOf(issue, options.subGroup)) {
        const lane = map.get(b.key) ?? { label: b.label, status: b.status, issues: [] };
        lane.issues.push(issue);
        map.set(b.key, lane);
      }
    }
    return [...map.entries()].map(([key, lane]) => ({ key, ...lane }));
  }, [issues, options.subGroup]);

  const head = (group: {
    key: string;
    status: Status | null;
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
          <IconMore size={14} color="#8a8f98" />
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
        <IconPlus size={14} color="#8a8f98" />
      </button>
    </header>
  );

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
                <div className="lane-cell" key={`${lane.key}-${group.key}`}>
                  {lane.issues
                    .filter((i) => group.issues.some((g) => g.number === i.number))
                    .map((issue) => (
                      <BoardCard
                        key={issue.number}
                        issue={issue}
                        teamKey={keyOf(issue)}
                        options={options}
                        onOpen={onOpenIssue}
                      />
                    ))}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="board">
      {columns.map((group) => (
        <section className="column" key={group.key}>
          {head(group)}
          {group.issues.map((issue) => (
            <BoardCard
              key={issue.number}
              issue={issue}
              teamKey={keyOf(issue)}
              options={options}
              onOpen={onOpenIssue}
            />
          ))}
          <button className="column-add">
            <IconPlus size={14} color="#8a8f98" />
          </button>
        </section>
      ))}

      {hiddenPanel.length > 0 ? (
        <aside className="hidden-columns">
          <div className="hidden-head">
            <span>Hidden columns</span>
          </div>
          {hiddenPanel.map((h) => (
            <div className="hidden-row" key={h.key}>
              {h.status ? <StatusIcon status={h.status} /> : null}
              <span>{h.label}</span>
            </div>
          ))}
        </aside>
      ) : null}
    </div>
  );
}
