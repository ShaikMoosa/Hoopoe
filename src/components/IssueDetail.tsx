import { useMemo, useState } from "react";
import { useApp } from "../store";
import { childProgress } from "../selectors";
import "../styles/issue.css";
import type { Comment, Issue } from "../backend/types";
import {
  Avatar,
  IconBranch,
  IconCheck,
  IconChevronDown,
  IconCube,
  IconFilter,
  IconPaperclip,
  IconPerson,
  IconPlus,
  IconSend,
  IconSliders,
  IconStar,
  IconArrowRight,
  IconLink,
  IconCopy,
  IconMore,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
} from "./Icons";

function formatDay(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function daysAgo(day: number): string {
  const today = Math.floor(Date.now() / 86400000);
  const n = today - day;
  if (n <= 0) return "today";
  if (n === 1) return "1d ago";
  return `${n}d ago`;
}

/** Renders the plain-text description: blank lines start a paragraph, and
 *  backticks mark inline code. */
function Body({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  return (
    <div className="issue-body">
      {paragraphs.map((p, i) => (
        <p key={i}>
          {p.split(/(`[^`]+`)/).map((part, j) =>
            part.startsWith("`") && part.endsWith("`") ? (
              <code key={j}>{part.slice(1, -1)}</code>
            ) : (
              <span key={j}>{part}</span>
            ),
          )}
        </p>
      ))}
    </div>
  );
}

function SubIssueRow({ issue, onOpen }: { issue: Issue; onOpen: (n: number) => void }) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const labels = issue.labels
    .map((n) => store.labels.find((l) => l.name === n))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  const prs = issue.links.filter((l) => l.kind === "PullRequest");
  const assignee = store.members.find((m) => m.name === issue.assignee);
  const done = issue.status === "Done";
  return (
    <div className="sub-row" onClick={() => onOpen(issue.number)}>
      <span className={`sub-check${done ? " on" : ""}`}>
        {done ? <IconCheck size={11} color="#fff" /> : null}
      </span>
      <span className="sub-title">{issue.title}</span>
      <span className="sub-right">
        <span className="chip status">
          <StatusIcon status={issue.status} size={13} />
          {issue.status}
        </span>
        {labels.map((l) => (
          <span className="chip" key={l.name}>
            <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
            {l.name}
          </span>
        ))}
        {prs.map((pr) => (
          <span className="chip pr" key={pr.label}>
            <IconBranch size={12} color="#8a8f98" />
            {pr.label}
          </span>
        ))}
        {assignee ? (
          <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
        ) : (
          <IconPerson size={16} color="#6b6b6b" />
        )}
      </span>
    </div>
  );
}

function ActivityBlock({ issue }: { issue: Issue }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const [draft, setDraft] = useState("");
  const me = snap.store.members.find((m) => m.name === snap.store.me);
  const subscribed = issue.subscribers.includes(snap.store.me);

  const send = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    void run({ type: "AddComment", number: issue.number, body });
  };

  return (
    <section className="activity">
      <div className="activity-head">
        <h2>Activity</h2>
        <button
          className="unsubscribe"
          onClick={() =>
            void run({ type: "SetIssueSubscribed", number: issue.number, subscribed: !subscribed })
          }
        >
          {subscribed ? "Unsubscribe" : "Subscribe"}
        </button>
        {me ? <Avatar initials={me.initials} rgb={me.rgb} size={18} /> : null}
      </div>

      <div className="activity-list">
        {issue.comments.map((c: Comment, i: number) => (
          <div className="activity-item" key={i}>
            <span className="activity-actor">{c.author}</span> commented · {daysAgo(c.day)}
            <p>{c.body}</p>
          </div>
        ))}
        <div className="activity-item">
          <span className="activity-actor">{issue.creator}</span> created · {daysAgo(issue.created)}
        </div>
      </div>

      <div className="comment-box">
        <textarea
          value={draft}
          placeholder="Leave a comment..."
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="comment-actions">
          <IconPaperclip size={15} color="#8a8f98" />
          <button className="send" onClick={send} title="Send comment">
            <IconSend size={14} color="#8a8f98" />
          </button>
        </div>
      </div>
    </section>
  );
}

export function IssueDetail({
  issue,
  onOpenIssue,
}: {
  issue: Issue;
  onOpenIssue: (n: number) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const children = useMemo(
    () => store.issues.filter((i) => i.parent === issue.number),
    [store.issues, issue.number],
  );
  const progress = useMemo(() => childProgress(issue, store.issues), [issue, store.issues]);
  const labels = issue.labels
    .map((n) => store.labels.find((l) => l.name === n))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  const assignee = store.members.find((m) => m.name === issue.assignee);

  return (
    <div className="issue-page">
      <div className="issue-main">
        <h1 className="issue-title">{issue.title}</h1>
        <Body text={issue.description} />

        <section className="sub-issues">
          <div className="sub-head">
            <IconChevronDown size={13} color="#8a8f98" />
            <span className="sub-label">Sub-issues</span>
            <ProgressRing done={progress.done} total={progress.total} />
            <span className="sub-count">
              {progress.done}/{progress.total}
            </span>
            <span className="sub-actions">
              <span className="round-btn small">
                <IconFilter size={14} color="#8a8f98" />
              </span>
              <span className="round-btn small">
                <IconPlus size={14} color="#8a8f98" />
              </span>
            </span>
          </div>
          {children.map((child) => (
            <SubIssueRow key={child.number} issue={child} onOpen={onOpenIssue} />
          ))}
        </section>

        <ActivityBlock issue={issue} />
      </div>

      <aside className="issue-rail">
        <div className="build">
          <IconSliders size={14} color="#c9c9c9" />
          <span>Build</span>
          <i className="build-sep" />
          <IconChevronDown size={13} color="#8a8f98" />
        </div>

        <div className="rail-group">
          <div className="rail-heading">Properties</div>
          <div className="prop">
            <StatusIcon status={issue.status} />
            <span>{issue.status}</span>
          </div>
          <div className="prop">
            <PriorityIcon priority={issue.priority} />
            <span>{issue.priority}</span>
          </div>
          <div className="prop">
            {assignee ? (
              <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
            ) : (
              <IconPerson size={16} color="#6b6b6b" />
            )}
            <span className={assignee ? "" : "dim"}>{assignee ? assignee.name : "Assign"}</span>
          </div>
        </div>

        <div className="rail-group">
          <div className="rail-heading">Labels</div>
          <div className="rail-chips">
            {labels.map((l) => (
              <span className="chip" key={l.name}>
                <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                {l.name}
              </span>
            ))}
            <IconPlus size={14} color="#8a8f98" />
          </div>
        </div>

        <div className="rail-group">
          <div className="rail-heading">Project</div>
          <div className="prop">
            <IconCube size={16} color="#8a8f98" />
            <span>{issue.project}</span>
          </div>
        </div>
      </aside>
    </div>
  );
}

export function IssueHeader({
  issue,
  projectName,
}: {
  issue: Issue;
  projectName: string;
}) {
  const snap = useApp((s) => s.snap)!;
  const team = snap.store.teams.find((t) => t.name === issue.team);
  return (
    <header className="header">
      <div className="header-left">
        <IconCube size={15} color="#8a8f98" />
        <span className="header-context">{projectName}</span>
        <span className="header-sep">
          <IconArrowRight size={13} color="#6b6b6b" />
        </span>
        <span className="header-title">
          {team?.key ?? "ISS"}-{issue.number} {issue.title}
        </span>
        <button className="header-icon">
          <IconStar size={15} color="#8a8f98" />
        </button>
        <button className="header-icon">
          <IconMore size={15} color="#8a8f98" />
        </button>
      </div>
      <div className="header-right">
        <span className="round-btn">
          <IconLink size={15} color="#8a8f98" />
        </span>
        <span className="round-btn">
          <IconCopy size={15} color="#8a8f98" />
        </span>
        <span className="round-btn">
          <IconBranch size={15} color="#8a8f98" />
        </span>
      </div>
    </header>
  );
}

export { formatDay };
