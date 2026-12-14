import { useApp } from "../store";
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

/** Issues waiting in triage: accept, move to a team or decline. */
export function TriageScreen({ onOpenIssue }: { onOpenIssue: (n: number) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const waiting = triageIssues(store.issues);

  const accept = (n: number) =>
    void run({ type: "UpdateIssue", number: n, patch: { triage: false, status: "Todo" } });
  const decline = (n: number) =>
    void run({ type: "UpdateIssue", number: n, patch: { triage: false, status: "Canceled" } });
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
          {waiting.map((issue) => (
            <div className="triage-row" key={issue.number}>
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
                <button className="triage-accept" title="Accept into its team" onClick={() => accept(issue.number)}>
                  <IconCheck size={12} color={PALETTE.success} />
                  Accept
                </button>
                <button className="triage-decline" title="Decline this issue" onClick={() => decline(issue.number)}>
                  <IconClose size={12} color={PALETTE.danger} />
                  Decline
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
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
