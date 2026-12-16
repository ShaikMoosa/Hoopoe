import { memo } from "react";
import { PALETTE } from "../palette";
import { openIssueMenu } from "./IssueContextMenu";
import type { Issue, Member } from "../backend/types";
import {
  Avatar,
  ChipIcon,
  IconBlocked,
  IconBranch,
  IconChevronDown,
  IconChevronRight,
  IconCube,
  IconLink,
  IconPerson,
  IconTarget,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
} from "./Icons";

function formatShort(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function LabelChip({ name, rgb }: { name: string; rgb: [number, number, number] }) {
  return (
    <span className="chip label">
      <ChipIcon>
        <i className="chip-dot" style={{ background: `rgb(${rgb.join(",")})` }} />
      </ChipIcon>
      {name}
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

export const Row = memo(function Row({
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
      onContextMenu={openIssueMenu(issue.number)}
      draggable
      data-number={issue.number}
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
        {show("Project") && issue.project ? (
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
          <span className="chip milestone">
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

