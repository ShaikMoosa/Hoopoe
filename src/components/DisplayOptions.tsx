import { useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { displayFor, useApp, viewKind } from "../store";
import type { DisplayOptions } from "../backend/types";
import "../styles/display-options.css";

/* Grouping choices as drawn in reference/28b-grouping-options.png, top to
   bottom. The opened menu also offers "No grouping" above "Status". */
const GROUPINGS = [
  "No grouping",
  "Status",
  "Status type",
  "Assignee",
  "Agent",
  "Project",
  "Priority",
  "Label",
];

/* The captures never open these three selects, so only their current values
   are confirmed ("Priority", "All", "Show matching"); the rest of each list is
   a guess. */
const ORDERINGS = ["Manual", "Priority", "Created", "Updated", "Due date"];
const COMPLETED = ["All", "Hidden", "Past week", "Past month"];
const NESTED = ["Show matching", "Show all", "Hide"];

/** Chip order and wrapping, measured from 28-display-options.png. */
const PROPERTIES = [
  "ID",
  "Status",
  "Assignee",
  "Creator",
  "Priority",
  "Project",
  "Due date",
  "Milestone",
  "Labels",
  "Links",
  "Time in status",
  "Created",
  "Updated",
  "Pull requests",
];

/* ---------- icons ----------
   Icons.tsx has no match for these: its list icon carries bullets, its board
   icon has three columns, and its sort arrows point the other way round. Each
   glyph below is drawn on a 14 x 14 box from the measured ink. */

function IconRows() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path
        d="M0 1.5h14M0 5h14M0 8.5h14M0 12h14"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function IconColumns() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
      <rect x="1" y="1" width="5" height="3" rx="0.7" />
      <rect x="8" y="1" width="5" height="3" rx="0.7" />
      <rect x="1" y="5" width="5" height="4" rx="0.7" />
      <rect x="8" y="5" width="5" height="4" rx="0.7" />
      <rect x="1" y="10" width="5" height="3" rx="0.7" />
      <rect x="8" y="10" width="5" height="3" rx="0.7" />
    </svg>
  );
}

/** Up arrow on the left, down arrow on the right. */
function IconGrouping() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 1.5v8M2 4l2.5-2.5L7 4" />
        <path d="M10.5 3.5v9M8 10l2.5 2.5L13 10" />
      </g>
    </svg>
  );
}

/** Up arrow with three lines of falling length. */
function IconOrdering() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 1.5v11M2 3.5l2.5-2 2.5 2" />
        <path d="M6 6.5h8M6 9h5M6 11.5h2.5" />
      </g>
    </svg>
  );
}

function IconChevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M1 4.5l5 4 5-4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M1.5 5.5L5 8.5 9 2.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ---------- pieces ---------- */

function Row({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="dop-row">
      <span className="dop-label">{label}</span>
      <span className="dop-row-end">
        {icon ? <span className="dop-row-icon">{icon}</span> : null}
        {children}
      </span>
    </div>
  );
}

function Select({
  name,
  value,
  choices,
  open,
  onToggle,
  onPick,
}: {
  name: string;
  value: string;
  choices: string[];
  open: boolean;
  onToggle: () => void;
  onPick: (value: string) => void;
}) {
  return (
    <span className="dop-select" data-dop-select={name}>
      <button
        type="button"
        className="dop-select-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="dop-select-value">{value}</span>
        <span className="dop-select-chevron">
          <IconChevron />
        </span>
      </button>
      {open ? (
        <div className="dop-menu" role="listbox">
          {choices.map((choice) => (
            <button
              key={choice}
              type="button"
              role="option"
              aria-selected={choice === value}
              className="dop-menu-item"
              onClick={() => onPick(choice)}
            >
              <span className="dop-menu-label">{choice}</span>
              {choice === value ? (
                <span className="dop-menu-check">
                  <IconCheck />
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="dop-toggle"
      aria-pressed={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <span className="dop-toggle-knob" />
    </button>
  );
}

/* ---------- popover ---------- */

export function DisplayOptionsPopover({
  open,
  viewKey,
  onClose,
  onChange,
}: {
  open: boolean;
  viewKey: string;
  onClose: () => void;
  onChange: (options: DisplayOptions) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const resetDisplay = useApp((s) => s.resetDisplay);
  const setDisplayDefault = useApp((s) => s.setDisplayDefault);
  const options = displayFor(snap, viewKey);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) setOpenMenu(null);
  }, [open]);

  /* Escape closes an open select first and only then the popover, so the
     window-level handler in App.tsx must not see the first one. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openMenu) {
        setOpenMenu(null);
        e.stopPropagation();
      } else {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, openMenu, onClose]);

  /* A click anywhere outside the open select closes it; a click outside the
     popover itself closes the popover. */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const root = rootRef.current;
      const node = e.target as Node | null;
      if (!root || !node) return;
      if (!root.contains(node)) {
        const button = (node as Element).closest?.("[data-dop-trigger]");
        if (button) return;
        onClose();
        return;
      }
      if (!openMenu) return;
      const select = root.querySelector(`[data-dop-select="${openMenu}"]`);
      if (select && select.contains(node)) return;
      setOpenMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, openMenu, onClose]);

  if (!open) return null;

  const board = options.layout === "board";
  const update = (patch: Partial<DisplayOptions>) => onChange({ ...options, ...patch });
  const select = (name: string) => ({
    open: openMenu === name,
    onToggle: () => setOpenMenu(openMenu === name ? null : name),
  });
  const pick = (name: string, field: "group" | "subGroup" | "order" | "completed" | "nested") => ({
    ...select(name),
    onPick: (value: string) => {
      update({ [field]: value });
      setOpenMenu(null);
    },
  });
  const toggleProperty = (name: string) => {
    const next = [...options.properties];
    const at = next.indexOf(name);
    if (at >= 0) next.splice(at, 1);
    else next.push(name);
    update({ properties: next });
  };

  return (
    <div
      className={`dop${board ? " is-board" : ""}`}
      ref={rootRef}
      role="dialog"
      aria-label="Display options"
    >
      <div className="dop-seg" role="group" aria-label="Layout">
        <button
          type="button"
          className={`dop-seg-item${board ? "" : " is-on"}`}
          aria-pressed={!board}
          onClick={() => update({ layout: "list" })}
        >
          <IconRows />
          <span>List</span>
        </button>
        <button
          type="button"
          className={`dop-seg-item${board ? " is-on" : ""}`}
          aria-pressed={board}
          onClick={() => update({ layout: "board" })}
        >
          <IconColumns />
          <span>Board</span>
        </button>
      </div>

      <div className="dop-group">
        <Row label={board ? "Columns" : "Grouping"} icon={<IconGrouping />}>
          <Select
            name="group"
            value={options.group}
            choices={GROUPINGS}
            {...pick("group", "group")}
          />
        </Row>
        <Row label={board ? "Rows" : "Sub-grouping"}>
          <Select
            name="subGroup"
            value={options.subGroup}
            choices={GROUPINGS}
            {...pick("subGroup", "subGroup")}
          />
        </Row>
        <Row label="Ordering" icon={<IconOrdering />}>
          <Select
            name="order"
            value={options.order}
            choices={ORDERINGS}
            {...pick("order", "order")}
          />
        </Row>
        <Row label="Order completed by recency">
          <Toggle
            label="Order completed by recency"
            on={options.orderCompletedByRecency}
            onChange={(next) => update({ orderCompletedByRecency: next })}
          />
        </Row>
      </div>

      <div className="dop-divider" />

      <div className="dop-group">
        <Row label="Completed issues">
          <Select
            name="completed"
            value={options.completed}
            choices={COMPLETED}
            {...pick("completed", "completed")}
          />
        </Row>
        <Row label="Show sub-issues">
          <Toggle
            label="Show sub-issues"
            on={options.showSubIssues}
            onChange={(next) => update({ showSubIssues: next })}
          />
        </Row>
      </div>

      <div className="dop-divider" />

      <div className="dop-heading">{board ? "Board options" : "List options"}</div>

      <div className="dop-group">
        {board ? (
          <Row label="Show empty columns">
            <Toggle
              label="Show empty columns"
              on={options.showEmptyColumns}
              onChange={(next) => update({ showEmptyColumns: next })}
            />
          </Row>
        ) : (
          <>
            <Row label="Nested sub-issues">
              <Select
                name="nested"
                value={options.nested}
                choices={NESTED}
                {...pick("nested", "nested")}
              />
            </Row>
            <Row label="Show empty groups">
              <Toggle
                label="Show empty groups"
                on={options.showEmptyGroups}
                onChange={(next) => update({ showEmptyGroups: next })}
              />
            </Row>
          </>
        )}
      </div>

      <div className="dop-sub">Display properties</div>

      <div className="dop-chips">
        {PROPERTIES.map((name) => (
          <button
            key={name}
            type="button"
            className="dop-chip"
            aria-pressed={options.properties.includes(name)}
            onClick={() => toggleProperty(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="dop-footer">
        <button
          type="button"
          className="dop-footer-reset"
          title="Return this view to the default options"
          onClick={() => resetDisplay(viewKey)}
        >
          Reset
        </button>
        <button
          type="button"
          className="dop-footer-default"
          title="Every view of this kind starts from these options"
          onClick={() => {
            // Folds and hidden columns belong to one view, not to everyone.
            const { collapsed: _collapsed, hidden: _hidden, ...shared } = options;
            setDisplayDefault(viewKind(viewKey), shared);
          }}
        >
          Set default for everyone
        </button>
      </div>
    </div>
  );
}
