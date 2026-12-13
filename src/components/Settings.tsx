import { useMemo, useState } from "react";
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
        <section className="set-card">
          <h2>Complete setup</h2>
          <p>
            This page is part of the settings shell. Its controls arrive with the settings pages
            that follow.
          </p>
        </section>
      </div>
    </ShellFrame>
  );
}
