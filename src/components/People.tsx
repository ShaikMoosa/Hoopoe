import { useState } from "react";
import { useApp } from "../store";
import { askConfirm } from "../feedback";
import { teamMembers } from "../selectors";
import { PALETTE } from "../palette";
import { Avatar, IconCheck, IconCube, IconPlus } from "./Icons";
import { SIDEBAR_SECTIONS } from "./Shell";
import "../styles/library.css";

/** The workspace members, with adding and removing. */
export function MembersScreen() {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [find, setFind] = useState("");
  const found = store.members.filter((m) =>
    `${m.name} ${m.handle}`.toLowerCase().includes(find.trim().toLowerCase()),
  );
  const taken = store.members.some((m) => m.name === name.trim());

  const add = () => {
    const next = name.trim();
    if (!next || taken) return;
    void run({ type: "AddMember", name: next, handle: handle.trim() });
    setName("");
    setHandle("");
  };

  return (
    <div className="people-screen">
      <div className="people-form">
        <input
          aria-label="Member name"
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <input
          aria-label="Member handle"
          placeholder="handle"
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button className="btn-primary" disabled={!name.trim() || taken} onClick={add}>
          <IconPlus size={12} color={PALETTE.white} />
          Add member
        </button>
        {taken ? <span className="people-note">That name is already in the workspace.</span> : null}
      </div>
      <input
        className="people-search"
        aria-label="Find members"
        placeholder="Find members..."
        value={find}
        onChange={(e) => setFind(e.target.value)}
      />
      <div className="people-list">
        {found.length === 0 ? <p className="people-note">No member matches that.</p> : null}
        {found.map((m) => (
          <div className="people-row" key={m.name}>
            <Avatar initials={m.initials} rgb={m.rgb} size={24} />
            <span className="people-name">{m.name}</span>
            <span className="people-handle">{m.handle}</span>
            <span className="people-meta">
              {store.issues.filter((i) => i.assignee === m.name && !i.deleted).length} assigned
            </span>
            <button
              className="people-remove"
              disabled={m.name === store.me}
              title={m.name === store.me ? "You cannot remove yourself" : `Remove ${m.name}`}
              onClick={() => void run({ type: "RemoveMember", name: m.name })}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Every team with its key, size and issues, plus create and delete. */
export function TeamsScreen({ onOpenTeam }: { onOpenTeam: (name: string) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [find, setFind] = useState("");
  const found = store.teams.filter((t) =>
    `${t.name} ${t.key}`.toLowerCase().includes(find.trim().toLowerCase()),
  );
  const taken = store.teams.some(
    (t) => t.name === name.trim() || t.key === key.trim().toUpperCase(),
  );
  const ready = name.trim() !== "" && key.trim() !== "" && !taken;

  const add = () => {
    if (!ready) return;
    void run({ type: "CreateTeam", name: name.trim(), key: key.trim().toUpperCase() });
    setName("");
    setKey("");
  };

  return (
    <div className="people-screen">
      <div className="people-form">
        <input
          aria-label="Team name"
          placeholder="Team name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <input
          aria-label="Team key"
          placeholder="KEY"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button className="btn-primary" disabled={!ready} onClick={add}>
          <IconPlus size={12} color={PALETTE.white} />
          Create team
        </button>
        {taken ? <span className="people-note">That name or key is already in use.</span> : null}
      </div>
      <input
        className="people-search"
        aria-label="Find teams"
        placeholder="Find teams..."
        value={find}
        onChange={(e) => setFind(e.target.value)}
      />
      <div className="people-list">
        {found.length === 0 ? <p className="people-note">No team matches that.</p> : null}
        {found.map((t) => {
          const members = teamMembers(store, t.name).length;
          const issues = store.issues.filter((i) => i.team === t.name && !i.deleted).length;
          return (
            <div className="people-row" key={t.name}>
              <span className="people-glyph" style={{ background: `rgb(${t.rgb.join(",")})` }}>
                <IconCube size={13} color={PALETTE.white} />
              </span>
              <button className="people-name people-link" onClick={() => onOpenTeam(t.name)}>
                {t.name}
              </button>
              <span className="people-handle">{t.key}</span>
              <span className="people-meta">
                {members} {members === 1 ? "member" : "members"}
              </span>
              <span className="people-meta">
                {issues} {issues === 1 ? "issue" : "issues"}
              </span>
              <select
                className="people-scale"
                aria-label={`${t.name} estimate scale`}
                value={t.estimate_scale ?? "fibonacci"}
                onChange={(e) =>
                  void run({
                    type: "UpdateTeam",
                    name: t.name,
                    estimate_scale: e.target.value as
                      | "none"
                      | "fibonacci"
                      | "exponential"
                      | "linear"
                      | "tshirt",
                  })
                }
              >
                <option value="none">No estimates</option>
                <option value="fibonacci">Fibonacci</option>
                <option value="exponential">Exponential</option>
                <option value="linear">Linear</option>
                <option value="tshirt">T-shirt</option>
              </select>
              <button
                className="people-remove"
                disabled={store.teams.length <= 1}
                title={
                  store.teams.length <= 1 ? "The last team cannot be deleted" : `Delete ${t.name}`
                }
                onClick={() =>
                  void askConfirm({
                    title: `Delete ${t.name}?`,
                    body: "Its issues move to another team.",
                    confirmLabel: "Delete team",
                    danger: true,
                  }).then((ok) => {
                    if (ok) void run({ type: "DeleteTeam", name: t.name });
                  })
                }
              >
                Delete
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The sidebar sections, each shown or hidden and remembered. */
export function CustomizeScreen() {
  const snap = useApp((s) => s.snap)!;
  const setUi = useApp((s) => s.setUi);
  const hidden = snap.ui.sidebarHidden ?? [];

  return (
    <div className="people-screen">
      <p className="people-intro">
        Choose which sections the sidebar shows. The choice is kept with the workspace.
      </p>
      <div className="people-list">
        {SIDEBAR_SECTIONS.map((section) => {
          const on = !hidden.includes(section.id);
          return (
            <div className="people-row" key={section.id}>
              <span className="people-name">{section.label}</span>
              <button
                className={`toggle${on ? " on" : ""}`}
                aria-pressed={on}
                aria-label={section.label}
                onClick={() =>
                  setUi({
                    sidebarHidden: on
                      ? [...hidden, section.id]
                      : hidden.filter((h) => h !== section.id),
                  })
                }
              >
                <span className="toggle-knob" />
              </button>
            </div>
          );
        })}
      </div>
      <p className="people-note">
        <IconCheck size={12} color={PALETTE.success} /> Changes apply to the sidebar straight away.
      </p>
    </div>
  );
}
