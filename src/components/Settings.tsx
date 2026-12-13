import { useMemo, useState } from "react";
import { useApp } from "../store";
import { ShellFrame } from "./Shell";
import { IconSearch } from "./Icons";
import "../styles/settings.css";

export type SettingsPage = { id: string; label: string; group: string; blurb: string };

/** The pages the settings sidebar lists, in the captured order. */
export const SETTINGS_PAGES: SettingsPage[] = [
  { id: "overview", label: "Overview", group: "", blurb: "Manage your workspace and make the most of it" },
  { id: "issue-labels", label: "Labels", group: "Issues", blurb: "Labels group issues across teams" },
  { id: "issue-templates", label: "Templates", group: "Issues", blurb: "Reusable issue bodies" },
  { id: "issue-slas", label: "SLAs", group: "Issues", blurb: "Time targets for incoming issues" },
  { id: "project-labels", label: "Labels", group: "Projects", blurb: "Labels for projects" },
  { id: "project-templates", label: "Templates", group: "Projects", blurb: "Reusable project bodies" },
  { id: "project-statuses", label: "Statuses", group: "Projects", blurb: "The statuses a project can take" },
  { id: "project-updates", label: "Updates", group: "Projects", blurb: "How project updates are written" },
  { id: "ai-agents", label: "AI & agents", group: "Features", blurb: "Agents that work on issues" },
  { id: "code", label: "Hoopoe Code", group: "Features", blurb: "Link branches and pull requests" },
  { id: "automations", label: "Automations", group: "Features", blurb: "Rules that run on their own" },
  { id: "reviews", label: "Reviews", group: "Features", blurb: "Where review requests arrive" },
  { id: "initiatives", label: "Initiatives", group: "Features", blurb: "Groups of projects" },
  { id: "documents", label: "Documents", group: "Features", blurb: "Docs kept beside the work" },
  { id: "customer-requests", label: "Customer requests", group: "Features", blurb: "Requests from customers" },
  { id: "releases", label: "Releases", group: "Features", blurb: "What ships when" },
  { id: "pulse", label: "Pulse", group: "Features", blurb: "A digest of recent activity" },
  { id: "asks", label: "Asks", group: "Features", blurb: "Questions for the team" },
  { id: "emojis", label: "Emojis", group: "Features", blurb: "Custom emoji for reactions" },
];

const GROUPS = ["Issues", "Projects", "Features"];

export function SettingsScreen({
  page,
  onPage,
  onBack,
}: {
  page: string;
  onPage: (id: string) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const current = SETTINGS_PAGES.find((p) => p.id === page) ?? SETTINGS_PAGES[0];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? SETTINGS_PAGES.filter((p) => p.label.toLowerCase().includes(q)) : SETTINGS_PAGES;
  }, [query]);
  const groups = GROUPS.filter((g) => shown.some((p) => p.group === g));
  const top = shown.filter((p) => p.group === "");

  const row = (p: SettingsPage) => (
    <button
      key={p.id}
      className={p.id === current.id ? "set-row on" : "set-row"}
      onClick={() => onPage(p.id)}
    >
      {p.label}
    </button>
  );

  const sidebar = (
    <aside className="set-sidebar">
      <button className="set-back" onClick={onBack}>
        ‹ Back to app
      </button>
      <div className="set-search">
        <IconSearch size={13} color="#8a8f98" />
        <input
          value={query}
          placeholder="Search..."
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="set-list">
        {top.map(row)}
        {groups.map((g) => (
          <div className="set-group" key={g}>
            <div className="set-group-name">{g}</div>
            {shown.filter((p) => p.group === g).map(row)}
          </div>
        ))}
        {shown.length === 0 ? <div className="set-none">No settings found</div> : null}
      </div>
    </aside>
  );

  return (
    <ShellFrame title={`Settings › ${current.label}`} sidebar={sidebar}>
      <div className="set-page">
        <h1>{current.label}</h1>
        <p className="set-blurb">{current.blurb}</p>
        <SettingsBody page={current} />
      </div>
    </ShellFrame>
  );
}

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

function Empty({ what }: { what: string }) {
  return (
    <section className="set-card">
      <h2>Nothing here yet</h2>
      <p>{what}</p>
    </section>
  );
}

/** What each settings page shows. Pages whose data the workspace does not
 *  carry yet say so instead of drawing controls that would do nothing. */
function SettingsBody({ page: current }: { page: SettingsPage }) {
  const page = current.id;
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [name, setName] = useState("");
  const [rgb, setRgb] = useState<[number, number, number]>(SWATCHES[5]);

  switch (page) {
    case "overview": {
      const setup = [
        { label: "Labels", done: store.labels.length > 0, count: store.labels.length },
        { label: "Projects", done: store.projects.length > 0, count: store.projects.length },
        { label: "Cycles", done: store.cycles.length > 0, count: store.cycles.length },
        { label: "Saved views", done: store.views.length > 0, count: store.views.length },
        { label: "Members", done: store.members.length > 1, count: store.members.length },
      ];
      const open = store.issues.filter((i) => i.status !== "Done" && i.status !== "Canceled").length;
      return (
        <>
          <section className="set-card">
            <h2>{store.workspace}</h2>
            <p>
              {store.issues.length} issues, {open} of them open · {store.projects.length} projects ·{" "}
              {store.teams.length} team{store.teams.length === 1 ? "" : "s"}
            </p>
          </section>
          <section className="set-card">
            <h2>Complete setup</h2>
            <ul className="set-setup">
              {setup.map((s) => (
                <li key={s.label} className={s.done ? "done" : ""}>
                  <span className="set-setup-mark">{s.done ? "✓" : "○"}</span>
                  <span className="set-setup-label">{s.label}</span>
                  <span className="set-setup-count">{s.count}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      );
    }
    case "issue-labels": {
      const used = (label: string) =>
        store.issues.filter((i) => i.labels.includes(label)).length;
      return (
        <section className="set-card">
          <h2>Issue labels</h2>
          <div className="set-create">
            <input
              value={name}
              placeholder="Label name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) {
                  void run({ type: "AddLabel", name: name.trim(), rgb });
                  setName("");
                }
              }}
            />
            <span className="set-swatches">
              {SWATCHES.map((s) => (
                <button
                  key={s.join(",")}
                  className={s.join() === rgb.join() ? "set-swatch on" : "set-swatch"}
                  style={{ background: `rgb(${s.join(",")})` }}
                  aria-label={`Colour ${s.join(",")}`}
                  onClick={() => setRgb(s)}
                />
              ))}
            </span>
            <button
              className="btn-primary"
              disabled={!name.trim()}
              onClick={() => {
                void run({ type: "AddLabel", name: name.trim(), rgb });
                setName("");
              }}
            >
              Create label
            </button>
          </div>
          <ul className="set-rows">
            {store.labels.map((l) => (
              <li key={l.name}>
                <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                <span className="set-row-name">{l.name}</span>
                <span className="set-row-count">{used(l.name)}</span>
                <button
                  className="set-row-remove"
                  title={`Delete ${l.name}`}
                  onClick={() => void run({ type: "DeleteLabel", name: l.name })}
                >
                  Delete
                </button>
              </li>
            ))}
            {store.labels.length === 0 ? <li className="set-row-empty">No labels yet</li> : null}
          </ul>
        </section>
      );
    }
    case "project-statuses": {
      const statuses = ["Backlog", "Planned", "InProgress", "Completed", "Canceled"];
      return (
        <section className="set-card">
          <h2>Project statuses</h2>
          <ul className="set-rows">
            {statuses.map((s) => (
              <li key={s}>
                <span className="set-row-name">{s}</span>
                <span className="set-row-count">
                  {store.projects.filter((p) => p.status === s).length}
                </span>
              </li>
            ))}
          </ul>
        </section>
      );
    }
    case "project-updates": {
      const updates = store.projects.flatMap((p) =>
        p.updates.map((u) => ({ project: p.name, ...u })),
      );
      return (
        <section className="set-card">
          <h2>Project updates</h2>
          <ul className="set-rows">
            {updates.map((u, i) => (
              <li key={i}>
                <span className="set-row-name">{u.project}</span>
                <span className="set-row-body">{u.body}</span>
                <span className="set-row-count">{u.author}</span>
              </li>
            ))}
            {updates.length === 0 ? (
              <li className="set-row-empty">No project updates yet</li>
            ) : null}
          </ul>
        </section>
      );
    }
    default:
      return (
        <Empty
          what={`No ${current.label.toLowerCase()} yet. This page lists ${current.blurb.toLowerCase()} once the workspace has them.`}
        />
      );
  }
}
