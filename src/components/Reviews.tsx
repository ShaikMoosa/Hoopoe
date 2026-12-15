import { useState } from "react";
import { useApp } from "../store";
import { issueKey, reviewEntries, REVIEW_GROUPS, visibleIssues } from "../selectors";
import { PALETTE } from "../palette";
import { IconBranch, StatusIcon } from "./Icons";
import "../styles/library.css";

const age = (day: number) => {
  const days = Math.max(0, Math.floor(Date.now() / 86400000) - day);
  return days < 30 ? `${days}d` : `${Math.round(days / 30)}mo`;
};

/** Pull-request links read as reviews: To review and Created, grouped as
 *  ready to merge, draft and merged. */
export function ReviewsScreen({ onOpenIssue }: { onOpenIssue: (n: number) => void }) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const [tab, setTab] = useState<"review" | "created">("review");
  const visible = visibleIssues(store);
  const states = store.workflow_states;
  const entries = reviewEntries(visible, tab, store.me, states);
  const reviewCount = reviewEntries(visible, "review", store.me, states).length;
  const createdCount = reviewEntries(visible, "created", store.me, states).length;

  return (
    <div className="reviews-screen">
      <div className="reviews-list">
        <div className="screen-bar">
          <div className="screen-tabs">
            <button
              className={`screen-tab${tab === "review" ? " on" : ""}`}
              onClick={() => setTab("review")}
            >
              To review
            </button>
            <button
              className={`screen-tab${tab === "created" ? " on" : ""}`}
              onClick={() => setTab("created")}
            >
              Created <span className="tab-count">{createdCount}</span>
            </button>
          </div>
        </div>
        {REVIEW_GROUPS.map((group) => {
          const rows = entries.filter((e) => e.group === group);
          return (
            <section className="review-group" key={group}>
              <div className="review-group-head">
                <span className="review-caret">▾</span>
                <span>{group}</span>
                <span className="review-count">{rows.length}</span>
              </div>
              {rows.map(({ issue, link }) => (
                <button
                  className="review-row"
                  key={`${issue.number}-${link.label}`}
                  onClick={() => onOpenIssue(issue.number)}
                >
                  <IconBranch size={14} color={PALETTE.icon} />
                  <span className="review-title">{link.label}</span>
                  <span className="review-issue">
                    {issueKey(issue, store.teams)} {issue.title}
                  </span>
                  <StatusIcon status={issue.status} size={13} />
                  <span className="review-age">{age(issue.updated)}</span>
                </button>
              ))}
            </section>
          );
        })}
        {entries.length === 0 ? (
          <div className="docs-blank reviews-blank">
            <p>No pull requests here yet. Link one from an issue to see it here.</p>
          </div>
        ) : null}
      </div>
      <div className="reviews-detail">
        <span className="reviews-art" />
        <span className="reviews-count">
          {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
        </span>
      </div>
    </div>
  );
}
