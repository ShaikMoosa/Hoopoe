import { useState } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import type { Status, StatusGroup } from "../backend/types";
import { IconClose, IconPlus, StatusIcon } from "./Icons";

const GROUPS: StatusGroup[] = ["Backlog", "Unstarted", "Started", "Completed", "Canceled"];
const GROUP_ICON: Record<StatusGroup, Status> = {
  Backlog: "Backlog",
  Unstarted: "Todo",
  Started: "InProgress",
  Completed: "Done",
  Canceled: "Canceled",
};
const SWATCHES: [number, number, number][] = [
  [255, 91, 99],
  [248, 154, 67],
  [242, 201, 76],
  [73, 179, 130],
  [49, 182, 201],
  [92, 106, 211],
  [182, 134, 255],
  [232, 82, 152],
  [148, 163, 182],
];

/** Settings › Issues › Workflow: the states an issue moves through, grouped by
 *  type, with a default state and colours. */
export function SettingsWorkflow() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [adding, setAdding] = useState<StatusGroup | null>(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const count = (name: string) =>
    store.issues.filter((i) => i.status === name && !i.deleted).length;

  const add = (group: StatusGroup) => {
    const name = newName.trim();
    if (!name || store.workflow_states.some((s) => s.name === name)) return;
    void run({ type: "AddWorkflowState", group, name });
    setAdding(null);
    setNewName("");
  };

  return (
    <div className="set-page">
      <h1>Workflow states</h1>
      <p className="set-blurb">
        The states an issue moves through, grouped by type. A new issue starts in the default one.
      </p>
      <div className="set-card set-rows">
        {GROUPS.map((group) => {
          const states = store.workflow_states
            .filter((s) => s.group === group)
            .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
          return (
            <div key={group}>
              <div className="set-status-group">
                <span>{group}</span>
                <button
                  className="set-plus"
                  title={`Add a state to ${group}`}
                  onClick={() => {
                    setAdding(adding === group ? null : group);
                    setNewName("");
                  }}
                >
                  <IconPlus size={13} color={PALETTE.icon} />
                </button>
              </div>
              {adding === group ? (
                <div className="set-add-row">
                  <input
                    autoFocus
                    aria-label="New state name"
                    placeholder="State name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        add(group);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setAdding(null);
                      }
                    }}
                  />
                  <button className="set-action" disabled={!newName.trim()} onClick={() => add(group)}>
                    Add
                  </button>
                </div>
              ) : null}
              {states.map((s) => (
                <div className="set-status-row" key={s.name}>
                  <span className="set-status-tile" style={{ background: `rgb(${s.rgb.join(",")})` }}>
                    <StatusIcon status={GROUP_ICON[group]} size={13} />
                  </span>
                  {editing === s.name ? (
                    <input
                      className="set-inline-input"
                      aria-label={`Rename ${s.name}`}
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const next = editName.trim();
                          const taken =
                            next !== s.name && store.workflow_states.some((w) => w.name === next);
                          if (next && !taken) {
                            if (next !== s.name) {
                              void run({
                                type: "UpdateWorkflowState",
                                name: s.name,
                                patch: { name: next },
                              });
                            }
                            setEditing(null);
                          }
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setEditing(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      className="set-status-name"
                      title="Rename this state"
                      onClick={() => {
                        setEditing(s.name);
                        setEditName(s.name);
                      }}
                    >
                      {s.name}
                      {s.default ? <span className="set-status-tag">Default</span> : null}
                    </button>
                  )}
                  <span className="set-status-count">
                    {count(s.name)} {count(s.name) === 1 ? "issue" : "issues"}
                  </span>
                  <span className="set-swatches">
                    {SWATCHES.slice(0, 6).map((rgb) => {
                      const on = s.rgb.join(",") === rgb.join(",");
                      return (
                        <button
                          key={rgb.join(",")}
                          className={`set-swatch${on ? " on" : ""}`}
                          style={{ background: `rgb(${rgb.join(",")})` }}
                          aria-label={`Recolour ${s.name}`}
                          aria-pressed={on}
                          title="Recolour this state"
                          onClick={() =>
                            void run({ type: "UpdateWorkflowState", name: s.name, patch: { rgb } })
                          }
                        />
                      );
                    })}
                  </span>
                  {!s.default ? (
                    <button
                      className="set-action"
                      title="Make this the state a new issue starts in"
                      onClick={() =>
                        void run({
                          type: "UpdateWorkflowState",
                          name: s.name,
                          patch: { default: true },
                        })
                      }
                    >
                      Set default
                    </button>
                  ) : null}
                  <button
                    className="set-remove"
                    title={
                      states.length <= 1 ? "A group keeps at least one state" : `Remove ${s.name}`
                    }
                    disabled={states.length <= 1}
                    onClick={() => void run({ type: "DeleteWorkflowState", name: s.name })}
                  >
                    <IconClose size={12} color={PALETTE.icon} />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}