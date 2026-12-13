import { useMemo } from "react";
import { useApp } from "../store";
import { BOARD_STATUS_ORDER, STATUS_LABEL, STATUS_ORDER, groupIssues } from "../selectors";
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
}: {
  issues: Issue[];
  team: string;
  options: DisplayOptions;
  onOpenIssue: (issue: Issue) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const teamKey = store.teams.find((t) => t.name === team)?.key ?? "ISS";
  const grouped = groupIssues(issues, { all: store.issues, options, team });
  const groups = [...grouped].sort(
    (a, b) =>
      BOARD_STATUS_ORDER.indexOf(a.status ?? "Backlog") -
      BOARD_STATUS_ORDER.indexOf(b.status ?? "Backlog"),
  );
  const shown = new Set(groups.map((g) => g.status));
  const hidden = STATUS_ORDER.filter((s) => !shown.has(s) && !options.showEmptyColumns);

  return (
    <div className="board">
      {groups.map((group) => (
        <section className="column" key={group.key}>
          <header className="column-head">
            {group.status ? <StatusIcon status={group.status} /> : null}
            <span className="column-name">{group.label}</span>
            <span className="column-count">{group.count}</span>
            <IconMore size={14} color="#8a8f98" />
            <IconPlus size={14} color="#8a8f98" />
          </header>
          {group.issues.map((issue) => (
            <BoardCard
              key={issue.number}
              issue={issue}
              teamKey={teamKey}
              options={options}
              onOpen={onOpenIssue}
            />
          ))}
          <button className="column-add">
            <IconPlus size={14} color="#8a8f98" />
          </button>
        </section>
      ))}

      {hidden.length > 0 ? (
        <aside className="hidden-columns">
          <div className="hidden-head">
            <span>Hidden columns</span>
          </div>
          {hidden.map((s: Status) => (
            <div className="hidden-row" key={s}>
              <StatusIcon status={s} />
              <span>{STATUS_LABEL[s]}</span>
            </div>
          ))}
        </aside>
      ) : null}
    </div>
  );
}
