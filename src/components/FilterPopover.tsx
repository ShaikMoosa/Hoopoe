import { useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { useApp } from "../store";
import {
  AGE_WINDOWS,
  DUE_WINDOWS,
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  emptyFilter,
  filterActive,
  orderedStates,
  sameStatus,
  statusFlavor,
} from "../selectors";
import type { ViewFilter } from "../backend/types";
import { StatusIcon } from "./Icons";
import "../styles/filter.css";

/** The filter panel under the filter button. The reference never shows it
 *  open, so the layout follows the display-options popover. */
export function FilterPopover({
  open,
  filter,
  onChange,
  onClose,
}: {
  open: boolean;
  filter: ViewFilter;
  onChange: (next: ViewFilter) => void;
  onClose: () => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const rootRef = useRef<HTMLDivElement>(null);
  // The text is committed shortly after typing stops, and on Enter or blur, so
  // a keystroke does not clone and re-render the whole workspace.
  const [textDraft, setTextDraft] = useState(filter.text);
  const timer = useRef<number | null>(null);
  const latest = useRef({ filter, onChange });
  latest.current = { filter, onChange };
  useEffect(() => {
    setTextDraft(filter.text);
  }, [filter.text]);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  const commitText = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (textDraft !== latest.current.filter.text) {
      latest.current.onChange({ ...latest.current.filter, text: textDraft });
    }
  };
  const changeText = (value: string) => {
    setTextDraft(value);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      latest.current.onChange({ ...latest.current.filter, text: value });
    }, 250);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node | null;
      const root = rootRef.current;
      if (!root || !node) return;
      if (root.contains(node)) return;
      if ((node as Element).closest?.("[data-filter-trigger]")) return;
      commitText();
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // The panel owns Escape; a dialog above it must not close instead.
        e.preventDefault();
        e.stopPropagation();
        commitText();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose, textDraft, filter]);

  if (!open || !snap) return null;
  const { store } = snap;

  // A filter saved before states were data may hold the old id ("InProgress");
  // it still lights and toggles the state it means.
  const isOn = (name: string) => filter.statuses.some((s) => sameStatus(s, name));
  const toggleStatus = (name: string) => {
    const next = isOn(name)
      ? filter.statuses.filter((s) => !sameStatus(s, name))
      : [...filter.statuses, name];
    onChange({ ...filter, statuses: next });
  };

  return (
    <div className="filter-pop" ref={rootRef} role="dialog" aria-label="Filter issues">
      <div className="fp-group">
        <div className="fp-heading">Status</div>
        <div className="fp-chips">
          {orderedStates(store).map(({ name }) => (
            <button
              key={name}
              className={`fp-chip${isOn(name) ? " on" : ""}`}
              aria-pressed={isOn(name)}
              onClick={() => toggleStatus(name)}
            >
              <StatusIcon status={statusFlavor(store, name)} size={12} />
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="fp-group">
        <div className="fp-heading">Assignee</div>
        <div className="fp-chips">
          <button
            className={`fp-chip${filter.assignee === null ? " on" : ""}`}
            onClick={() => onChange({ ...filter, assignee: null })}
          >
            Anyone
          </button>
          <button
            className={`fp-chip${filter.assignee === "Unassigned" ? " on" : ""}`}
            onClick={() => onChange({ ...filter, assignee: "Unassigned" })}
          >
            Unassigned
          </button>
          {store.members.map((m) => (
            <button
              key={m.name}
              className={`fp-chip${filter.assignee === m.name ? " on" : ""}`}
              onClick={() => onChange({ ...filter, assignee: m.name })}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      <div className="fp-group">
        <div className="fp-heading">Label</div>
        <div className="fp-chips">
          <button
            className={`fp-chip${filter.label === null ? " on" : ""}`}
            onClick={() => onChange({ ...filter, label: null })}
          >
            Any label
          </button>
          {store.labels.map((l) => (
            <button
              key={l.name}
              className={`fp-chip${filter.label === l.name ? " on" : ""}`}
              onClick={() => onChange({ ...filter, label: l.name })}
            >
              <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
              {l.name}
            </button>
          ))}
        </div>
      </div>

      <div className="fp-group">
        <div className="fp-heading">Project</div>
        <div className="fp-chips">
          <button
            className={`fp-chip${filter.project === null ? " on" : ""}`}
            onClick={() => onChange({ ...filter, project: null })}
          >
            Any project
          </button>
          {store.projects
            .filter((p) => !p.archived)
            .map((p) => (
              <button
                key={p.name}
                className={`fp-chip${filter.project === p.name ? " on" : ""}`}
                onClick={() => onChange({ ...filter, project: p.name })}
              >
                {p.name}
              </button>
            ))}
        </div>
      </div>

      {(
        [
          ["priority", "Priority", PRIORITY_ORDER.map((p) => [p, PRIORITY_LABEL[p]])],
          ["creator", "Creator", store.members.map((m) => [m.name, m.name])],
          ["due", "Due date", DUE_WINDOWS.map((w) => [w, w])],
          ["created", "Created", AGE_WINDOWS.map((w) => [w, w])],
          ["updated", "Updated", AGE_WINDOWS.map((w) => [w, w])],
        ] as const
      ).map(([field, heading, choices]) => (
        <div className="fp-group" key={field}>
          <div className="fp-heading">{heading}</div>
          <div className="fp-chips">
            {choices.map(([value, label]) => (
              <button
                key={value}
                className={`fp-chip${filter[field] === value ? " on" : ""}`}
                aria-pressed={filter[field] === value}
                onClick={() => onChange({ ...filter, [field]: filter[field] === value ? null : value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}

      <div className="fp-group">
        <div className="fp-heading">Contains text</div>
        <input
          className="fp-text"
          aria-label="Contains text"
          placeholder="Title or description..."
          value={textDraft}
          onChange={(e) => changeText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitText();
            }
          }}
        />
      </div>

      <div className="fp-footer">
        <button
          className="fp-clear"
          disabled={!filterActive(filter)}
          onClick={() => {
            if (timer.current) window.clearTimeout(timer.current);
            timer.current = null;
            setTextDraft("");
            onChange(emptyFilter());
          }}
        >
          Clear all
        </button>
        <button
          className="fp-done"
          onClick={() => {
            commitText();
            onClose();
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}
