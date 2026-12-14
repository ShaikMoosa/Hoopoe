import { useState } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { IconPlus, IconTarget } from "./Icons";
import type { Cycle } from "../backend/types";
import "../styles/cycles.css";

const DAY_MS = 86400000;
const dayNow = () => Math.floor(Date.now() / DAY_MS);
const isoDay = (d: number) => new Date(d * DAY_MS).toISOString().slice(0, 10);
const dayFromIso = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const formatDay = (day: number) => {
  const d = new Date(day * DAY_MS);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

export const cycleState = (c: Cycle, today = dayNow()): "Closed" | "Upcoming" | "Past" | "Current" =>
  c.closed ? "Closed" : c.start > today ? "Upcoming" : c.end < today ? "Past" : "Current";

export const cycleDaysLeft = (c: Cycle, today = dayNow()): string => {
  if (c.closed) return "Closed";
  if (c.end < today) return "Ended";
  if (c.end === today) return "Ends today";
  const n = c.end - today;
  return `${n} ${n === 1 ? "day" : "days"} left`;
};

/** The cycles screen: every time box with its dates, count and state. */
export function CyclesScreen({ onOpenCycle }: { onOpenCycle: (name: string) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const today = dayNow();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [start, setStart] = useState(isoDay(today));
  const [end, setEnd] = useState(isoDay(today + 13));

  const cycles = [...store.cycles].sort((a, b) => a.start - b.start);
  const openCreate = () => {
    setName(`Sprint ${store.cycles.length + 1}`);
    setStart(isoDay(today));
    setEnd(isoDay(today + 13));
    setCreating(true);
  };
  const create = () => {
    const title = name.trim();
    if (!title || !start || !end) return;
    if (dayFromIso(end) < dayFromIso(start)) return;
    // A name already in use is refused by the core; keep the form open.
    if (store.cycles.some((c) => c.name === title)) return;
    void run({
      type: "CreateCycle",
      name: title,
      start: dayFromIso(start),
      end: dayFromIso(end),
    });
    setCreating(false);
  };
  const countOf = (cycleName: string) =>
    store.issues.filter((i) => i.cycle === cycleName && !i.deleted).length;

  return (
    <div className="cycles-screen">
      <div className="cycles-bar">
        <span className="cycles-title">Cycles</span>
        <button className="btn-primary" onClick={openCreate}>
          <IconPlus size={13} color={PALETTE.white} />
          New cycle
        </button>
      </div>
      {creating ? (
        <div className="cycle-create">
          <input
            className="cycle-input"
            aria-label="Cycle name"
            autoFocus
            placeholder="Cycle name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setCreating(false);
              }
            }}
          />
          <label className="cycle-date">
            Start
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="cycle-date">
            End
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <div className="empty-actions">
            <button
              className="btn-primary"
              disabled={!name.trim() || dayFromIso(end) < dayFromIso(start)}
              onClick={create}
            >
              Create cycle
            </button>
            <button className="btn-ghost" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {cycles.length === 0 ? (
        <div className="empty-state">
          <div className="empty-art" />
          <h2>Plan your first cycle</h2>
          <p>Commit a fortnight of work and see what is left as the cycle runs.</p>
          {creating ? null : (
            <div className="empty-actions">
              <button className="btn-primary" onClick={openCreate}>
                <IconPlus size={13} color={PALETTE.white} />
                New cycle
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="cycles-list">
          {cycles.map((c) => {
            const state = cycleState(c, today);
            return (
              <div
                className={`cycle-row${state === "Current" ? " is-current" : ""}${
                  c.closed ? " is-closed" : ""
                }`}
                key={c.name}
              >
                <button className="cycle-main" onClick={() => onOpenCycle(c.name)}>
                  <IconTarget size={15} color={state === "Current" ? PALETTE.accent : PALETTE.icon} />
                  <span className="cycle-name">{c.name}</span>
                  <span className="cycle-range">
                    {formatDay(c.start)} – {formatDay(c.end)}
                  </span>
                  <span className="cycle-count">
                    {countOf(c.name)} {countOf(c.name) === 1 ? "issue" : "issues"}
                  </span>
                  <span className="cycle-days">{cycleDaysLeft(c, today)}</span>
                  <span className={`cycle-state is-${state.toLowerCase()}`}>{state}</span>
                </button>
                <button
                  className="cycle-toggle"
                  onClick={() => void run({ type: "CloseCycle", name: c.name, closed: !c.closed })}
                >
                  {c.closed ? "Reopen" : "Close"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A cycle's completion over time: how many of its issues were done by each
 *  day from the start to today, as a descending line from full scope to the
 *  work that remains. */
export function burndown(
  issues: { status: string; events: { kind: string; day: number; to: string | null }[] }[],
  start: number,
  end: number,
  today = dayNow(),
): { day: number; remaining: number }[] {
  const done = (issue: (typeof issues)[number]) =>
    issue.status === "Done" || issue.status === "Canceled" || issue.status === "Duplicate";
  const finishedOn = (issue: (typeof issues)[number]): number | null => {
    if (!done(issue)) return null;
    // The day it reached a finished status, from its activity; an issue already
    // finished when the cycle was planned counts as done from the start.
    const last = issue.events
      .filter((e) => e.kind === "Status" && e.to && ["Done", "Canceled", "Duplicate"].includes(e.to))
      .map((e) => e.day)
      .sort((a, b) => b - a)[0];
    return last ?? start - 1;
  };
  const scope = issues.length;
  const points: { day: number; remaining: number }[] = [];
  const stop = Math.min(Math.max(today, start), end);
  for (let day = start; day <= stop; day += 1) {
    // A day's work shows up the morning after it finishes, so the line starts
    // at full scope even when something was closed on the first day.
    const completed = issues.filter((i) => {
      const at = finishedOn(i);
      return at !== null && at < day;
    }).length;
    points.push({ day, remaining: scope - completed });
  }
  return points;
}

/** One cycle: its dates and state, scope and completion, and a burndown. */
export function CyclePage({
  cycle,
  onCloseCycle,
}: {
  cycle: Cycle;
  onCloseCycle: (closed: boolean) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const today = dayNow();
  const issues = store.issues.filter((i) => i.cycle === cycle.name && !i.deleted);
  const completed = issues.filter(
    (i) => i.status === "Done" || i.status === "Canceled" || i.status === "Duplicate",
  ).length;
  const scope = issues.length;
  const pct = scope === 0 ? 0 : Math.round((completed / scope) * 100);
  const state = cycleState(cycle, today);
  const points = burndown(issues, cycle.start, cycle.end, today);
  const width = 520;
  const height = 140;
  const max = Math.max(scope, 1);
  const stepX = points.length > 1 ? width / (points.length - 1) : width;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${(i * stepX).toFixed(1)} ${(height - (p.remaining / max) * height).toFixed(1)}`)
    .join(" ");

  return (
    <div className="cycle-page">
      <div className="cycle-page-head">
        <IconTarget size={16} color={PALETTE.accent} />
        <span className="cycle-page-name">{cycle.name}</span>
        <span className="cycle-range">
          {formatDay(cycle.start)} – {formatDay(cycle.end)}
        </span>
        <span className={`cycle-state is-${state.toLowerCase()}`}>{state}</span>
        <button
          className="btn-ghost"
          onClick={() => onCloseCycle(!cycle.closed)}
        >
          {cycle.closed ? "Reopen cycle" : "Close cycle"}
        </button>
      </div>

      <div className="cycle-stats">
        <div className="cycle-stat">
          <span className="cycle-stat-label">Scope</span>
          <span className="cycle-stat-value">{scope}</span>
        </div>
        <div className="cycle-stat">
          <span className="cycle-stat-label">Completed</span>
          <span className="cycle-stat-value">
            {completed} <span className="cycle-stat-pct">{pct}%</span>
          </span>
        </div>
      </div>
      <div className="cycle-progress" aria-hidden>
        <span style={{ width: `${pct}%` }} />
      </div>

      {scope > 0 ? (
        <svg
          className="cycle-chart"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Burndown: ${scope} issues at the start, ${scope - completed} remaining`}
        >
          <line x1="0" y1="0" x2="0" y2={height} className="cycle-axis" />
          <line x1="0" y1={height} x2={width} y2={height} className="cycle-axis" />
          <path d={path} className="cycle-line" fill="none" />
        </svg>
      ) : (
        <p className="cycle-empty">No issues in this cycle yet.</p>
      )}
    </div>
  );
}
