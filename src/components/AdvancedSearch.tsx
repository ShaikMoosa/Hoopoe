import { useEffect, useMemo, useRef, useState } from "react";
import { PALETTE } from "../palette";
import type { JSX } from "react";
import { useApp } from "../store";
import { issueKey, visibleIssues } from "../selectors";
import type { Issue, Project, SavedView, Status } from "../backend/types";
import { IconCube, IconSearch, IconViews, StatusIcon } from "./Icons";
import "../styles/advanced.css";

const DAY_MS = 86400000;
const today = () => Math.floor(Date.now() / DAY_MS);
const STATUSES: Status[] = [
  "Backlog",
  "Todo",
  "InProgress",
  "InReview",
  "Done",
  "Canceled",
  "Duplicate",
];

type Row =
  | { key: string; kind: "issue"; issue: Issue }
  | { key: string; kind: "project"; project: Project }
  | { key: string; kind: "view"; view: SavedView };

/** Advanced search: one query, narrowed by team, project, status, assignee,
 *  label and due date. The reference screen was never captured, so the layout
 *  follows the command menu and the results are grouped by kind. */
export function AdvancedSearch({
  open,
  initialQuery,
  onClose,
}: {
  open: boolean;
  initialQuery: string;
  onClose: () => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const openTab = useApp((s) => s.openTab);
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("");
  const [project, setProject] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [assignee, setAssignee] = useState("");
  const [label, setLabel] = useState("");
  const [due, setDue] = useState<"Any" | "Today" | "Next 7 days" | "Overdue">("Any");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setIndex(0);
    inputRef.current?.focus();
  }, [open, initialQuery]);

  const rows = useMemo<Row[]>(() => {
    if (!snap) return [];
    const { store } = snap;
    const q = query.trim().toLowerCase();
    const now = today();
    const issues = visibleIssues(store).filter((i) => {
      if (team && i.team !== team) return false;
      if (project && i.project !== project) return false;
      if (status && i.status !== status) return false;
      if (assignee === "Unassigned" ? i.assignee !== null : assignee && i.assignee !== assignee) {
        return false;
      }
      if (label && !i.labels.includes(label)) return false;
      if (due !== "Any") {
        if (i.due === null) return false;
        if (due === "Today" && i.due !== now) return false;
        if (due === "Next 7 days" && (i.due < now || i.due > now + 7)) return false;
        if (due === "Overdue" && (i.due >= now || i.status === "Done")) return false;
      }
      if (q) {
        const haystack = `${issueKey(i, store.teams)} ${i.title} ${i.description}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    const projects = store.projects.filter((p) => {
      if (team && p.team !== team) return false;
      if (project && p.name !== project) return false;
      return q === "" || p.name.toLowerCase().includes(q);
    });
    const views = store.views.filter((v) => {
      if (project && v.project !== project) return false;
      return q === "" || v.name.toLowerCase().includes(q);
    });
    return [
      ...projects.map<Row>((p) => ({ key: `project:${p.name}`, kind: "project", project: p })),
      ...issues.map<Row>((i) => ({ key: `issue:${i.number}`, kind: "issue", issue: i })),
      ...views.map<Row>((v) => ({ key: `view:${v.name}`, kind: "view", view: v })),
    ].slice(0, 60);
  }, [snap, query, team, project, status, assignee, label, due]);

  const active = rows.length > 0 ? Math.min(index, rows.length - 1) : 0;

  const openRow = (row: Row | undefined) => {
    if (!row) return;
    if (row.kind === "issue") {
      const key = issueKey(row.issue, snap!.store.teams);
      openTab({
        id: `issue:${row.issue.number}`,
        kind: "issue",
        team: row.issue.team,
        target: String(row.issue.number),
        view: null,
        title: `${key} ${row.issue.title}`,
      });
    } else if (row.kind === "project") {
      openTab({
        id: `project:${row.project.name}`,
        kind: "project",
        team: row.project.team,
        target: row.project.name,
        view: "overview",
        title: row.project.name,
      });
    } else {
      openTab({
        id: `view:${row.view.name}`,
        kind: "view",
        team: null,
        target: row.view.name,
        view: null,
        title: row.view.name,
      });
    }
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (
        (e.target as HTMLElement | null)?.tagName === "SELECT" ||
        (e.target as HTMLElement | null)?.tagName === "BUTTON"
      ) {
        // A select or a row button answers its own keys.
        return;
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => (rows.length > 0 ? (i + 1) % rows.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => (rows.length > 0 ? (i - 1 + rows.length) % rows.length : 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        openRow(rows[active]);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows, active, onClose]);

  if (!open || !snap) return null;
  const { store } = snap;

  const group = (title: string, kind: Row["kind"]) => {
    const start = rows.findIndex((r) => r.kind === kind);
    if (start < 0) return null;
    return (
      <div className="adv-group" key={kind}>
        <div className="adv-heading">{title}</div>
        {rows.map((row, i) =>
          row.kind !== kind ? null : (
            <button
              key={row.key}
              className={`adv-row${i === active ? " is-on" : ""}`}
              onMouseMove={() => setIndex(i)}
              onClick={() => openRow(row)}
            >
              {row.kind === "issue" ? (
                <>
                  <StatusIcon status={row.issue.status} size={14} />
                  <span className="adv-id">{issueKey(row.issue, store.teams)}</span>
                  <span className="adv-label">{row.issue.title}</span>
                  <span className="adv-suffix">{row.issue.project}</span>
                </>
              ) : row.kind === "project" ? (
                <>
                  <IconCube size={14} color={PALETTE.icon} />
                  <span className="adv-label">{row.project.name}</span>
                  <span className="adv-suffix">{row.project.team}</span>
                </>
              ) : (
                <>
                  <IconViews size={14} color={PALETTE.icon} />
                  <span className="adv-label">{row.view.name}</span>
                  <span className="adv-suffix">{row.view.project ?? "Issues"}</span>
                </>
              )}
            </button>
          ),
        )}
      </div>
    );
  };

  return (
    <div className="adv-backdrop" onMouseDown={onClose}>
      <div
        className="adv-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Advanced search"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="adv-search">
          <IconSearch size={15} color={PALETTE.icon} />
          <input
            ref={inputRef}
            className="adv-input"
            aria-label="Search"
            placeholder="Search issues, projects and views..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="adv-kbd">Esc</kbd>
        </div>
        <div className="adv-filters">
          <select aria-label="Team" value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">Any team</option>
            {store.teams.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
          <select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Any project</option>
            {store.projects
              .filter((p) => !p.archived)
              .map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as Status | "")}
          >
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            aria-label="Assignee"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">Any assignee</option>
            <option value="Unassigned">Unassigned</option>
            {store.members.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
          <select aria-label="Label" value={label} onChange={(e) => setLabel(e.target.value)}>
            <option value="">Any label</option>
            {store.labels.map((l) => (
              <option key={l.name} value={l.name}>
                {l.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Due"
            value={due}
            onChange={(e) => setDue(e.target.value as typeof due)}
          >
            {["Any", "Today", "Next 7 days", "Overdue"].map((d) => (
              <option key={d} value={d}>
                {d === "Any" ? "Any due date" : d}
              </option>
            ))}
          </select>
        </div>
        <div className="adv-results">
          {rows.length === 0 ? (
            <p className="adv-empty">Nothing matches that search.</p>
          ) : (
            <>
              {group("Projects", "project")}
              {group("Issues", "issue")}
              {group("Views", "view")}
            </>
          )}
        </div>
        <div className="adv-footer">
          <span>
            <kbd className="adv-kbd">↑</kbd>
            <kbd className="adv-kbd">↓</kbd> move
          </span>
          <span>
            <kbd className="adv-kbd">Enter</kbd> open
          </span>
          <span>
            <kbd className="adv-kbd">Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}
