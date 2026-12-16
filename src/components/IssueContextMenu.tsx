import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { create } from "zustand";
import { useApp } from "../store";
import { copyText } from "../clipboard";
import { showToast } from "../feedback";
import { arrowMenuKeys } from "../menus";
import { issueKey, issueMarkdown, issueUrl, orderedStates, sameStatus, PRIORITY_LABEL, PRIORITY_ORDER } from "../selectors";
import type { Command, Issue, Priority } from "../backend/types";
import "../styles/context.css";

/** Which issue was right-clicked, and where. */
export const useIssueMenu = create<{
  at: { number: number; x: number; y: number } | null;
  open: (number: number, x: number, y: number) => void;
  close: () => void;
}>((set) => ({
  at: null,
  open: (number, x, y) => set({ at: { number, x, y } }),
  close: () => set({ at: null }),
}));

/** The handler a row or card puts on onContextMenu. */
export const openIssueMenu = (number: number) => (e: React.MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
  useIssueMenu.getState().open(number, e.clientX, e.clientY);
};

interface Option {
  label: string;
  on?: boolean;
  run: () => void;
}

interface Entry {
  label: string;
  keys?: string;
  /** The single key that picks this entry while the menu is open. */
  letter?: string;
  options?: Option[];
  run?: () => void;
  danger?: boolean;
  /** Draws a rule above the entry. */
  gap?: boolean;
}

export function IssueContextMenu({
  onOpenIssue,
  onDelete,
}: {
  onOpenIssue: (issue: Issue) => void;
  onDelete: (issue: Issue) => void;
}): JSX.Element | null {
  const at = useIssueMenu((s) => s.at);
  const close = useIssueMenu((s) => s.close);
  const snap = useApp((s) => s.snap);
  const run = useApp((s) => s.run);
  const [sub, setSub] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0, flip: false });
  const entriesRef = useRef<Entry[]>([]);

  useEffect(() => setSub(null), [at]);

  // The menu stays inside the window, and its submenus open to the side with room.
  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!at || !node) return;
    const { offsetWidth: w, offsetHeight: h } = node;
    const left = Math.max(8, Math.min(at.x, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(at.y, window.innerHeight - h - 8));
    setPos({ left, top, flip: left + w * 2 > window.innerWidth });
    node.focus();
  }, [at]);

  useEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const panel = root.querySelector(".ctx-sub");
      if (arrowMenuKeys(e, panel ?? root)) return;
      if (e.key === "Escape" || (e.key === "ArrowLeft" && panel)) {
        e.preventDefault();
        e.stopPropagation();
        if (panel) setSub(null);
        else close();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight") {
        const label = (document.activeElement as HTMLElement | null)?.dataset.sub;
        if (label) {
          e.preventDefault();
          setSub(label);
        }
        return;
      }
      const typed = (e.shiftKey ? "Shift " : "") + e.key.toUpperCase();
      const entry = entriesRef.current.find((x) => x.letter === typed);
      // Every letter stops here, so none reaches the list behind the menu.
      if (e.key.length === 1) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (!entry) return;
      if (entry.options) setSub(entry.label);
      else {
        entry.run?.();
        close();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [at, close]);

  if (!at || !snap) return null;
  const { store } = snap;
  const issue = store.issues.find((i) => i.number === at.number && !i.deleted);
  if (!issue) return null;
  const key = issueKey(issue, store.teams);
  const update = (patch: Partial<Issue>) =>
    void run({ type: "UpdateIssue", number: issue.number, patch });
  const copy = (text: string, what: string) => {
    void copyText(text);
    showToast(`Copied ${what}`);
  };
  const today = Math.floor(Date.now() / 86400000);
  const favourite = store.favourites.includes(issue.number);
  const subscribed = issue.subscribers.includes(store.me);
  const days: [string, number][] = [
    ["Today", today],
    ["Tomorrow", today + 1],
    ["In a week", today + 7],
  ];
  const duplicate: Command = {
    type: "CreateIssue",
    title: `${issue.title} (copy)`,
    description: issue.description,
    project: issue.project,
    team: issue.team,
    status: issue.status,
    priority: issue.priority,
    labels: issue.labels,
    parent: issue.parent,
    assignee: issue.assignee,
  };

  const entries: Entry[] = [
    {
      label: "Status",
      keys: "S",
      letter: "S",
      options: orderedStates(store).map(({ name }) => ({
        label: name,
        on: sameStatus(name, issue.status),
        run: () => update({ status: name }),
      })),
    },
    {
      label: "Priority",
      keys: "P",
      letter: "P",
      options: PRIORITY_ORDER.map((p: Priority) => ({
        label: PRIORITY_LABEL[p],
        on: p === issue.priority,
        run: () => update({ priority: p }),
      })),
    },
    {
      label: "Assignee",
      keys: "A",
      letter: "A",
      options: [
        { label: "No assignee", on: issue.assignee === null, run: () => update({ assignee: null }) },
        ...store.members.map((m) => ({
          label: m.name,
          on: m.name === issue.assignee,
          run: () => update({ assignee: m.name }),
        })),
      ],
    },
    {
      label: "Due date",
      keys: "Shift D",
      letter: "Shift D",
      options: [
        ...days.map(([label, day]) => ({ label, on: issue.due === day, run: () => update({ due: day }) })),
        { label: "No due date", on: issue.due === null, run: () => update({ due: null }) },
      ],
    },
    {
      label: "Labels",
      keys: "L",
      letter: "L",
      options: store.labels.map((l) => ({
        label: l.name,
        on: issue.labels.includes(l.name),
        run: () =>
          update({
            labels: issue.labels.includes(l.name)
              ? issue.labels.filter((n) => n !== l.name)
              : [...issue.labels, l.name],
          }),
      })),
    },
    {
      label: "Project",
      keys: "Shift P",
      letter: "Shift P",
      options: store.projects
        .filter((p) => !p.archived && p.team === issue.team)
        .map((p) => ({
          label: p.name,
          on: p.name === issue.project,
          run: () => update({ project: p.name, milestone: null }),
        })),
    },
    {
      label: "Cycle",
      options: [
        { label: "No cycle", on: issue.cycle === null, run: () => update({ cycle: null }) },
        ...store.cycles.map((c) => ({
          label: c.name,
          on: c.name === issue.cycle,
          run: () => update({ cycle: c.name }),
        })),
      ],
    },
    { label: "Open", gap: true, run: () => onOpenIssue(issue) },
    {
      label: "Copy",
      options: [
        { label: "Copy ID", run: () => copy(key, key) },
        { label: "Copy title", run: () => copy(issue.title, "the title") },
        { label: "Copy link", run: () => copy(issueUrl(issue, store.teams), "the link") },
        { label: "Copy as Markdown", run: () => copy(issueMarkdown(issue, store), "Markdown") },
      ],
    },
    { label: "Make a copy", run: () => void run(duplicate) },
    {
      label: favourite ? "Remove from favourites" : "Add to favourites",
      keys: "Alt F",
      gap: true,
      run: () =>
        void run({ type: "SetIssueFavourite", number: issue.number, favourite: !favourite }),
    },
    {
      label: subscribed ? "Unsubscribe" : "Subscribe",
      keys: "Shift S",
      letter: "Shift S",
      run: () =>
        void run({
          type: "SetIssueSubscribers",
          number: issue.number,
          subscribers: subscribed
            ? issue.subscribers.filter((n) => n !== store.me)
            : [...issue.subscribers, store.me],
        }),
    },
    {
      label: "Remind me",
      options: [
        ...days.map(([label, day]) => ({
          label,
          on: issue.remind === day,
          run: () => void run({ type: "SetReminder", number: issue.number, day }),
        })),
        {
          label: "No reminder",
          on: issue.remind === null,
          run: () => void run({ type: "SetReminder", number: issue.number, day: null }),
        },
      ],
    },
    { label: "Delete", keys: "Ctrl Delete", danger: true, gap: true, run: () => onDelete(issue) },
  ];
  entriesRef.current = entries;
  const opened = entries.find((e) => e.label === sub);

  return (
    <div
      ref={rootRef}
      className="ctx-menu"
      role="menu"
      aria-label={`Actions for ${key}`}
      tabIndex={-1}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries.map((entry) => (
        <div key={entry.label} className={entry.gap ? "ctx-row gap" : "ctx-row"}>
          <button
            role="menuitem"
            className={`ctx-item${entry.danger ? " danger" : ""}${entry.label === sub ? " on" : ""}`}
            data-sub={entry.options ? entry.label : undefined}
            aria-haspopup={entry.options ? "menu" : undefined}
            onMouseEnter={() => setSub(entry.options ? entry.label : null)}
            onClick={() => {
              if (entry.options) return setSub(entry.label);
              entry.run?.();
              close();
            }}
          >
            <span>{entry.label}</span>
            {entry.keys ? <kbd>{entry.keys}</kbd> : null}
            {entry.options ? <i aria-hidden="true">›</i> : null}
          </button>
          {opened === entry ? (
            <div className={`ctx-sub${pos.flip ? " left" : ""}`} role="menu">
              {entry.options!.map((option) => (
                <button
                  key={option.label}
                  role="menuitem"
                  className={option.on ? "ctx-item checked" : "ctx-item"}
                  onClick={() => {
                    option.run();
                    close();
                  }}
                >
                  <span>{option.label}</span>
                  {option.on ? <i aria-hidden="true">✓</i> : null}
                </button>
              ))}
              {entry.options!.length === 0 ? <span className="ctx-empty">Nothing to pick</span> : null}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
