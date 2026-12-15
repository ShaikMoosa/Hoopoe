import { useMemo, useState } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { askConfirm } from "../feedback";
import { IconFilter, IconSliders } from "./Icons";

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function day(day: number): string {
  const d = new Date(day * 86400000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function ago(day: number): string {
  const n = Math.floor(Date.now() / 86400000) - day;
  if (n <= 0) return "today";
  if (n === 1) return "1d ago";
  return `${n}d ago`;
}

type Draft = { name: string; description: string; group: string; rgb: [number, number, number] };

const EMPTY: Draft = { name: "", description: "", group: "", rgb: SWATCHES[5] };

export function SettingsLabels() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [filter, setFilter] = useState("");
  const [descending, setDescending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [grouping, setGrouping] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [groupName, setGroupName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft>(EMPTY);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = store.labels
      .filter((l) => !q || l.name.toLowerCase().includes(q))
      .map((l) => {
        const issues = store.issues.filter((i) => !i.deleted && i.labels.includes(l.name));
        const last = issues.reduce((m, i) => Math.max(m, i.updated), 0);
        const usedIn = store.views.filter((v) => v.filter_label === l.name).length;
        return { label: l, issues: issues.length, last, usedIn };
      });
    list.sort((a, b) =>
      descending ? b.label.name.localeCompare(a.label.name) : a.label.name.localeCompare(b.label.name),
    );
    return list;
  }, [store.labels, store.issues, store.views, filter, descending]);

  const save = (name: string, next: Draft) => {
    void run({
      type: "UpdateLabel",
      name,
      patch: {
        name: next.name.trim() || name,
        description: next.description,
        group: next.group.trim() || null,
        rgb: next.rgb,
      },
    });
    setEditing(null);
  };

  const create = () => {
    if (!draft.name.trim()) return;
    void run({
      type: "AddLabel",
      name: draft.name.trim(),
      rgb: draft.rgb,
      description: draft.description,
      group: draft.group.trim() || null,
    });
    setDraft(EMPTY);
    setCreating(false);
  };

  return (
    <div className="labels-page">
      <div className="labels-head">
        <h1>Issue labels</h1>
        <div className="labels-head-actions">
          <button className="btn-ghost" onClick={() => setGrouping((v) => !v)}>
            New group
          </button>
          <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
            New label
          </button>
        </div>
      </div>

      <div className="labels-tools">
        <input
          className="labels-filter"
          value={filter}
          placeholder="Filter by name..."
          onChange={(e) => setFilter(e.target.value)}
        />
        <span className="labels-tools-icons">
          <span className="round-btn small">
            <IconFilter size={14} color={PALETTE.icon} />
          </span>
          <span className="round-btn small">
            <IconSliders size={14} color={PALETTE.icon} />
          </span>
        </span>
      </div>

      {grouping ? (
        <div className="labels-form">
          <input
            value={groupName}
            placeholder="Group name"
            autoFocus
            onChange={(e) => setGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && groupName.trim()) {
                void run({ type: "AddLabelGroup", name: groupName.trim() });
                setGroupName("");
                setGrouping(false);
              }
            }}
          />
          <button
            className="btn-primary"
            disabled={!groupName.trim()}
            onClick={() => {
              void run({ type: "AddLabelGroup", name: groupName.trim() });
              setGroupName("");
              setGrouping(false);
            }}
          >
            Create group
          </button>
        </div>
      ) : null}

      {store.label_groups.length > 0 ? (
        <div className="labels-groups">
          {store.label_groups.map((g) => (
            <span className="chip" key={g}>
              {g}
              <button
                className="labels-group-remove"
                title={`Remove ${g}`}
                onClick={() => void run({ type: "RemoveLabelGroup", name: g })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {creating ? (
        <div className="labels-form">
          <input
            value={draft.name}
            placeholder="Label name"
            autoFocus
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <input
            value={draft.description}
            placeholder="Description"
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
          <select value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value })}>
            <option value="">No group</option>
            {store.label_groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <span className="labels-swatches">
            {SWATCHES.map((s) => (
              <button
                key={s.join(",")}
                className={s.join() === draft.rgb.join() ? "set-swatch on" : "set-swatch"}
                style={{ background: `rgb(${s.join(",")})` }}
                aria-label={`Colour ${s.join(",")}`}
                onClick={() => setDraft({ ...draft, rgb: s })}
              />
            ))}
          </span>
          <button className="btn-primary" disabled={!draft.name.trim()} onClick={create}>
            Create label
          </button>
        </div>
      ) : null}

      <div className="labels-table">
        <div className="labels-row is-head">
          <button className="labels-sort" onClick={() => setDescending((v) => !v)}>
            Name {descending ? "↓" : "↑"}
          </button>
          <span>Description</span>
          <span className="is-num">Used in</span>
          <span className="is-num">Issues</span>
          <span>Last applied</span>
          <span>Created</span>
        </div>
        {rows.map(({ label, issues, last, usedIn }) =>
          editing === label.name ? (
            <div className="labels-row is-edit" key={label.name}>
              <span className="labels-name">
                <span className="labels-swatches">
                  {SWATCHES.map((s) => (
                    <button
                      key={s.join(",")}
                      className={s.join() === edit.rgb.join() ? "set-swatch on" : "set-swatch"}
                      style={{ background: `rgb(${s.join(",")})` }}
                      aria-label={`Colour ${s.join(",")}`}
                      onClick={() => setEdit({ ...edit, rgb: s })}
                    />
                  ))}
                </span>
                <input
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </span>
              <input
                value={edit.description}
                placeholder="Description"
                onChange={(e) => setEdit({ ...edit, description: e.target.value })}
              />
              <select value={edit.group} onChange={(e) => setEdit({ ...edit, group: e.target.value })}>
                <option value="">No group</option>
                {store.label_groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <span className="is-num">{usedIn}</span>
              <span className="is-num">{issues}</span>
              <span>{last ? ago(last) : "—"}</span>
              <span className="labels-actions">
                <button className="btn-primary" onClick={() => save(label.name, edit)}>
                  Save
                </button>
                <button className="btn-ghost" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </span>
            </div>
          ) : (
            <div className="labels-row" key={label.name}>
              <span className="labels-name">
                <i className="chip-dot" style={{ background: `rgb(${label.rgb.join(",")})` }} />
                <button
                  className="labels-name-text"
                  title="Edit label"
                  onClick={() => {
                    setEditing(label.name);
                    setEdit({
                      name: label.name,
                      description: label.description,
                      group: label.group ?? "",
                      rgb: label.rgb,
                    });
                  }}
                >
                  {label.name}
                </button>
                {label.group ? <span className="labels-group">{label.group}</span> : null}
              </span>
              <span className="labels-desc">{label.description}</span>
              <span className="is-num">{usedIn || ""}</span>
              <span className="is-num">{issues}</span>
              <span>{last ? ago(last) : "—"}</span>
              <span className="labels-created">
                {label.created ? day(label.created) : "—"}
                <button
                  className="labels-delete"
                  title={`Delete ${label.name}`}
                  onClick={() => void run({ type: "DeleteLabel", name: label.name })}
                >
                  Delete
                </button>
              </span>
            </div>
          ),
        )}
        {rows.length === 0 ? <div className="labels-empty">No labels match</div> : null}
      </div>
    </div>
  );
}

const PROJECT_SWATCHES: [number, number, number][] = SWATCHES;

/** The workspace project labels: a separate set from issue labels, shown on
 *  each project's rail. */
export function SettingsProjectLabels() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [name, setName] = useState("");
  const [rgb, setRgb] = useState<[number, number, number]>(PROJECT_SWATCHES[5]);
  const labels = [...store.project_labels].sort((a, b) => a.name.localeCompare(b.name));

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    void run({ type: "AddProjectLabel", name: trimmed, rgb });
    setName("");
  };

  return (
    <div className="labels-page">
      <div className="labels-head">
        <h1>Project labels</h1>
      </div>
      <p className="set-blurb">Labels that group projects, kept apart from issue labels.</p>

      <div className="labels-form">
        <input
          value={name}
          placeholder="New project label"
          aria-label="New project label"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              create();
            }
          }}
        />
        <span className="labels-swatches">
          {PROJECT_SWATCHES.map((swatch) => (
            <button
              key={swatch.join()}
              className={swatch.join() === rgb.join() ? "swatch on" : "swatch"}
              style={{ background: `rgb(${swatch.join(",")})` }}
              aria-label={`Colour ${swatch.join("-")}`}
              onClick={() => setRgb(swatch)}
            />
          ))}
        </span>
        <button className="btn-primary" disabled={!name.trim()} onClick={create}>
          New label
        </button>
      </div>

      <div className="labels-table">
        {labels.length === 0 ? (
          <p className="labels-blank">No project labels yet.</p>
        ) : (
          labels.map((l) => {
            const projects = store.projects.filter((p) => p.labels.includes(l.name)).length;
            return (
              <div className="labels-row" key={l.name}>
                <span className="label-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                <span className="labels-name">{l.name}</span>
                <span className="labels-meta">
                  {projects} {projects === 1 ? "project" : "projects"}
                </span>
                <button
                  className="labels-delete"
                  onClick={() =>
                    void askConfirm({
                      title: `Delete project label ${l.name}?`,
                      confirmLabel: "Delete label",
                      danger: true,
                    }).then((ok) => {
                      if (ok) void run({ type: "DeleteProjectLabel", name: l.name });
                    })
                  }
                >
                  Delete
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
