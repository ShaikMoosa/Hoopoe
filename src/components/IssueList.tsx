import { useMemo, useState } from "react";
import { displayFor, useApp } from "../store";
import { childProgress, groupIssues, issuesForSavedView, issuesForView } from "../selectors";
import { Board } from "./Board";
import { GroupIcon } from "./GroupIcon";
import { DisplayOptionsPopover } from "./DisplayOptions";
import type { DisplayOptions, Issue, SavedView } from "../backend/types";
import {
  Avatar,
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
  IconCube,
  IconLink,
  IconTarget,
} from "./Icons";

const VIEW_TABS = [
  { id: "active", label: "Active" },
  { id: "backlog", label: "Backlog" },
  { id: "all", label: "All issues" },
];

export function ViewTabs({
  view,
  onView,
  onDisplay,
  displayOpen,
}: {
  view: string | null;
  onView: (v: string) => void;
  onDisplay: () => void;
  displayOpen: boolean;
}) {
  return (
    <div className="viewtabs">
      <div className="viewtabs-left">
        {VIEW_TABS.map((t) => (
          <button
            key={t.id}
            className={`viewtab${view === t.id ? " on" : ""}`}
            onClick={() => onView(t.id)}
          >
            {t.label}
          </button>
        ))}
        <button className="viewtab-gear" title="View settings">
          <IconSliders size={16} color="#8a8f98" />
        </button>
      </div>
      <div className="viewtabs-right">
        <button className="round-btn" title="Filter">
          <IconFilter size={15} color="#8a8f98" />
        </button>
        <button className="round-btn" title="Group">
          <IconSliders size={15} color="#8a8f98" />
        </button>
        <button
          className={`round-btn${displayOpen ? " on" : ""}`}
          title="Display options"
          data-dop-trigger
          onClick={onDisplay}
        >
          <IconDisplay size={15} color="#c9c9c9" />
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

function Row({
  issue,
  depth,
  ancestor,
  teamKey,
  onOpen,
  options,
  canFold,
  folded,
  onToggleFold,
}: {
  issue: Issue;
  depth: number;
  ancestor: boolean;
  teamKey: string;
  onOpen: (issue: Issue) => void;
  options: DisplayOptions;
  canFold: boolean;
  folded: boolean;
  onToggleFold: (n: number) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const progress = useMemo(
    () => (options.showSubIssues ? childProgress(issue, store.issues) : { done: 0, total: 0 }),
    [issue, store.issues, options.showSubIssues],
  );
  const labels = issue.labels
    .map((name) => store.labels.find((l) => l.name === name))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  const assignee = store.members.find((m) => m.name === issue.assignee);
  const creator = store.members.find((m) => m.name === issue.creator);
  const prs = issue.links.filter((l) => l.kind === "PullRequest");
  const links = issue.links.filter((l) => l.kind !== "PullRequest");
  const show = (name: string) => options.properties.includes(name);
  const today = Math.floor(Date.now() / 86400000);

  return (
    <div
      className={`row${ancestor ? " ancestor" : ""}`}
      style={{ paddingLeft: 35 + depth * 24 }}
      onClick={() => onOpen(issue)}
    >
      {depth > 0 ? (
        <span className="tree-line" style={{ left: 42 + (depth - 1) * 24 }} />
      ) : null}
      {depth > 0 ? (
        <svg
          className="tree-elbow"
          width="13"
          height="13"
          style={{ left: 42 + (depth - 1) * 24 }}
          aria-hidden="true"
        >
          <path d="M0.5 0.5L11.5 7.5" stroke="#282828" strokeWidth="1" fill="none" />
        </svg>
      ) : null}
      {canFold ? (
        <button
          className="row-fold"
          style={{ left: 12 + depth * 24 }}
          title={folded ? "Expand sub-issues" : "Fold sub-issues"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFold(issue.number);
          }}
        >
          {folded ? (
            <IconChevronRight size={11} color="#8a8f98" />
          ) : (
            <IconChevronDown size={11} color="#8a8f98" />
          )}
        </button>
      ) : null}
      {show("Priority") ? (
        <span className="row-priority">
          <PriorityIcon priority={issue.priority} />
        </span>
      ) : null}
      {show("ID") ? <span className="row-id">{teamKey}-{issue.number}</span> : null}
      {show("Status") ? (
        <span className="row-status">
          <StatusIcon status={issue.status} />
        </span>
      ) : null}
      <span className="row-title">{issue.title}</span>
      <span className="row-right">
        {progress.total > 0 ? (
          <span className="chip progress">
            <ChipIcon>
              <ProgressRing done={progress.done} total={progress.total} />
            </ChipIcon>
            {progress.done}/{progress.total}
          </span>
        ) : null}
        {show("Labels")
          ? labels.map((l) => <LabelChip key={l.name} name={l.name} rgb={l.rgb} />)
          : null}
        {show("Pull requests") && prs.length > 0 ? (
          <span className="chip pr">
            <ChipIcon>
              <IconBranch size={12} color="#8a8f98" />
            </ChipIcon>
            {prs.length === 1 ? prs[0].label : `${prs.length} PRs`}
          </span>
        ) : null}
        {show("Project") ? (
          <span className="chip project">
            <ChipIcon>
              <IconCube size={13} color="#8a8f98" />
            </ChipIcon>
            {issue.project}
          </span>
        ) : null}
        {show("Assignee") ? (
          assignee ? (
            <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
          ) : (
            <IconPerson size={16} color="#6b6b6b" />
          )
        ) : null}
        {show("Milestone") && issue.milestone ? (
          <span className="chip">
            <ChipIcon>
              <IconTarget size={12} color="#8a8f98" />
            </ChipIcon>
            {issue.milestone}
          </span>
        ) : null}
        {show("Links") && links.length > 0 ? (
          <span className="chip pr">
            <ChipIcon>
              <IconLink size={12} color="#8a8f98" />
            </ChipIcon>
            {links.length === 1 ? links[0].label : `${links.length} links`}
          </span>
        ) : null}
        {show("Creator") ? (
          creator ? (
            <Avatar initials={creator.initials} rgb={creator.rgb} size={16} />
          ) : (
            <IconPerson size={16} color="#6b6b6b" />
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
}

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
  viewKey,
  options: optionsProp,
  hideTabs,
  onDisplayChange,
  savedView,
  onNewInColumn,
  onNewInGroup,
}: {
  team: string;
  view: string | null;
  onView: (v: string) => void;
  onDisplay: () => void;
  displayOpen: boolean;
  onOpenIssue: (issue: Issue) => void;
  project?: string;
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
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const key = viewKey ?? `issues:${team}:${view ?? "all"}`;
  const options = optionsProp ?? displayFor(snap, key);
  const scoped = savedView
    ? issuesForSavedView(store.issues, savedView, store.me)
    : issuesForView(store.issues, view, team);
  const issues = project ? scoped.filter((i) => i.project === project) : scoped;
  const groups = groupIssues(issues, { all: store.issues, options, team });
  const teamKey = store.teams.find((t) => t.name === team)?.key ?? "ISS";
  // Parents fold their run away; the fold lasts while the list is open.
  const [folded, setFolded] = useState<number[]>([]);
  const toggleFold = (n: number) =>
    setFolded((current) => (current.includes(n) ? current.filter((x) => x !== n) : [...current, n]));
  const hiddenUnderFold = (rows: { issue: Issue }[], index: number) => {
    let parent = rows[index].issue.parent;
    while (parent !== null) {
      if (folded.includes(parent)) return true;
      const row = rows.find((r) => r.issue.number === parent);
      parent = row ? row.issue.parent : null;
    }
    return false;
  };

  return (
    <>
      {hideTabs ? null : (
        <div className="viewtabs-wrap">
          <ViewTabs view={view} onView={onView} onDisplay={onDisplay} displayOpen={displayOpen} />
          <DisplayOptionsPopover
            open={displayOpen}
            viewKey={key}
            onClose={onDisplay}
            onChange={onDisplayChange}
          />
        </div>
      )}
      {options.layout === "board" ? (
        <Board
          issues={issues}
          team={team}
          options={options}
          onOpenIssue={onOpenIssue}
          onNewInColumn={onNewInColumn}
          onChange={onDisplayChange}
        />
      ) : (
        <div className="list">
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
                      <IconChevronRight size={13} color="#8a8f98" />
                    ) : (
                      <IconChevronDown size={13} color="#8a8f98" />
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
                      <IconPlus size={14} color="#8a8f98" />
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
                            issue={row.issue}
                            depth={row.depth}
                            ancestor={row.ancestor}
                            teamKey={teamKey}
                            onOpen={onOpenIssue}
                            options={options}
                            canFold={sub.rows.some((r) => r.issue.parent === row.issue.number)}
                            folded={folded.includes(row.issue.number)}
                            onToggleFold={toggleFold}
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
                        issue={row.issue}
                        depth={row.depth}
                        ancestor={row.ancestor}
                        teamKey={teamKey}
                        onOpen={onOpenIssue}
                        options={options}
                        canFold={group.rows.some((r) => r.issue.parent === row.issue.number)}
                        folded={folded.includes(row.issue.number)}
                        onToggleFold={toggleFold}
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
