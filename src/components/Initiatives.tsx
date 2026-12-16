import { useState } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { isClosedStatus } from "../selectors";
import { askConfirm } from "../feedback";
import type { Initiative } from "../backend/types";
import { IconClose, IconPlus, IconTarget } from "./Icons";

/** The initiatives screen: every group of projects, its progress and the
 *  projects inside it, with a form to start a new one. */
const TABS = ["Active", "Planned", "All"] as const;

export function InitiativesScreen() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [updateFor, setUpdateFor] = useState<string | null>(null);
  const [updateBody, setUpdateBody] = useState("");

  const initiatives = [...store.initiatives].sort((a, b) => a.name.localeCompare(b.name));

  const [tab, setTab] = useState<(typeof TABS)[number]>("All");
  const shown = tab === "All" ? initiatives : initiatives.filter((i) => i.status === tab);
  const projectsOf = (ini: Initiative) =>
    store.projects.filter((p) => p.initiative === ini.name && !p.archived);
  const progressOf = (ini: Initiative) => {
    const issues = store.issues.filter(
      (i) => projectsOf(ini).some((p) => p.name === i.project) && !i.deleted,
    );
    const done = issues.filter((i) => isClosedStatus(store.workflow_states, i.status)).length;
    return { total: issues.length, done };
  };

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed || store.initiatives.some((i) => i.name === trimmed)) return;
    void run({ type: "CreateInitiative", name: trimmed, description: description.trim() });
    setName("");
    setDescription("");
    setCreating(false);
  };

  return (
    <div className="initiatives-screen">
      <div className="initiatives-bar">
        <span className="initiatives-title">Initiatives</span>
        <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
          <IconPlus size={13} color={PALETTE.white} />
          New initiative
        </button>
      </div>

      <div className="initiative-tabs" role="tablist">
        {TABS.map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            className={tab === name ? "viewtab on" : "viewtab"}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      {creating ? (
        <div className="initiative-create">
          <input
            className="cycle-input"
            aria-label="Initiative name"
            autoFocus
            placeholder="Initiative name"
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
          <input
            className="cycle-input"
            aria-label="Initiative description"
            placeholder="What outcome is this for?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="empty-actions">
            <button className="btn-primary" disabled={!name.trim()} onClick={create}>
              Create initiative
            </button>
            <button className="btn-ghost" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {initiatives.length > 0 && shown.length === 0 ? (
        <p className="initiative-none">No {tab.toLowerCase()} initiatives.</p>
      ) : null}
      {initiatives.length === 0 ? (
        <div className="empty-state">
          <div className="empty-art" />
          <h2>No initiatives yet</h2>
          <p>An initiative groups projects under one outcome and shows their progress together.</p>
        </div>
      ) : (
        <div className="initiative-list">
          {shown.map((ini) => {
            const projects = projectsOf(ini);
            const progress = progressOf(ini);
            const pct =
              progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
            const unassigned = store.projects.filter(
              (p) => !p.initiative && !p.archived,
            );
            return (
              <div className="initiative-card" key={ini.name}>
                <div className="initiative-head">
                  <IconTarget size={15} color={PALETTE.accent} />
                  <span className="initiative-name">{ini.name}</span>
                  <span className="initiative-status">{ini.status}</span>
                  <span className="initiative-progress">
                    {progress.done}/{progress.total} · {pct}%
                  </span>
                  <button
                    className="initiative-remove"
                    title={`Delete ${ini.name}`}
                    onClick={() =>
                      void askConfirm({
                        title: `Delete initiative ${ini.name}?`,
                        body: "Its projects stay.",
                        confirmLabel: "Delete initiative",
                        danger: true,
                      }).then((ok) => {
                        if (ok) void run({ type: "DeleteInitiative", name: ini.name });
                      })
                    }
                  >
                    <IconClose size={12} color={PALETTE.icon} />
                  </button>
                </div>
                {ini.description ? <p className="initiative-desc">{ini.description}</p> : null}
                <div className="initiative-progress-bar">
                  <span style={{ width: `${pct}%` }} />
                </div>

                <div className="initiative-projects">
                  {projects.length === 0 ? (
                    <span className="initiative-empty">No projects yet.</span>
                  ) : (
                    projects.map((p) => (
                      <span className="initiative-chip" key={p.name}>
                        {p.name}
                        <button
                          title={`Remove ${p.name}`}
                          onClick={() =>
                            void run({
                              type: "RemoveProjectFromInitiative",
                              initiative: ini.name,
                              project: p.name,
                            })
                          }
                        >
                          <IconClose size={10} color={PALETTE.icon} />
                        </button>
                      </span>
                    ))
                  )}
                  {unassigned.length > 0 ? (
                    addingTo === ini.name ? (
                      <select
                        className="initiative-select"
                        aria-label={`Add a project to ${ini.name}`}
                        defaultValue=""
                        autoFocus
                        onChange={(e) => {
                          if (e.target.value) {
                            void run({
                              type: "AddProjectToInitiative",
                              initiative: ini.name,
                              project: e.target.value,
                            });
                          }
                          setAddingTo(null);
                        }}
                        onBlur={() => setAddingTo(null)}
                      >
                        <option value="">Add a project…</option>
                        {unassigned.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <button className="btn-ghost" onClick={() => setAddingTo(ini.name)}>
                        Add project
                      </button>
                    )
                  ) : null}
                </div>

                <div className="initiative-updates">
                  {ini.updates.slice(-1).map((u, i) => (
                    <p className="initiative-update" key={i}>
                      <b>{u.author}</b> {u.body}
                    </p>
                  ))}
                  {updateFor === ini.name ? (
                    <div className="initiative-update-form">
                      <input
                        className="cycle-input"
                        aria-label={`Update for ${ini.name}`}
                        autoFocus
                        placeholder="Post an update…"
                        value={updateBody}
                        onChange={(e) => setUpdateBody(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && updateBody.trim()) {
                            e.preventDefault();
                            void run({
                              type: "AddInitiativeUpdate",
                              initiative: ini.name,
                              body: updateBody.trim(),
                            });
                            setUpdateBody("");
                            setUpdateFor(null);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setUpdateFor(null);
                          }
                        }}
                      />
                    </div>
                  ) : (
                    <button className="btn-ghost" onClick={() => setUpdateFor(ini.name)}>
                      Post update
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}