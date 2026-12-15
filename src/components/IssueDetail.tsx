import { useEffect, useMemo, useRef, useState } from "react";
import { arrowMenuKeys } from "../menus";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { usePaneOpenTab } from "../pane";
import {
  branchName,
  childProgress,
  estimateLabel,
  estimateValues,
  handleOf,
  issueKey,
  issueNeighbours,
  issueUrl,
  orderedStates,
  statusFlavor,
  statusLabel,
} from "../selectors";
import { copyText } from "../clipboard";
import { listOrderFor, projectTab, rememberListOrder } from "../navigation";
import { askConfirm, showToast } from "../feedback";
import { CrumbSep, TeamCrumb } from "./Crumbs";
import { Markdown } from "./Markdown";
import "../styles/issue.css";
import type {
  Comment,
  Issue,
  IssueEvent,
  IssueLink,
  LinkKind,
  LinkState,
  Priority,
  RelationKind,
  Status,
  Tab,
} from "../backend/types";
import {
  Avatar,
  IconBlocked,
  IconBranch,
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClose,
  IconCube,
  IconFilter,
  IconPaperclip,
  IconPerson,
  IconPlus,
  IconSend,
  IconSliders,
  IconStar,
  IconStarFilled,
  IconBell,
  IconLink,
  IconCopy,
  IconMore,
  IconTarget,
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

/* ---------- rail property menus ---------- */

type RailField =
  | "status"
  | "priority"
  | "assignee"
  | "labels"
  | "project"
  | "cycle"
  | "due"
  | "estimate"
  | "milestone"
  | "add";

const PRIORITIES: Priority[] = ["None", "Urgent", "High", "Medium", "Low"];
const PRIORITY_LABEL: Record<Priority, string> = {
  None: "No priority",
  Urgent: "Urgent",
  High: "High",
  Medium: "Medium",
  Low: "Low",
};

const MONTH_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAY = 86400000;

function todayDays(): number {
  return Math.floor(Date.now() / DAY);
}

function ymd(days: number): { y: number; m: number } {
  const d = new Date(days * DAY);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
}

function dayNumber(y: number, m: number, d: number): number {
  return Math.round(Date.UTC(y, m, d) / DAY);
}

function monthLength(y: number, m: number): number {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}

/** 0 = Monday … 6 = Sunday, to match the calendar's column order. */
function mondayFirst(days: number): number {
  return (new Date(days * DAY).getUTCDay() + 6) % 7;
}

function dueText(days: number): string {
  const n = days - todayDays();
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return formatDay(days);
}

const IconMilestone = ({ size = 16, color = PALETTE.icon }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 2l6 6-6 6-6-6z" stroke={color} strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

const RELATION_KINDS: RelationKind[] = ["Blocks", "BlockedBy", "Related", "DuplicateOf"];
const RELATION_LABEL: Record<RelationKind, string> = {
  Blocks: "Blocks",
  BlockedBy: "Blocked by",
  Related: "Related to",
  DuplicateOf: "Duplicate of",
};

/** A small glyph per relation, so the four read apart at a glance. */
function RelationIcon({
  kind,
  size = 14,
  color = PALETTE.icon,
}: {
  kind: RelationKind;
  size?: number;
  color?: string;
}) {
  if (kind === "BlockedBy") return <IconBlocked size={size} color={color} />;
  if (kind === "DuplicateOf") return <IconCopy size={size} color={color} />;
  if (kind === "Related") return <IconLink size={size} color={color} />;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="3.2" cy="8" r="1.6" stroke={color} strokeWidth="1.3" />
      <path
        d="M5.5 8h7.5M10.5 5.5L13 8l-2.5 2.5"
        stroke={color}
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const LINK_KINDS: LinkKind[] = ["PullRequest", "Url", "Document"];
const LINK_KIND_LABEL: Record<LinkKind, string> = {
  PullRequest: "Pull request",
  Url: "URL",
  Document: "Document",
};
const LINK_STATES: LinkState[] = ["Open", "Merged", "Closed"];

function LinkKindIcon({ kind, size = 14 }: { kind: LinkKind; size?: number }) {
  if (kind === "PullRequest") return <IconBranch size={size} color={PALETTE.icon} />;
  if (kind === "Document") return <IconCube size={size} color={PALETTE.icon} />;
  return <IconLink size={size} color={PALETTE.icon} />;
}

function RailMenu({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  // A menu near the bottom of the window opens upwards instead of off-screen.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setUp(el.getBoundingClientRect().bottom > window.innerHeight - 8);
  }, [children]);
  return (
    <div
      ref={ref}
      data-rail-menu
      className={`rail-menu${wide ? " wide" : ""}${up ? " is-up" : ""}`}
    >
      {children}
    </div>
  );
}

function RailOption({
  on,
  onClick,
  children,
}: {
  on?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button className={on ? "rail-option on" : "rail-option"} onClick={onClick}>
      {children}
      {on ? (
        <span className="rail-check">
          <IconCheck size={12} color={PALETTE.accent} />
        </span>
      ) : null}
    </button>
  );
}

/** Renders the description as Markdown; clicking it opens the editor. */
function Body({ text, onEdit }: { text: string; onEdit: () => void }) {
  if (!text.trim()) {
    return (
      <div className="issue-body empty" onClick={onEdit}>
        Add description...
      </div>
    );
  }
  return (
    <div className="issue-body" onClick={onEdit}>
      <Markdown text={text} />
    </div>
  );
}

function SubIssueRow({
  issue,
  onOpen,
  onToggleDone,
}: {
  issue: Issue;
  onOpen: (n: number) => void;
  onToggleDone: (issue: Issue) => void;
}) {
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
      <button
        className={`sub-check${done ? " on" : ""}`}
        title={done ? "Mark as Todo" : "Mark as Done"}
        onClick={(e) => {
          e.stopPropagation();
          onToggleDone(issue);
        }}
      >
        {done ? <IconCheck size={11} color={PALETTE.white} /> : null}
      </button>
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
            <IconBranch size={12} color={PALETTE.icon} />
            {pr.label}
          </span>
        ))}
        {assignee ? (
          <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
        ) : (
          <IconPerson size={16} color={PALETTE.dim} />
        )}
      </span>
    </div>
  );
}

/** One line of the thread: what someone did, or a comment they left. */
function eventText(event: IssueEvent): string {
  const to = event.to ?? "";
  const from = event.from ?? "";
  switch (event.kind) {
    case "Created":
      return "created this issue";
    case "Status":
      return `changed the status from ${from} to ${to}`;
    case "Assigned":
      return to === "No assignee" ? "removed the assignee" : `assigned this to ${to}`;
    case "Priority":
      return `changed the priority from ${from} to ${to}`;
    case "Title":
      return "renamed this issue";
    case "Project":
      return `moved this to ${to}`;
    case "Due":
      return to === "No due date" ? "removed the due date" : `set the due date to ${to}`;
    case "Estimate":
      return `changed the estimate from ${from} to ${to}`;
    case "Cycle":
      return `set the cycle to ${to}`;
    case "Milestone":
      return `set the milestone to ${to}`;
    case "Labels":
      return `changed the labels to ${to}`;
    case "Restored":
      return "restored this issue";
  }
}

function ActivityBlock({
  issue,
  subscribersRequest,
}: {
  issue: Issue;
  subscribersRequest?: { nonce: number } | null;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<{ name: string; size: number } | null>(null);
  const [subsOpen, setSubsOpen] = useState(false);
  const [editing, setEditing] = useState<{ index: number; body: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const me = store.members.find((m) => m.name === store.me);
  const subscribed = issue.subscribers.includes(store.me);

  // Ctrl Shift S asks for the subscriber list.
  const lastSubs = useRef(subscribersRequest?.nonce ?? 0);
  useEffect(() => {
    if (!subscribersRequest || subscribersRequest.nonce === lastSubs.current) return;
    lastSubs.current = subscribersRequest.nonce;
    setSubsOpen(true);
  }, [subscribersRequest?.nonce]);

  useEffect(() => {
    if (!subsOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-subs-menu]")) return;
      setSubsOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [subsOpen]);

  // A file can be sent on its own; a blank comment with nothing attached is not.
  const send = () => {
    const body = draft.trim();
    if (!body && !attachment) return;
    setDraft("");
    const attached = attachment;
    setAttachment(null);
    void run({ type: "AddComment", number: issue.number, body, attachment: attached });
  };

  // Opening another issue starts the comment again.
  useEffect(() => {
    setDraft("");
    setAttachment(null);
  }, [issue.number]);

  const toggleSubscriber = (name: string) => {
    const next = issue.subscribers.includes(name)
      ? issue.subscribers.filter((s) => s !== name)
      : [...issue.subscribers, name];
    void run({ type: "SetIssueSubscribers", number: issue.number, subscribers: next });
  };

  // Events and comments read as one thread, oldest first. An issue written
  // before the event log existed still gets its "created" line.
  const events = issue.events.some((e) => e.kind === "Created")
    ? issue.events
    : [
        { kind: "Created" as const, actor: issue.creator, day: issue.created, from: null, to: null },
        ...issue.events,
      ];
  // Within a day, the sequence number the core stamps on each event and
  // comment says which came first; items from before it existed carry 0 and
  // keep their stored order.
  const items = [
    ...events.map((event) => ({
      day: event.day,
      seq: event.seq ?? 0,
      event,
      comment: null as Comment | null,
      index: -1,
    })),
    ...issue.comments.map((comment, index) => ({
      day: comment.day,
      seq: comment.seq ?? 0,
      event: null,
      comment,
      index,
    })),
  ].sort((a, b) => a.day - b.day || a.seq - b.seq);

  return (
    <section className="activity">
      <div className="activity-head">
        <h2>Activity</h2>
        <span className="subs-wrap" data-subs-menu>
          <button className="unsubscribe" onClick={() => setSubsOpen((v) => !v)}>
            {issue.subscribers.length} subscriber{issue.subscribers.length === 1 ? "" : "s"}
          </button>
          {subsOpen ? (
            <div className="subs-menu">
              {store.members.map((m) => {
                const on = issue.subscribers.includes(m.name);
                return (
                  <button className="subs-row" key={m.name} onClick={() => toggleSubscriber(m.name)}>
                    <Avatar initials={m.initials} rgb={m.rgb} size={16} />
                    <span>{m.name}</span>
                    {on ? <IconCheck size={13} color={PALETTE.icon} /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </span>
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
        {items.map((item, i) =>
          item.comment ? (
            <div className="activity-item" key={`c${i}`}>
              <span className="activity-actor">{item.comment.author}</span> commented ·{" "}
              {daysAgo(item.comment.day)}
              {item.comment.author === store.me ? (
                <span className="comment-tools">
                  <button
                    onClick={() => setEditing({ index: item.index, body: item.comment!.body })}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() =>
                      void askConfirm({
                        title: "Delete this comment?",
                        body: "This can't be undone.",
                        confirmLabel: "Delete comment",
                        danger: true,
                      }).then((ok) => {
                        if (!ok) return;
                        void run({ type: "DeleteComment", number: issue.number, index: item.index });
                      })
                    }
                  >
                    Delete
                  </button>
                </span>
              ) : null}
              {editing?.index === item.index ? (
                <div className="comment-edit">
                  <textarea
                    autoFocus
                    value={editing.body}
                    onChange={(e) => setEditing({ index: item.index, body: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setEditing(null);
                      }
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        const body = editing.body.trim();
                        if (!body) return;
                        void run({ type: "EditComment", number: issue.number, index: item.index, body });
                        setEditing(null);
                      }
                    }}
                  />
                  <div className="comment-edit-actions">
                    <button onClick={() => setEditing(null)}>Cancel</button>
                    {/* An emptied comment is not saved; deleting it is its own action. */}
                    <button
                      className="primary"
                      disabled={!editing.body.trim()}
                      title={editing.body.trim() ? undefined : "A comment cannot be empty. Use Delete to remove it."}
                      onClick={() => {
                        const body = editing.body.trim();
                        if (!body) return;
                        void run({ type: "EditComment", number: issue.number, index: item.index, body });
                        setEditing(null);
                      }}
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <Markdown text={item.comment.body} className="comment-body" />
              )}
              <div className="reactions">
                {(item.comment.reactions ?? []).map((r) => {
                  const mine = r.people.includes(store.me);
                  return (
                    <button
                      key={r.emoji}
                      className={mine ? "reaction on" : "reaction"}
                      title={r.people.join(", ")}
                      onClick={() =>
                        void run({
                          type: "ToggleReaction",
                          number: issue.number,
                          index: item.index,
                          emoji: r.emoji,
                        })
                      }
                    >
                      {r.emoji} {r.people.length}
                    </button>
                  );
                })}
                <button
                  className="reaction-add"
                  title="Add a reaction"
                  onClick={(e) => {
                    const box = (e.currentTarget.parentElement?.querySelector(
                      ".reaction-picker",
                    ) ?? null) as HTMLElement | null;
                    if (box) box.style.display = box.style.display === "flex" ? "none" : "flex";
                  }}
                >
                  +
                </button>
                <span className="reaction-picker">
                  {[
                    "👍",
                    "🎉",
                    "❤️",
                    "😄",
                    "🚀",
                    "👀",
                    ...(store.custom_emojis ?? []).map((e) => e.glyph),
                  ].map((emoji, at) => (
                    <button
                      key={`${emoji}-${at}`}
                      onClick={(e) => {
                        const box = e.currentTarget.parentElement as HTMLElement;
                        box.style.display = "none";
                        void run({
                          type: "ToggleReaction",
                          number: issue.number,
                          index: item.index,
                          emoji,
                        });
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </span>
              </div>
              {item.comment.attachment ? (
                <span className="activity-attachment">
                  <IconPaperclip size={12} color={PALETTE.icon} />
                  {item.comment.attachment.name}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="activity-item" key={`e${i}`}>
              <span className="activity-actor">{item.event!.actor}</span>{" "}
              {eventText(item.event!)} · {daysAgo(item.event!.day)}
            </div>
          ),
        )}
        {items.length === 0 ? <div className="activity-empty">No activity yet</div> : null}
      </div>

      <div className="comment-box">
        {attachment ? (
          <span className="pending-attachment">
            <IconPaperclip size={12} color={PALETTE.icon} />
            {attachment.name}
            <button onClick={() => setAttachment(null)} title="Remove attachment">
              ×
            </button>
          </span>
        ) : null}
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
          <button className="attach" title="Attach a file" onClick={() => fileRef.current?.click()}>
            <IconPaperclip size={15} color={PALETTE.icon} />
          </button>
          <input
            ref={fileRef}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setAttachment({ name: file.name, size: file.size });
              e.target.value = "";
            }}
          />
          <button className="send" onClick={send} title="Send comment">
            <IconSend size={14} color={PALETTE.icon} />
          </button>
        </div>
      </div>
    </section>
  );
}

export function IssueDetail({
  issue,
  onOpenIssue,
  menuRequest,
  focusRequest,
  subscribersRequest,
  relationRequest,
  linkRequest,
  templateRequest,
}: {
  issue: Issue;
  onOpenIssue: (n: number) => void;
  /** A shortcut asked for a property menu, e.g. `S` for status. */
  menuRequest?: { field: string; nonce: number } | null;
  /** A shortcut asked to edit the title or the description. */
  focusRequest?: { what: "title" | "body"; nonce: number } | null;
  /** Ctrl Shift S asked for the subscriber list. */
  subscribersRequest?: { nonce: number } | null;
  /** M B, M X, M R or M M asked for the issue to relate to. */
  relationRequest?: { kind: RelationKind; nonce: number } | null;
  /** Ctrl Alt L asked for a link. */
  linkRequest?: { nonce: number } | null;
  /** Ctrl Alt Shift T asked for a template. */
  templateRequest?: { nonce: number } | null;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const children = useMemo(
    () => store.issues.filter((i) => i.parent === issue.number && !i.deleted),
    [store.issues, issue.number],
  );
  const progress = useMemo(() => childProgress(issue, store.issues), [issue, store.issues]);
  const labels = issue.labels
    .map((n) => store.labels.find((l) => l.name === n))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  const assignee = store.members.find((m) => m.name === issue.assignee);
  const run = useApp((s) => s.run);
  const setUi = useApp((s) => s.setUi);
  const openTab = usePaneOpenTab();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(issue.title);
  const [editingBody, setEditingBody] = useState(false);
  const [bodyDraft, setBodyDraft] = useState(issue.description);

  // Opening another issue starts the drafts again.
  useEffect(() => {
    setEditingTitle(false);
    setEditingBody(false);
    setTitleDraft(issue.title);
    setBodyDraft(issue.description);
  }, [issue.number, issue.title, issue.description]);

  const commitTitle = () => {
    const next = titleDraft.trim();
    setEditingTitle(false);
    if (!next || next === issue.title) {
      setTitleDraft(issue.title);
      return;
    }
    void run({ type: "UpdateIssue", number: issue.number, patch: { title: next } });
    // the tab and the window title both carry the issue title
    const key = store.teams.find((t) => t.name === issue.team)?.key ?? "ISS";
    const tabs = snap.ui.tabs.map((t) =>
      t.kind === "issue" && t.target === String(issue.number)
        ? { ...t, title: `${key}-${issue.number} ${next}` }
        : t,
    );
    setUi({ tabs });
  };

  const commitBody = () => {
    setEditingBody(false);
    if (bodyDraft === issue.description) return;
    void run({ type: "UpdateIssue", number: issue.number, patch: { description: bodyDraft } });
  };

  // Ctrl Shift I puts the cursor in the description, Shift R renames the
  // issue: both arrive as a request from the one dispatcher. Each request is
  // answered once, so coming back to the page does not repeat it.
  const lastFocus = useRef(focusRequest?.nonce ?? 0);
  useEffect(() => {
    if (!focusRequest || focusRequest.nonce === lastFocus.current) return;
    lastFocus.current = focusRequest.nonce;
    if (focusRequest.what === "title") {
      setTitleDraft(issue.title);
      setEditingTitle(true);
    } else {
      setBodyDraft(issue.description);
      setEditingBody(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  // The rail's property menus: one at a time, closed by Escape or a click
  // outside, and every choice is written to the workspace straight away.
  const [menu, setMenu] = useState<RailField | null>(null);
  const [calMonth, setCalMonth] = useState(() => ymd(issue.due ?? todayDays()));

  // A property shortcut (S, P, A, L, E, D, C, M) opens that field's menu,
  // once per request.
  const lastMenu = useRef(menuRequest?.nonce ?? 0);
  useEffect(() => {
    if (!menuRequest || menuRequest.nonce === lastMenu.current) return;
    lastMenu.current = menuRequest.nonce;
    setCalMonth(ymd(issue.due ?? todayDays()));
    setMenu(menuRequest.field as RailField);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuRequest?.nonce]);

  useEffect(() => {
    setMenu(null);
    setRelMenu(false);
    setRelDraft(null);
    setLinkDraft(null);
  }, [issue.number]);

  // Relations and links: one picker or form at a time, closed by Escape or a
  // click outside, and written to the workspace as soon as a choice is made.
  const [relMenu, setRelMenu] = useState(false);
  const [relDraft, setRelDraft] = useState<{ kind: RelationKind; query: string } | null>(null);
  const [linkDraft, setLinkDraft] = useState<{
    kind: LinkKind;
    label: string;
    url: string;
    state: LinkState;
  } | null>(null);

  const lastRelation = useRef(relationRequest?.nonce ?? 0);
  useEffect(() => {
    if (!relationRequest || relationRequest.nonce === lastRelation.current) return;
    lastRelation.current = relationRequest.nonce;
    setRelMenu(false);
    setLinkDraft(null);
    setRelDraft({ kind: relationRequest.kind, query: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relationRequest?.nonce]);

  const [templateOpen, setTemplateOpen] = useState(false);
  const lastTemplate = useRef(templateRequest?.nonce ?? 0);
  useEffect(() => {
    if (!templateRequest || templateRequest.nonce === lastTemplate.current) return;
    lastTemplate.current = templateRequest.nonce;
    setTemplateOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateRequest?.nonce]);

  const lastLink = useRef(linkRequest?.nonce ?? 0);
  useEffect(() => {
    if (!linkRequest || linkRequest.nonce === lastLink.current) return;
    lastLink.current = linkRequest.nonce;
    setRelDraft(null);
    setRelMenu(false);
    setLinkDraft({ kind: "Url", label: "", url: "", state: "Open" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkRequest?.nonce]);

  useEffect(() => {
    if (!templateOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setTemplateOpen(false);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [templateOpen]);

  useEffect(() => {
    if (!relMenu && !relDraft && !linkDraft) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-rel],[data-link]")) return;
      setRelMenu(false);
      setRelDraft(null);
      setLinkDraft(null);
    };
      const onKey = (e: KeyboardEvent) => {
      if (arrowMenuKeys(e, document.querySelector("[data-rail-menu]"))) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setRelMenu(false);
        setRelDraft(null);
        setLinkDraft(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [relMenu, relDraft, linkDraft]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-rail-menu],[data-rail-row]")) return;
      setMenu(null);
    };
      const onKey = (e: KeyboardEvent) => {
      if (arrowMenuKeys(e, document.querySelector("[data-rail-menu]"))) return;
      if (e.key === "Escape") {
        // This menu owns the key; the app must not close a layer above it.
        e.preventDefault();
        e.stopPropagation();
        setMenu(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menu]);

  const patch = (p: Partial<Issue>) => {
    void run({ type: "UpdateIssue", number: issue.number, patch: p });
    setMenu(null);
  };

  const openMenu = (field: RailField) => {
    if (field === "due") setCalMonth(ymd(issue.due ?? todayDays()));
    setMenu(menu === field ? null : field);
  };

  const railMenu = (field: RailField) => {
    switch (field) {
      case "status": {
        const states = orderedStates(store);
        return (
          <RailMenu>
            {states.map((s) => (
              <RailOption
                key={s.name}
                on={s.name === issue.status}
                onClick={() => patch({ status: s.name })}
              >
                <StatusIcon status={statusFlavor(store, s.name)} size={14} />
                {s.name}
              </RailOption>
            ))}
          </RailMenu>
        );
      }
      case "priority":
        return (
          <RailMenu>
            {PRIORITIES.map((p) => (
              <RailOption key={p} on={p === issue.priority} onClick={() => patch({ priority: p })}>
                <PriorityIcon priority={p} size={14} />
                {PRIORITY_LABEL[p]}
              </RailOption>
            ))}
          </RailMenu>
        );
      case "assignee":
        return (
          <RailMenu>
            {issue.assignee ? (
              <RailOption onClick={() => patch({ assignee: null })}>
                <IconPerson size={14} color={PALETTE.icon} />
                No assignee
              </RailOption>
            ) : null}
            {store.members.map((m) => (
              <RailOption key={m.name} on={m.name === issue.assignee} onClick={() => patch({ assignee: m.name })}>
                <Avatar initials={m.initials} rgb={m.rgb} size={14} />
                {m.name}
              </RailOption>
            ))}
          </RailMenu>
        );
      case "labels":
        return (
          <RailMenu>
            {store.labels.map((l) => {
              const on = issue.labels.includes(l.name);
              return (
                <RailOption
                  key={l.name}
                  on={on}
                  onClick={() => {
                    const next = on
                      ? issue.labels.filter((n) => n !== l.name)
                      : [...issue.labels, l.name];
                    void run({ type: "UpdateIssue", number: issue.number, patch: { labels: next } });
                  }}
                >
                  <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                  {l.name}
                </RailOption>
              );
            })}
          </RailMenu>
        );
      case "project": {
        const choices = store.projects.filter((p) => !p.archived && p.team === issue.team);
        return (
          <RailMenu>
            <RailOption on={!issue.project} onClick={() => patch({ project: "", milestone: null })}>
              <IconCube size={14} color={PALETTE.dim} />
              No project
            </RailOption>
            {choices.map((p) => (
              <RailOption key={p.name} on={p.name === issue.project} onClick={() => patch({ project: p.name })}>
                <IconCube size={14} color={PALETTE.icon} />
                {p.name}
              </RailOption>
            ))}
          </RailMenu>
        );
      }
      case "cycle":
        return (
          <RailMenu>
            <RailOption on={issue.cycle === null} onClick={() => patch({ cycle: null })}>
              No cycle
            </RailOption>
            {store.cycles.map((c) => (
              <RailOption key={c.name} on={c.name === issue.cycle} onClick={() => patch({ cycle: c.name })}>
                <IconTarget size={14} color={PALETTE.icon} />
                {c.name}
              </RailOption>
            ))}
          </RailMenu>
        );
      case "estimate": {
        const scale = store.teams.find((t) => t.name === issue.team)?.estimate_scale;
        const values = estimateValues(scale);
        return (
          <RailMenu>
            <RailOption on={issue.estimate === null} onClick={() => patch({ estimate: null })}>
              No estimate
            </RailOption>
            {values.map((n) => (
              <RailOption key={n} on={n === issue.estimate} onClick={() => patch({ estimate: n })}>
                {estimateLabel(scale, n)}
              </RailOption>
            ))}
          </RailMenu>
        );
      }
      case "milestone": {
        const choices = store.milestones.filter((m) => m.project === issue.project);
        return (
          <RailMenu>
            <RailOption on={issue.milestone === null} onClick={() => patch({ milestone: null })}>
              No milestone
            </RailOption>
            {choices.map((m) => (
              <RailOption key={m.name} on={m.name === issue.milestone} onClick={() => patch({ milestone: m.name })}>
                <IconMilestone size={14} />
                {m.name}
              </RailOption>
            ))}
          </RailMenu>
        );
      }
      case "due": {
        const t = todayDays();
        const length = monthLength(calMonth.y, calMonth.m);
        const lead = mondayFirst(dayNumber(calMonth.y, calMonth.m, 1));
        const cells: React.ReactNode[] = [];
        for (let i = 0; i < lead; i += 1) cells.push(<span className="cal-blank" key={`b${i}`} />);
        for (let d = 1; d <= length; d += 1) {
          const n = dayNumber(calMonth.y, calMonth.m, d);
          cells.push(
            <button
              key={d}
              className={`cal-day${n === t ? " today" : ""}${n === issue.due ? " sel" : ""}`}
              onClick={() => patch({ due: n })}
            >
              {d}
            </button>,
          );
        }
        return (
          <RailMenu wide>
            <RailOption onClick={() => patch({ due: t })}>Today</RailOption>
            <RailOption onClick={() => patch({ due: t + 1 })}>Tomorrow</RailOption>
            <RailOption onClick={() => patch({ due: t + 7 })}>In a week</RailOption>
            {issue.due !== null ? (
              <RailOption onClick={() => patch({ due: null })}>Remove due date</RailOption>
            ) : null}
            <div className="cal">
              <div className="cal-head">
                <button
                  className="cal-nav"
                  onClick={() =>
                    setCalMonth(({ y, m }) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }))
                  }
                >
                  ‹
                </button>
                <span className="cal-title">
                  {MONTH_FULL[calMonth.m]} {calMonth.y}
                </span>
                <button
                  className="cal-nav"
                  onClick={() =>
                    setCalMonth(({ y, m }) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }))
                  }
                >
                  ›
                </button>
              </div>
              <div className="cal-grid">
                {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
                  <span className="cal-dow" key={d}>
                    {d}
                  </span>
                ))}
                {cells}
              </div>
            </div>
          </RailMenu>
        );
      }
      case "add": {
        const fields: { field: RailField; label: string }[] = [];
        if (issue.cycle === null) fields.push({ field: "cycle", label: "Cycle" });
        if (issue.due === null) fields.push({ field: "due", label: "Due date" });
        if (issue.estimate === null) fields.push({ field: "estimate", label: "Estimate" });
        if (issue.milestone === null) fields.push({ field: "milestone", label: "Milestone" });
        if (fields.length === 0) return null;
        return (
          <RailMenu>
            {fields.map((f) => (
              <RailOption key={f.field} onClick={() => openMenu(f.field)}>
                {f.label}
              </RailOption>
            ))}
          </RailMenu>
        );
      }
    }
  };

  const row = (field: RailField, icon: React.ReactNode, text: string, dim = false) => (
    <div className="rail-row-wrap" key={field}>
      <button
        data-rail-row
        className={`rail-row${dim ? " dim" : ""}${menu === field ? " on" : ""}`}
        onClick={() => openMenu(field)}
      >
        {icon}
        <span>{text}</span>
      </button>
      {menu === field ? railMenu(field) : null}
    </div>
  );

  const hasUnset =
    issue.cycle === null || issue.due === null || issue.estimate === null || issue.milestone === null;

  // The sub-issues block folds away, and the choice is kept with the window.
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  /** No sub-issues and none being typed: the block is just an "Add" button. */
  const noSubIssues = children.length === 0 && !adding;
  const folded = snap.ui.foldedSubIssues?.includes(issue.number) ?? false;
  const toggleFold = () =>
    setUi({
      foldedSubIssues: folded
        ? (snap.ui.foldedSubIssues ?? []).filter((n) => n !== issue.number)
        : [...(snap.ui.foldedSubIssues ?? []), issue.number],
    });
  const createSubIssue = () => {
    const title = newTitle.trim();
    if (!title) return;
    setNewTitle("");
    setAdding(false);
    void run({
      type: "CreateIssue",
      title,
      description: "",
      project: issue.project,
      team: issue.team,
      status: "Todo",
      priority: "None",
      labels: [],
      parent: issue.number,
      assignee: null,
    });
  };

  // An optional property's row only exists once the issue has a value, so its
  // menu hangs from the add-property row until then.
  const optionalUnset = (field: RailField) => {
    switch (field) {
      case "cycle":
        return issue.cycle === null;
      case "due":
        return issue.due === null;
      case "estimate":
        return issue.estimate === null;
      case "milestone":
        return issue.milestone === null;
      default:
        return false;
    }
  };
  const menuAtAdd = menu === "add" || (menu !== null && optionalUnset(menu));

  const relationRows = issue.relations.flatMap((r) => {
    const other = store.issues.find((i) => i.number === r.other);
    return other && !other.deleted ? [{ r, other }] : [];
  });
  const relCandidates = relDraft
    ? store.issues.filter((i) => {
        if (i.deleted || i.number === issue.number) return false;
        if (issue.relations.some((r) => r.kind === relDraft.kind && r.other === i.number)) return false;
        const q = relDraft.query.trim().toLowerCase();
        if (!q) return true;
        return (
          i.title.toLowerCase().includes(q) || issueKey(i, store.teams).toLowerCase().includes(q)
        );
      })
    : [];
  const addRelation = (other: number) => {
    if (!relDraft) return;
    const kind = relDraft.kind;
    setRelDraft(null);
    void run({ type: "AddRelation", number: issue.number, kind, other });
  };
  const applyTemplate = (t: {
    description: string;
    status: Status | null;
    priority: Priority | null;
    labels: string[];
    assignee: string | null;
    project: string | null;
  }) => {
    const patch: Partial<Issue> = {};
    if (t.description) patch.description = t.description;
    if (t.status) patch.status = t.status;
    if (t.priority) patch.priority = t.priority;
    if (t.labels.length > 0) patch.labels = t.labels;
    if (t.assignee) patch.assignee = t.assignee;
    if (t.project) patch.project = t.project;
    setTemplateOpen(false);
    void run({ type: "UpdateIssue", number: issue.number, patch });
  };

  const addLink = () => {
    if (!linkDraft) return;
    const label = linkDraft.label.trim();
    const url = linkDraft.url.trim();
    if (!label || !url) return;
    const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
    const state = linkDraft.kind === "PullRequest" ? linkDraft.state : null;
    const link: IssueLink = { kind: linkDraft.kind, label, url: full, state };
    setLinkDraft(null);
    void run({ type: "AddIssueLink", number: issue.number, link });
  };

  return (
    <div className="issue-page">
      <div className="issue-main">
        {editingTitle ? (
          <input
            className="issue-title-input"
            value={titleDraft}
            autoFocus
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitTitle();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setTitleDraft(issue.title);
                setEditingTitle(false);
              }
            }}
          />
        ) : (
          <h1
            className="issue-title"
            onClick={() => {
              setTitleDraft(issue.title);
              setEditingTitle(true);
            }}
          >
            {issue.title}
          </h1>
        )}
        {editingBody ? (
          <textarea
            className="issue-body-input"
            value={bodyDraft}
            autoFocus
            onChange={(e) => setBodyDraft(e.target.value)}
            onBlur={commitBody}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setBodyDraft(issue.description);
                setEditingBody(false);
              }
            }}
          />
        ) : (
          <Body
            text={issue.description}
            onEdit={() => {
              setBodyDraft(issue.description);
              setEditingBody(true);
            }}
          />
        )}

        <section className="sub-issues">
          {/* With none yet, one quiet button stands in for an empty "0/0" header. */}
          {noSubIssues ? (
            <button className="sub-add" onClick={() => setAdding(true)}>
              <IconPlus size={13} color={PALETTE.icon} />
              Add sub-issue
            </button>
          ) : null}
          {noSubIssues ? null : (
          <div className="sub-head">
            <button
              className="sub-fold"
              title={folded ? "Expand sub-issues" : "Fold sub-issues"}
              onClick={toggleFold}
            >
              {folded ? (
                <IconChevronRight size={13} color={PALETTE.icon} />
              ) : (
                <IconChevronDown size={13} color={PALETTE.icon} />
              )}
            </button>
            <span className="sub-label">Sub-issues</span>
            <ProgressRing done={progress.done} total={progress.total} />
            <span className="sub-count">
              {progress.done}/{progress.total}
            </span>
            <span className="sub-actions">
              <span className="round-btn small">
                <IconFilter size={14} color={PALETTE.icon} />
              </span>
              <button
                className="round-btn small"
                title="New sub-issue"
                onClick={() => setAdding((v) => !v)}
              >
                <IconPlus size={14} color={PALETTE.icon} />
              </button>
            </span>
          </div>
          )}
          {adding ? (
            <input
              className="sub-new"
              value={newTitle}
              placeholder="Sub-issue title"
              autoFocus
              onChange={(e) => setNewTitle(e.target.value)}
              onBlur={() => {
                if (!newTitle.trim()) setAdding(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  createSubIssue();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setNewTitle("");
                  setAdding(false);
                }
              }}
            />
          ) : null}
          {folded
            ? null
            : children.map((child) => (
                <SubIssueRow
                  key={child.number}
                  issue={child}
                  onOpen={onOpenIssue}
                  onToggleDone={(child) =>
                    void run({
                      type: "UpdateIssue",
                      number: child.number,
                      patch: { status: child.status === "Done" ? "Todo" : "Done" },
                    })
                  }
                />
              ))}
        </section>

        <section className="relations" data-rel>
          <div className="rel-head">
            <span className="rel-title">Relations</span>
            <div className="rel-head-menu">
              <button
                className="rel-add"
                title="Add relation"
                onClick={() => setRelMenu((v) => !v)}
              >
                <IconPlus size={14} color={PALETTE.icon} />
              </button>
              {relMenu ? (
                <RailMenu>
                  {RELATION_KINDS.map((k) => (
                    <RailOption
                      key={k}
                      onClick={() => {
                        setRelMenu(false);
                        setRelDraft({ kind: k, query: "" });
                      }}
                    >
                      <RelationIcon kind={k} />
                      {RELATION_LABEL[k]}
                    </RailOption>
                  ))}
                </RailMenu>
              ) : null}
            </div>
          </div>
          {relDraft ? (
            <div className="rel-picker">
              <input
                className="rel-picker-input"
                aria-label="Search for the other issue"
                autoFocus
                value={relDraft.query}
                placeholder="Search for the other issue..."
                onChange={(e) => setRelDraft({ ...relDraft, query: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && relCandidates[0]) {
                    e.preventDefault();
                    addRelation(relCandidates[0].number);
                  }
                }}
              />
              <div className="rel-picker-list">
                {relCandidates.slice(0, 8).map((i) => (
                  <button
                    key={i.number}
                    className="rel-picker-row"
                    onClick={() => addRelation(i.number)}
                  >
                    <StatusIcon status={i.status} size={14} />
                    <span className="rel-key">{issueKey(i, store.teams)}</span>
                    <span className="rel-name">{i.title}</span>
                  </button>
                ))}
                {relCandidates.length === 0 ? (
                  <p className="rel-empty">No issues match.</p>
                ) : null}
              </div>
            </div>
          ) : null}
          {relationRows.length > 0 ? (
            relationRows.map(({ r, other }) => (
              <div className="rel-row" key={`${r.kind}:${r.other}`}>
                <span className="rel-kind">
                  <RelationIcon kind={r.kind} />
                  {RELATION_LABEL[r.kind]}
                </span>
                <button className="rel-issue" onClick={() => onOpenIssue(other.number)}>
                  <StatusIcon status={other.status} size={14} />
                  <span className="rel-key">{issueKey(other, store.teams)}</span>
                  <span className="rel-name">{other.title}</span>
                </button>
                <button
                  className="rel-remove"
                  title="Remove relation"
                  onClick={() =>
                    void run({
                      type: "RemoveRelation",
                      number: issue.number,
                      kind: r.kind,
                      other: r.other,
                    })
                  }
                >
                  <IconClose size={12} color={PALETTE.icon} />
                </button>
              </div>
            ))
          ) : (
            <p className="rel-empty">No relations yet.</p>
          )}
        </section>

        <section className="links" data-link>
          <div className="rel-head">
            <span className="rel-title">Links</span>
            <button
              className="rel-add"
              title="Add link"
              onClick={() => setLinkDraft({ kind: "Url", label: "", url: "", state: "Open" })}
            >
              <IconPlus size={14} color={PALETTE.icon} />
            </button>
          </div>
          {linkDraft ? (
            <div className="link-form">
              <div className="link-kinds">
                {LINK_KINDS.map((k) => (
                  <button
                    key={k}
                    className={linkDraft.kind === k ? "on" : ""}
                    onClick={() => setLinkDraft({ ...linkDraft, kind: k })}
                  >
                    <LinkKindIcon kind={k} size={13} />
                    {LINK_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
              <input
                className="link-input"
                aria-label="Link label"
                autoFocus
                placeholder="Label"
                value={linkDraft.label}
                onChange={(e) => setLinkDraft({ ...linkDraft, label: e.target.value })}
              />
              <input
                className="link-input"
                aria-label="Link URL"
                placeholder="https://"
                value={linkDraft.url}
                onChange={(e) => setLinkDraft({ ...linkDraft, url: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink();
                  }
                }}
              />
              {linkDraft.kind === "PullRequest" ? (
                <div className="link-kinds">
                  {LINK_STATES.map((s) => (
                    <button
                      key={s}
                      className={linkDraft.state === s ? "on" : ""}
                      onClick={() => setLinkDraft({ ...linkDraft, state: s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="link-form-foot">
                <button className="link-cancel" onClick={() => setLinkDraft(null)}>
                  Cancel
                </button>
                <button
                  className="link-add"
                  disabled={!linkDraft.label.trim() || !linkDraft.url.trim()}
                  onClick={addLink}
                >
                  Add link
                </button>
              </div>
            </div>
          ) : null}
          {issue.links.length > 0 ? (
            issue.links.map((l) => (
              <div className="link-row" key={l.label}>
                <LinkKindIcon kind={l.kind} />
                <a
                  className="link-name"
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    // A linked document opens in its own tab, not the browser.
                    if (!l.url.startsWith("hoopoe://document/")) return;
                    e.preventDefault();
                    const id = Number(l.url.split("/").pop());
                    const doc = store.documents.find((d) => d.id === id);
                    openTab({
                      id: `document:${id}`,
                      kind: "document",
                      team: null,
                      target: String(id),
                      view: null,
                      title: doc?.title ?? "Document",
                    });
                  }}
                >
                  {l.label}
                </a>
                {l.kind === "PullRequest" && l.state ? (
                  <span className={`link-state is-${l.state.toLowerCase()}`}>{l.state}</span>
                ) : null}
                <button
                  className="rel-remove"
                  title="Remove link"
                  onClick={() =>
                    void run({ type: "RemoveIssueLink", number: issue.number, label: l.label })
                  }
                >
                  <IconClose size={12} color={PALETTE.icon} />
                </button>
              </div>
            ))
          ) : (
            <p className="rel-empty">No links yet.</p>
          )}
        </section>

        <ActivityBlock issue={issue} subscribersRequest={subscribersRequest} />

        {templateOpen ? (
          <div className="tpl-backdrop" onMouseDown={() => setTemplateOpen(false)}>
            <div
              className="tpl-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Apply a template"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="tpl-head">Apply a template</div>
              {store.templates.length === 0 ? (
                <p className="rel-empty">No templates yet. Save one from the issue menu.</p>
              ) : (
                store.templates.map((t) => (
                  <button key={t.id} className="tpl-row" onClick={() => applyTemplate(t)}>
                    <span className="tpl-name">{t.name}</span>
                    <span className="tpl-desc">{t.description || "No body"}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      <aside className={snap.ui.railOpen ? "issue-rail" : "issue-rail is-closed"}>
        <button
          className="build"
          title="Copy the branch name for this issue"
          onClick={() => void copyText(branchName(issue, store.teams, handleOf(store)))}
        >
          <IconSliders size={14} color={PALETTE.body} />
          <span>Build</span>
          <i className="build-sep" />
          <IconChevronDown size={13} color={PALETTE.icon} />
        </button>

        <div className="rail-group">
          <div className="rail-heading">Properties</div>
          {row(
            "status",
            <StatusIcon status={statusFlavor(store, issue.status)} />,
            statusLabel(store, issue.status),
          )}
          {row(
            "priority",
            <PriorityIcon priority={issue.priority} />,
            PRIORITY_LABEL[issue.priority],
            issue.priority === "None",
          )}
          {row(
            "assignee",
            assignee ? (
              <Avatar initials={assignee.initials} rgb={assignee.rgb} size={16} />
            ) : (
              <IconPerson size={16} color={PALETTE.dim} />
            ),
            assignee ? assignee.name : "Assign",
            !assignee,
          )}
          {issue.cycle
            ? row("cycle", <IconTarget size={16} color={PALETTE.icon} />, issue.cycle)
            : null}
          {issue.due !== null
            ? row("due", <IconCalendar size={16} color={PALETTE.icon} />, dueText(issue.due))
            : null}
          {issue.estimate !== null
            ? row(
                "estimate",
                <IconSliders size={16} color={PALETTE.icon} />,
                estimateLabel(
                  store.teams.find((t) => t.name === issue.team)?.estimate_scale,
                  issue.estimate,
                ),
              )
            : null}
          {issue.milestone
            ? row("milestone", <IconMilestone />, issue.milestone)
            : null}
          {hasUnset ? (
            <div className="rail-row-wrap">
              <button
                data-rail-row
                className="rail-add"
                title="Add property"
                onClick={() => openMenu("add")}
              >
                <IconPlus size={13} color={PALETTE.icon} />
              </button>
              {menu !== null && menuAtAdd ? railMenu(menu) : null}
            </div>
          ) : null}
        </div>

        <div className="rail-group">
          <div className="rail-heading">Labels</div>
          <div className="rail-row-wrap">
            <div className="rail-chips">
              {labels.map((l) => (
                <span className="chip" key={l.name}>
                  <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                  {l.name}
                </span>
              ))}
              <button
                data-rail-row
                className="rail-chip-add"
                title="Change labels"
                onClick={() => openMenu("labels")}
              >
                <IconPlus size={14} color={PALETTE.icon} />
              </button>
            </div>
            {menu === "labels" ? railMenu("labels") : null}
          </div>
        </div>

        <div className="rail-group">
          <div className="rail-heading">Project</div>
          {row("project", <IconCube size={16} color={PALETTE.icon} />, issue.project || "No project")}
        </div>
      </aside>
    </div>
  );
}

export function IssueHeader({
  issue,
  projectName,
  onOpenIssue,
  onDelete,
  teamRequest,
  reminderRequest,
  onOpenTab,
}: {
  issue: Issue;
  projectName: string;
  onOpenIssue: (n: number) => void;
  /** Asks to delete this issue; the app confirms, deletes and offers Undo. */
  onDelete: () => void;
  /** Ctrl Shift M asked for the team picker. */
  teamRequest?: { nonce: number } | null;
  /** Shift H asked for the reminder menu. */
  reminderRequest?: { nonce: number } | null;
  /** Where the team and project crumbs go. The full-screen view passes one
   *  that closes itself first; otherwise the crumb opens the tab in place. */
  onOpenTab?: (tab: Tab) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const setUi = useApp((s) => s.setUi);
  const storeOpenTab = usePaneOpenTab();
  const openTab = onOpenTab ?? storeOpenTab;
  const { store } = snap;
  const key = issueKey(issue, store.teams);
  const parent =
    issue.parent !== null ? store.issues.find((i) => i.number === issue.parent) : undefined;
  const team = store.teams.find((t) => t.name === issue.team);
  const project = projectName ? store.projects.find((p) => p.name === projectName) : undefined;
  const favourite = store.favourites.includes(issue.number);
  const subscribed = issue.subscribers.includes(store.me);
  const [menuOpen, setMenuOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const lastRemind = useRef(reminderRequest?.nonce ?? 0);
  const listOrder = listOrderFor(issue.number);
  const neighbours = issueNeighbours(store, issue, listOrder);
  // Stepping to the next issue keeps walking the same list.
  const step = (to: Issue | null) => {
    if (!to) return;
    if (listOrder) rememberListOrder(to.number, listOrder);
    onOpenIssue(to.number);
  };
  const lastTeam = useRef(teamRequest?.nonce ?? 0);

  useEffect(() => {
    if (!teamRequest || teamRequest.nonce === lastTeam.current) return;
    lastTeam.current = teamRequest.nonce;
    setTeamOpen(true);
  }, [teamRequest?.nonce]);

  useEffect(() => {
    if (!reminderRequest || reminderRequest.nonce === lastRemind.current) return;
    lastRemind.current = reminderRequest.nonce;
    setRemindOpen(true);
  }, [reminderRequest?.nonce]);

  useEffect(() => {
    if (!remindOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-remind-menu],[data-remind-menu-btn]")) return;
      setRemindOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [remindOpen]);

  const today = Math.floor(Date.now() / 86400000);
  const remindOptions: [string, number, string][] = [
    ["Later today", today, "today"],
    ["Tomorrow", today + 1, "tomorrow"],
    ["In a week", today + 7, "in a week"],
  ];
  /** Reminders are kept by day; this names one the way a person says it. */
  const remindDay = (day: number) =>
    day === today
      ? "today"
      : day === today + 1
        ? "tomorrow"
        : new Date(day * 86400000).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          });
  const setReminder = (day: number | null) => {
    setRemindOpen(false);
    const before = issue.remind;
    void run({ type: "SetReminder", number: issue.number, day });
    const undo = {
      label: "Undo",
      run: () => void run({ type: "SetReminder", number: issue.number, day: before }),
    };
    showToast(
      day === null
        ? "Reminder cleared"
        : `Reminder set for ${remindDay(day)}. It will be in your inbox that day.`,
      undo,
    );
  };

  useEffect(() => {
    if (!teamOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-team-menu],[data-team-menu-btn]")) return;
      setTeamOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [teamOpen]);

  /** Moving to another team keeps the issue's project only when that project
   *  belongs to the new team; otherwise the issue lands in the new team's
   *  first project, and a milestone from the old project is cleared. */
  const moveToTeam = async (name: string) => {
    setTeamOpen(false);
    if (name === issue.team) return;
    const project = store.projects.find((p) => p.name === issue.project);
    const needsProject = project !== undefined && project.team !== name;
    const fallback = store.projects.find((p) => p.team === name);
    if (needsProject && !fallback) {
      showToast(`Team ${name} has no project to hold the issue. Create one first.`);
      return;
    }
    if (needsProject) {
      const ok = await askConfirm({
        title: `Move ${key} to ${name}?`,
        body: `Its project ${project!.name} belongs to ${project!.team}, so the issue will move to ${fallback!.name}.`,
        confirmLabel: "Move issue",
      });
      if (!ok) return;
    }
    void run({
      type: "UpdateIssue",
      number: issue.number,
      patch: needsProject
        ? { team: name, project: fallback!.name, milestone: null }
        : { team: name },
    });
    const newKey = store.teams.find((t) => t.name === name)?.key ?? "ISS";
    setUi({
      tabs: snap.ui.tabs.map((t) =>
        t.kind === "issue" && t.target === String(issue.number)
          ? { ...t, title: `${newKey}-${issue.number} ${issue.title}` }
          : t,
      ),
    });
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-issue-menu],[data-issue-menu-btn]")) return;
      setMenuOpen(false);
    };
      const onKey = (e: KeyboardEvent) => {
      if (arrowMenuKeys(e, document.querySelector(".issue-menu"))) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menuOpen]);

  const copy = (text: string) => {
    void copyText(text);
    setMenuOpen(false);
  };

  const item = (label: string, keys: string, onClick: () => void, danger = false) => (
    <button
      className={danger ? "issue-menu-item danger" : "issue-menu-item"}
      onClick={onClick}
    >
      <span>{label}</span>
      {keys ? <kbd>{keys}</kbd> : null}
    </button>
  );

  return (
    <header className="header">
      <div className="header-left">
        {team ? <TeamCrumb team={team} onOpenTab={onOpenTab} /> : null}
        {team && project ? <CrumbSep /> : null}
        {project ? (
          <>
            <IconCube size={15} color={PALETTE.icon} />
            <button
              className="header-crumb"
              title={`Open ${project.name}`}
              onClick={() => openTab(projectTab(project))}
            >
              {project.name}
            </button>
          </>
        ) : null}
        {parent ? (
          <>
            <CrumbSep />
            <button className="header-crumb" onClick={() => onOpenIssue(parent.number)}>
              {issueKey(parent, store.teams)} {parent.title}
            </button>
          </>
        ) : null}
        <CrumbSep />
        <span className="header-title">
          {key} {issue.title}
        </span>
        <button
          className="header-icon"
          title={favourite ? "Remove from favourites" : "Add to favourites"}
          onClick={() =>
            void run({
              type: "SetIssueFavourite",
              number: issue.number,
              favourite: !favourite,
            })
          }
        >
          {favourite ? <IconStarFilled size={15} /> : <IconStar size={15} color={PALETTE.icon} />}
        </button>
        <div className="header-menu-wrap">
          <button
            className="header-icon"
            data-issue-menu-btn
            title="More actions"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <IconMore size={15} color={PALETTE.icon} />
          </button>
          {menuOpen ? (
            <div className="issue-menu" data-issue-menu>
              {item("Copy issue ID", "Ctrl .", () => copy(key))}
              {item("Copy issue URL", "Ctrl ⇧ ,", () => copy(issueUrl(issue, store.teams)))}
              {item("Copy issue title", "Ctrl ⇧ '", () => copy(issue.title))}
              {item("Copy git branch name", "Ctrl ⇧ .", () =>
                copy(branchName(issue, store.teams, handleOf(store))),
              )}
              {item("Save as template", "", () => {
                const base = issue.title;
                let name = base;
                let n = 2;
                while (store.templates.some((t) => t.name === name)) {
                  name = `${base} (${n})`;
                  n += 1;
                }
                void run({
                  type: "SaveTemplate",
                  name,
                  title: "",
                  description: issue.description,
                  project: issue.project,
                  team: issue.team,
                  status: statusFlavor(store, issue.status),
                  priority: issue.priority,
                  labels: issue.labels,
                  assignee: issue.assignee,
                });
                setMenuOpen(false);
              })}
              <i className="issue-menu-sep" />
              {item("Move to team…", "Ctrl ⇧ M", () => {
                setMenuOpen(false);
                setTeamOpen(true);
              })}
              {item(
                subscribed ? "Unsubscribe from issue" : "Subscribe to issue",
                "⇧ S",
                () => {
                  setMenuOpen(false);
                  void run({
                    type: "SetIssueSubscribed",
                    number: issue.number,
                    subscribed: !subscribed,
                  });
                },
              )}
              {item(
                "Delete issue",
                "Ctrl Del",
                () => {
                  setMenuOpen(false);
                  // The app asks, deletes, leaves the tab and offers Undo.
                  onDelete();
                },
                true,
              )}
            </div>
          ) : null}
        </div>
        <div className="header-menu-wrap">
          <button
            className={issue.remind !== null ? "header-icon remind-set" : "header-icon"}
            data-remind-menu-btn
            title={issue.remind !== null ? `Reminder ${remindDay(issue.remind)}` : "Remind me"}
            onClick={() => setRemindOpen((v) => !v)}
          >
            <IconBell size={15} color={issue.remind !== null ? PALETTE.accent : PALETTE.icon} />
            {issue.remind !== null ? <span>{remindDay(issue.remind)}</span> : null}
          </button>
          {remindOpen ? (
            <div className="issue-menu" data-remind-menu>
              {issue.remind !== null ? (
                <div className="issue-menu-item menu-dim">
                  Reminder {remindDay(issue.remind)}, in your inbox that day
                </div>
              ) : null}
              {remindOptions.map(([label, day, hint]) => (
                <button key={hint} className="issue-menu-item" onClick={() => setReminder(day)}>
                  <span>{label}</span>
                </button>
              ))}
              {issue.remind !== null ? (
                <button className="issue-menu-item" onClick={() => setReminder(null)}>
                  <span>Clear reminder</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="header-menu-wrap">
          <button
            className="header-icon"
            data-team-menu-btn
            title="Move to team"
            onClick={() => setTeamOpen((v) => !v)}
          >
            <IconCube size={15} color={PALETTE.icon} />
          </button>
          {teamOpen ? (
            <div className="issue-menu" data-team-menu>
              {store.teams
                .filter((t) => t.name !== issue.team)
                .map((t) => (
                  <button
                    key={t.name}
                    className="issue-menu-item"
                    onClick={() => void moveToTeam(t.name)}
                  >
                    <span>
                      {t.name} <span className="menu-dim">{t.key}</span>
                    </span>
                  </button>
                ))}
              {store.teams.length <= 1 ? (
                <div className="issue-menu-item menu-dim">There is no other team</div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="header-right">
        {neighbours.total > 0 ? (
          <span className="issue-pager">
            <span className="pager-count">
              {neighbours.index + 1} / {neighbours.total}
            </span>
            <button
              className="header-icon"
              title="Previous issue"
              disabled={!neighbours.prev}
              onClick={() => step(neighbours.prev)}
            >
              ↑
            </button>
            <button
              className="header-icon"
              title="Next issue"
              disabled={!neighbours.next}
              onClick={() => step(neighbours.next)}
            >
              ↓
            </button>
          </span>
        ) : null}
        <button
          className="round-btn"
          title="Copy issue URL"
          onClick={() => copy(issueUrl(issue, store.teams))}
        >
          <IconLink size={15} color={PALETTE.icon} />
        </button>
        <button className="round-btn" title="Copy issue ID" onClick={() => copy(key)}>
          <IconCopy size={15} color={PALETTE.icon} />
        </button>
        <button
          className="round-btn"
          title="Copy git branch name"
          onClick={() => copy(branchName(issue, store.teams, handleOf(store)))}
        >
          <IconBranch size={15} color={PALETTE.icon} />
        </button>
      </div>
    </header>
  );
}

export { formatDay };
