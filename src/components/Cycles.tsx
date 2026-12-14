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
