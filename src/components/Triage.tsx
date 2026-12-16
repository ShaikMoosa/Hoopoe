import { useEffect, useState } from "react";
import { useApp } from "../store";
import { isOverlayOpen, isTyping } from "../keyboard";
import { IssuePicker } from "./Picker";
import { draftPreview, issueKey, triageIssues } from "../selectors";
import { PALETTE } from "../palette";
import type { Draft } from "../backend/types";
import { IconCheck, IconClose, IconInbox, StatusIcon } from "./Icons";
import "../styles/library.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (day: number) => {
  const d = new Date(day * 86400000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

const SNOOZE: [string, number][] = [
  ["Tomorrow", 1],
  ["In a week", 7],
  ["In a month", 30],
];

/** Issues waiting in triage: accept, decline, mark as duplicate, snooze or
 *  move. 1, 2, 3 and H act on the selected row. */
export function TriageScreen({ onOpenIssue }: { onOpenIssue: (n: number) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const waiting = triageIssues(store.issues);

  const accept = (n: number) =>
    void run({ type: "UpdateIssue", number: n, patch: { triage: false, status: "Todo" } });
  const decline = (n: number) =>
    void run({ type: "UpdateIssue", number: n, patch: { triage: false, status: "Canceled" } });
  const [cursor, setCursor] = useState(0);
  /** The issue the duplicate picker or the snooze menu is open for. */
  const [duplicating, setDuplicating] = useState<number | null>(null);
  const [snoozing, setSnoozing] = useState<number | null>(null);
  const at = Math.min(cursor, Math.max(0, waiting.length - 1));
  const current = waiting[at]?.number;
  const snooze = (n: number, days: number) => {
    setSnoozing(null);
    const until = Math.floor(Date.now() / 86400000) + days;
    void run({ type: "UpdateIssue", number: n, patch: { snoozed_until: until } });
  };
  const markDuplicate = async (n: number, other: number) => {
    setDuplicating(null);
    await run({ type: "AddRelation", number: n, kind: "DuplicateOf", other });
    await run({ type: "UpdateIssue", number: n, patch: { triage: false } });
  };

  // Capture, so the digits are triage's before they are the sidebar's.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || isOverlayOpen()) return;
      if (duplicating !== null || current === undefined) return;
      const key = e.key.toLowerCase();
      const actions: Record<string, () => void> = {
        "1": () => accept(current),
        "2": () => decline(current),
        "3": () => setDuplicating(current),
        h: () => setSnoozing(current),
        j: () => setCursor(Math.min(waiting.length - 1, at + 1)),
        arrowdown: () => setCursor(Math.min(waiting.length - 1, at + 1)),
        k: () => setCursor(Math.max(0, at - 1)),
        arrowup: () => setCursor(Math.max(0, at - 1)),
        escape: () => setSnoozing(null),
      };
      const action = actions[key];
      if (!action || (key === "escape" && snoozing === null)) return;
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const move = (n: number, team: string) => {
    const issue = store.issues.find((i) => i.number === n);
    const current = store.projects.find((p) => p.name === issue?.project);
    // The project has to belong to the team it moves to.
    const project =
      current && current.team === team
        ? current.name
        : store.projects.find((p) => p.team === team && !p.archived)?.name;
    void run({
      type: "UpdateIssue",
      number: n,
      patch: { triage: false, team, ...(project ? { project } : {}) },
    });
  };

  return (
    <div className="triage-screen">
      {waiting.length === 0 ? (
        <div className="empty-state">
          <div className="empty-art" />
          <h2>Nothing to triage</h2>
          <p>New issues sent to triage wait here until someone accepts them.</p>
        </div>
      ) : (
        <div className="triage-list">
          <div className="triage-head">
            <IconInbox size={15} color={PALETTE.icon} />
            <span>
              {waiting.length} {waiting.length === 1 ? "issue" : "issues"} waiting
            </span>
          </div>
          {waiting.map((issue, index) => (
            <div
              className={index === at ? "triage-row is-cursor" : "triage-row"}
              key={issue.number}
              onMouseEnter={() => setCursor(index)}
            >
              <StatusIcon status={issue.status} size={14} />
              <button className="triage-main" onClick={() => onOpenIssue(issue.number)}>
                <span className="triage-key">{issueKey(issue, store.teams)}</span>
                <span className="triage-title">{issue.title}</span>
                <span className="triage-project">{issue.project}</span>
              </button>
              <span className="triage-actions">
                <select
                  aria-label={`Move ${issueKey(issue, store.teams)} to a team`}
                  value=""
                  onChange={(e) => e.target.value && move(issue.number, e.target.value)}
                >
                  <option value="">Move to...</option>
                  {store.teams.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button className="triage-accept" title="Accept into its team (1)" onClick={() => accept(issue.number)}>
                  <IconCheck size={12} color={PALETTE.success} />
                  Accept
                </button>
                <button className="triage-decline" title="Decline this issue (2)" onClick={() => decline(issue.number)}>
                  <IconClose size={12} color={PALETTE.danger} />
                  Decline
                </button>
                <button className="triage-decline" title="Mark as duplicate (3)" onClick={() => setDuplicating(issue.number)}>
                  Duplicate
                </button>
                <button
                  className="triage-decline"
                  title="Snooze (H)"
                  aria-expanded={snoozing === issue.number}
                  onClick={() => setSnoozing((n) => (n === issue.number ? null : issue.number))}
                >
                  Snooze
                </button>
                {snoozing === issue.number
                  ? SNOOZE.map(([label, days]) => (
                      <button className="triage-accept" key={label} onClick={() => snooze(issue.number, days)}>
                        {label}
                      </button>
                    ))
                  : null}
              </span>
            </div>
          ))}
        </div>
      )}
      <IssuePicker
        open={duplicating !== null}
        title="Mark as duplicate of"
        exclude={duplicating === null ? [] : [duplicating]}
        onClose={() => setDuplicating(null)}
        onPick={(other) => duplicating !== null && void markDuplicate(duplicating, other.number)}
      />
    </div>
  );
}

/** Composers that were closed before filing, kept as drafts. */
export function DraftsScreen({
  onFinish,
  onOpenIssue,
}: {
  onFinish: (draft: Draft) => void;
  onOpenIssue: (n: number) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const drafts = store.drafts.slice().sort((a, b) => b.day - a.day || b.id - a.id);

  return (
    <div className="triage-screen">
      {drafts.length === 0 ? (
        <div className="empty-state">
          <div className="empty-art" />
          <h2>No drafts</h2>
          <p>A composer you close before filing is kept here.</p>
        </div>
      ) : (
        <div className="triage-list">
          <div className="triage-head">
            <IconInbox size={15} color={PALETTE.icon} />
            <span>
              {drafts.length} {drafts.length === 1 ? "draft" : "drafts"}
            </span>
          </div>
          {drafts.map((draft) => (
            <div className="draft-row" key={draft.id}>
              <button className="triage-main" onClick={() => onFinish(draft)}>
                <span className="triage-title">{draft.title || "Untitled draft"}</span>
                <span className="draft-preview">{draftPreview(draft)}</span>
                <span className="triage-project">
                  {draft.team || "No team"} · {shortDay(draft.day)}
                </span>
              </button>
              {draft.parent !== null ? (
                <button
                  className="draft-parent"
                  title="Open the parent issue"
                  onClick={() => onOpenIssue(draft.parent!)}
                >
                  Parent
                </button>
              ) : null}
              <span className="triage-actions">
                <button className="triage-accept" onClick={() => onFinish(draft)}>
                  <IconCheck size={12} color={PALETTE.success} />
                  Finish
                </button>
                <button
                  className="triage-decline"
                  onClick={() => void run({ type: "DeleteDraft", id: draft.id })}
                >
                  <IconClose size={12} color={PALETTE.danger} />
                  Discard
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
